// ft2_midi.c — Hardware MIDI controller input layer.
//
// Design: MIDI controllers are the only note-input device (no PC keyboard
// note playing). Every connected device has its own polyphony reserve (set
// via ft2_midi_set_polyphony_table from the Rust backend): a contiguous pool
// of engine channels starting ABOVE the module's own channels; each device
// draws voices only from its own pool. song.numChannels is raised so the
// replayer/mixer actually covers the pools.
//
// Note mapping: MIDI note 60 (middle C) -> FT2 note byte 49 (C-4);
// FT2 note bytes outside 1..96 are clamped. Velocity -> FT2 volume 0..64.
//
// Sustain pedal (CC64), per device: while down, note-offs only mark channels
// as held (voices keep ringing); on pedal-up every held channel of THAT
// device gets keyOff(), which runs the FT2 note-off path (decay envelope
// from the sustain point).
//
// All entry points take the engine lock (recursive) internally, so they are
// safe to call from the midir/winmm callback thread.

#include <stdlib.h> // before ft2 headers: ft2_replayer.h's freeSmpData() calls free()
#include <string.h>
#include <math.h>   // pow(): pitch bend -> period offset

#include "ft2_midi.h"
#include "ft2_api.h"       // ft2_api_lock_engine / ft2_api_set_pattern_cell
#include "ft2_replayer.h"  // playTone, keyOff, channel[], song, songPlaying, MAX_CHANNELS, MAX_INST
#include "ft2_audio.h"     // updateVoices

// ---------------------------------------------------------------------------
// State (guarded by the engine lock)
// ---------------------------------------------------------------------------

static bool midi_enabled = false;
static bool midi_recording = false;
static bool midi_record_velocity = true;
static uint8_t midi_instrument = 1;   // FT2 instrument number (1..128)

// Per-device voice reserve. Device index = position in the connection list
// maintained by the Rust backend (0..FT2_MIDI_MAX_DEVICES-1), so every
// connected controller gets its own contiguous pool of engine channels.
typedef struct {
    int polyphony;            // voices reserved for this device
    int base;                 // first engine channel of this device's pool
    int rr;                   // round-robin allocation cursor
    bool sustain_down;         // this device's CC64 pedal state
    int bend;                 // last pitch bend value, 0..16383 (8192 = center)
    int8_t note_to_ch[128];   // MIDI note -> engine channel (-1 = free)
} midi_device_t;

static midi_device_t midi_devices[FT2_MIDI_MAX_DEVICES];
static int midi_device_count = 0;          // number of configured devices

static int8_t midi_ch_note[MAX_CHANNELS];  // engine channel -> MIDI note (-1 = free)
static bool midi_ch_held[MAX_CHANNELS];    // channel holds a pedal-released note

static void midi_reset_mapping(void)
{
    for (int d = 0; d < FT2_MIDI_MAX_DEVICES; d++) {
        midi_device_t* dev = &midi_devices[d];
        for (int i = 0; i < 128; i++) dev->note_to_ch[i] = -1;
        dev->rr = 0;
        dev->sustain_down = false;
        dev->bend = 8192; // wheel centered
    }
    for (int i = 0; i < MAX_CHANNELS; i++) {
        midi_ch_note[i] = -1;
        midi_ch_held[i] = false;
    }
}

void ft2_midi_init(void)
{
    midi_enabled = false;
    midi_recording = false;
    midi_record_velocity = true;
    midi_instrument = 1;
    midi_device_count = 0;
    for (int d = 0; d < FT2_MIDI_MAX_DEVICES; d++) {
        midi_devices[d].polyphony = FT2_MIDI_DEFAULT_POLY;
        midi_devices[d].base = 0;
    }
    midi_reset_mapping();
}

// Compute the per-device voice channel pools and make sure the replayer/mixer
// cover them (every mixing loop stops at song.numChannels). Each device's pool
// is a contiguous range laid out above the module's own channels; if the module
// already uses all 32, the pools overlap the module's channels. song.numChannels
// is kept EVEN (FT2 convention, see updateChanNums' ASSERT).
static void midi_compute_pool(void)
{
    int n = midi_device_count;
    if (n < 0) n = 0;
    if (n > FT2_MIDI_MAX_DEVICES) n = FT2_MIDI_MAX_DEVICES;
    midi_device_count = n;

    // Clamp each device's reserve into 1..MAX_CHANNELS
    int total = 0;
    for (int i = 0; i < n; i++) {
        int v = midi_devices[i].polyphony;
        if (v < 1) v = 1;
        if (v > MAX_CHANNELS) v = MAX_CHANNELS;
        midi_devices[i].polyphony = v;
        total += v;
    }
    // The engine only has MAX_CHANNELS channels: if the combined reserves do
    // not fit, shave the largest reserve until they do (floor of 1 per device).
    while (total > MAX_CHANNELS) {
        int bi = -1;
        for (int i = 0; i < n; i++) {
            if (midi_devices[i].polyphony > 1 &&
                (bi < 0 || midi_devices[i].polyphony > midi_devices[bi].polyphony))
                bi = i;
        }
        if (bi < 0) break; // every reserve already at 1; cannot happen (n <= 3)
        midi_devices[bi].polyphony--;
        total--;
    }

    int nc = song.numChannels;
    if (nc < 1) nc = 1;

    int off = nc;
    if (off + total > MAX_CHANNELS) off = MAX_CHANNELS - total;
    if (off < 0) off = 0;

    for (int i = 0; i < n; i++) {
        midi_devices[i].base = off;
        off += midi_devices[i].polyphony;
    }

    if (n > 0) {
        int want = off; // end of the last device's pool
        if ((want & 1) != 0) want++;
        if (want > MAX_CHANNELS) want = MAX_CHANNELS;
        if (want < 2) want = 2;
        if (want > song.numChannels) song.numChannels = (int16_t)want;
    }
}

// Allocate an engine channel for a MIDI note from device `dev`'s reserve
// (round-robin, steal on full). FT2 channels are monophonic, so a retrigger
// of an already-active note replaces the voice on its channel anyway.
static int midi_alloc_channel(int dev, int note)
{
    midi_device_t* d = &midi_devices[dev];

    // Retrigger of an already-active note: reuse its channel.
    if (d->note_to_ch[note] >= 0) return (int)d->note_to_ch[note];

    int v = d->polyphony;
    int base = d->base;
    // First free pool slot, scanning from the round-robin cursor
    for (int i = 0; i < v; i++) {
        int idx = (d->rr + i) % v;
        int ch = base + idx;
        if (ch >= 0 && ch < MAX_CHANNELS && midi_ch_note[ch] < 0) {
            d->rr = (idx + 1) % v;
            d->note_to_ch[note] = (int8_t)ch;
            midi_ch_note[ch] = (int8_t)note;
            midi_ch_held[ch] = false;
            return ch;
        }
    }
    // Pool full: steal the cursor channel (the stolen voice is replaced by the
    // new note on the same channel regardless)
    int ch = base + (d->rr % v);
    int8_t old = midi_ch_note[ch];
    if (old >= 0) d->note_to_ch[old] = -1;
    d->rr = (d->rr + 1) % v;
    d->note_to_ch[note] = (int8_t)ch;
    midi_ch_note[ch] = (int8_t)note;
    midi_ch_held[ch] = false;
    return ch;
}

static void midi_free_channel(int dev, int ch, int note)
{
    if (ch < 0 || ch >= MAX_CHANNELS) return;
    midi_ch_note[ch] = -1;
    midi_ch_held[ch] = false;
    if (note >= 0 && note < 128 && midi_devices[dev].note_to_ch[note] == (int8_t)ch)
        midi_devices[dev].note_to_ch[note] = -1;
}

// ---------------------------------------------------------------------------
// Pitch bend
// ---------------------------------------------------------------------------

// Full wheel deflection maps to +/- this many semitones (MIDI-standard default
// bend range; controllers that send a different range still bend, just with a
// different interval).
#define FT2_MIDI_BEND_RANGE_SEMITONES 2.0

// 14-bit bend value (0..16383, 8192 = center) -> pitch offset in semitones.
static double midi_bend_semitones(int bend_value)
{
    return ((double)bend_value - 8192.0) / 8192.0 * FT2_MIDI_BEND_RANGE_SEMITONES;
}

// Apply a pitch bend (in semitones) to one engine channel: the engine's period
// is inversely proportional to pitch, so a semitone offset s scales the base
// period by 2^(-s/12). The offset is stored in ch->midiPitch, which the
// replayer subtracts from finalPeriod every tick (updateVolPanAutoVib), so
// held notes bend in real time while the wheel moves. finalPeriod is updated
// here as well so the very next rendered buffer already reflects the bend.
static void midi_apply_bend(int ch, double semitones)
{
    if (ch < 0 || ch >= MAX_CHANNELS) return;
    channel_t* chp = &channel[ch];
    const double base = (double)chp->outPeriod;
    double bent = base * pow(2.0, -semitones / 12.0);
    if (bent < 1.0) bent = 1.0;
    const int32_t delta = (int32_t)base - (int32_t)(bent + 0.5);
    chp->midiPitch = (int16_t)delta;
    chp->finalPeriod = chp->outPeriod - chp->midiPitch;
    chp->status |= CF_UPDATE_PERIOD;
}

// Panic: key-off every voice of device `dev`; dev < 0 panics all devices.
void ft2_midi_all_off(int dev)
{
    ft2_api_lock_engine();
    bool single = (dev >= 0 && dev < midi_device_count);
    int lo = 0, hi = MAX_CHANNELS;
    if (single) {
        lo = midi_devices[dev].base;
        hi = lo + midi_devices[dev].polyphony;
    }
    for (int ch = lo; ch < hi && ch < MAX_CHANNELS; ch++) {
        if (midi_ch_note[ch] >= 0) {
            keyOff(&channel[ch]);  // decay envelope, not a hard voice kill
            midi_ch_note[ch] = -1;
        }
        midi_ch_held[ch] = false;
    }
    if (single) {
        for (int i = 0; i < 128; i++) midi_devices[dev].note_to_ch[i] = -1;
        midi_devices[dev].sustain_down = false;
    } else {
        for (int d = 0; d < midi_device_count; d++) {
            for (int i = 0; i < 128; i++) midi_devices[d].note_to_ch[i] = -1;
            midi_devices[d].sustain_down = false;
        }
    }
    ft2_api_unlock_engine();
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

void ft2_midi_note_on(uint8_t midi_ch, uint8_t note, uint8_t vel, int dev)
{
    (void)midi_ch; // devices are separated by pool, not by the MIDI channel byte
    if (!midi_enabled) return;
    if (note > 127) note = 127;
    if (vel == 0) { ft2_midi_note_off(midi_ch, note, dev); return; }
    if (dev < 0 || dev >= midi_device_count) return; // unknown device: drop

    ft2_api_lock_engine();

    // MIDI note -> FT2 note byte. Middle C (MIDI 60) = FT2 49 = C-4.
    // Out-of-range MIDI notes clamp into the playable range 1..96.
    int fnote = (int)note - 11;
    if (fnote < 1) fnote = 1;
    if (fnote > 96) fnote = 96;

    // Velocity -> FT2 volume (0..64)
    int vol = ((int)vel + 1) >> 1;
    if (vol > 64) vol = 64;

    int ch = midi_alloc_channel(dev, (int)note);

    // Live monitoring on the currently selected instrument
    if (midi_instrument >= 1 && midi_instrument <= MAX_INST) {
        playTone((uint8_t)ch, midi_instrument, (uint8_t)fnote, (int8_t)vol, 0, 0);
        // New notes start at whatever the wheel is currently bent to
        midi_apply_bend(ch, midi_bend_semitones(midi_devices[dev].bend));
        updateVoices();
    }

    // Record mode: write into the pattern currently being played, row-quantized
    if (midi_recording && songPlaying) {
        uint8_t volcol = midi_record_velocity ? (uint8_t)(0x10 + vol) : 0;
        ft2_api_set_pattern_cell((int)song.pattNum, (int)song.row, ch,
                                 (uint8_t)fnote, midi_instrument, volcol, 0, 0);
    }

    ft2_api_unlock_engine();
}

void ft2_midi_note_off(uint8_t midi_ch, uint8_t note, int dev)
{
    (void)midi_ch;
    if (!midi_enabled) return;
    if (note > 127) return;
    if (dev < 0 || dev >= midi_device_count) return; // unknown device: drop

    ft2_api_lock_engine();
    int ch = (int)midi_devices[dev].note_to_ch[note];
    if (ch < 0) { ft2_api_unlock_engine(); return; }

    if (midi_devices[dev].sustain_down) {
        // Pedal down: keep the voice ringing until the pedal is released
        midi_ch_held[ch] = true;
    } else {
        // FT2 note-off path: start the decay envelope from the sustain point
        keyOff(&channel[ch]);
        midi_free_channel(dev, ch, (int)note);
    }
    ft2_api_unlock_engine();
}

// Pitch bend wheel, per device: value14 is the raw 14-bit MIDI bend value
// (0..16383, 8192 = center; LSB first, then MSB — reassembled by the Rust
// backend). Bends every currently sounding note of this device in real time
// and is remembered so newly played notes start at the current bend.
void ft2_midi_pitch_bend(uint8_t midi_ch, int value14, int dev)
{
    (void)midi_ch; // devices are separated by pool, not by the MIDI channel byte
    if (!midi_enabled) return;
    if (dev < 0 || dev >= midi_device_count) return; // unknown device: drop
    if (value14 < 0) value14 = 0;
    if (value14 > 16383) value14 = 16383;

    ft2_api_lock_engine();
    midi_devices[dev].bend = value14;
    const double semi = midi_bend_semitones(value14);

    const int base = midi_devices[dev].base;
    const int v = midi_devices[dev].polyphony;
    for (int i = 0; i < v; i++) {
        int ch = base + i;
        if (ch < MAX_CHANNELS && midi_ch_note[ch] >= 0)
            midi_apply_bend(ch, semi);
    }
    ft2_api_unlock_engine();
}

void ft2_midi_sustain(bool down, int dev)
{
    if (!midi_enabled) return;
    if (dev < 0 || dev >= midi_device_count) return; // unknown device: drop

    ft2_api_lock_engine();
    if (down) {
        midi_devices[dev].sustain_down = true;
    } else if (midi_devices[dev].sustain_down) {
        midi_devices[dev].sustain_down = false;
        // Pedal released: every pedal-held note of THIS device gets key-off
        // (decay envelope). Other devices' pedals are unaffected.
        int base = midi_devices[dev].base;
        int v = midi_devices[dev].polyphony;
        for (int i = 0; i < v; i++) {
            int ch = base + i;
            if (ch < MAX_CHANNELS && midi_ch_held[ch]) {
                int note = (int)midi_ch_note[ch];
                keyOff(&channel[ch]);
                midi_free_channel(dev, ch, note);
            }
        }
    }
    ft2_api_unlock_engine();
}

void ft2_midi_set_enabled(bool enabled)
{
    bool was;
    ft2_api_lock_engine();
    was = midi_enabled;
    midi_enabled = enabled;
    ft2_api_unlock_engine();
    if (was && !enabled) ft2_midi_all_off(-1);
}

void ft2_midi_set_instrument(uint8_t inst)
{
    ft2_api_lock_engine();
    midi_instrument = inst;
    ft2_api_unlock_engine();
}

void ft2_midi_set_record_velocity(bool on)
{
    ft2_api_lock_engine();
    midi_record_velocity = on;
    ft2_api_unlock_engine();
}

void ft2_midi_set_record(bool on)
{
    ft2_api_lock_engine();
    midi_recording = on;
    ft2_api_unlock_engine();
}

bool ft2_midi_is_recording(void)
{
    ft2_api_lock_engine();
    bool r = midi_recording;
    ft2_api_unlock_engine();
    return r;
}

// Set the per-device polyphony table: polyphonies[i] is the voice reserve for
// device index i. Recomputes the channel pools; existing note mappings are
// invalidated because pool bases may have moved. Pass count 0 to clear.
void ft2_midi_set_polyphony_table(const int* polyphonies, int count)
{
    if (count < 0) count = 0;
    if (count > FT2_MIDI_MAX_DEVICES) count = FT2_MIDI_MAX_DEVICES;
    ft2_api_lock_engine();
    for (int i = 0; i < count; i++) {
        midi_devices[i].polyphony = polyphonies ? polyphonies[i] : FT2_MIDI_DEFAULT_POLY;
    }
    midi_device_count = count;
    midi_compute_pool();
    midi_reset_mapping(); // old mappings may point outside the new pools
    ft2_api_unlock_engine();
}

int ft2_midi_get_polyphony(void)
{
    ft2_api_lock_engine();
    int total = 0;
    for (int i = 0; i < midi_device_count; i++) total += midi_devices[i].polyphony;
    ft2_api_unlock_engine();
    return total;
}

void ft2_midi_on_module_load(void)
{
    ft2_api_lock_engine();
    midi_compute_pool();
    midi_reset_mapping();
    ft2_api_unlock_engine();
}