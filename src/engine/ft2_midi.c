// ft2_midi.c — Hardware MIDI controller input layer.
//
// Design: MIDI controllers are the only note-input device (no PC keyboard
// note playing). Incoming notes are mapped onto an engine channel pool that
// starts ABOVE the module's own channels ("additional channels"); song.numChannels
// is raised so the replayer/mixer actually covers the pool.
//
// Note mapping: MIDI note 60 (middle C) -> FT2 note byte 49 (C-4);
// FT2 note bytes outside 1..96 are clamped. Velocity -> FT2 volume 0..64.
//
// Sustain pedal (CC64): while down, note-offs only mark channels as held
// (voices keep ringing); on pedal-up every held channel gets keyOff(), which
// runs the FT2 note-off path (decay envelope from the sustain point).
//
// All entry points take the engine lock (recursive) internally, so they are
// safe to call from the midir/winmm callback thread.

#include <stdlib.h> // before ft2 headers: ft2_replayer.h's freeSmpData() calls free()
#include <string.h>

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
static int midi_polyphony = 8;
static int midi_pool_base = 0;        // first engine channel of the MIDI pool
static bool midi_sustain_down = false;

static int8_t midi_note_to_ch[128];        // MIDI note -> engine channel (-1 = free)
static int8_t midi_ch_note[MAX_CHANNELS];  // engine channel -> MIDI note (-1 = free)
static bool midi_ch_held[MAX_CHANNELS];    // channel holds a pedal-released note
static int midi_rr = 0;                    // round-robin allocation cursor

static void midi_reset_mapping(void)
{
    for (int i = 0; i < 128; i++) midi_note_to_ch[i] = -1;
    for (int i = 0; i < MAX_CHANNELS; i++) {
        midi_ch_note[i] = -1;
        midi_ch_held[i] = false;
    }
    midi_sustain_down = false;
    midi_rr = 0;
}

void ft2_midi_init(void)
{
    midi_enabled = false;
    midi_recording = false;
    midi_record_velocity = true;
    midi_instrument = 1;
    midi_polyphony = 8;
    midi_pool_base = 0;
    midi_reset_mapping();
}

// Compute the MIDI voice channel pool and make sure the replayer/mixer cover
// it (every mixing loop stops at song.numChannels). The pool starts above the
// module's own channels; if the module already uses all 32, the pool overlaps
// the top channels. song.numChannels is kept EVEN (FT2 convention, see
// updateChanNums' ASSERT).
static void midi_compute_pool(void)
{
    int v = midi_polyphony;
    if (v < 1) v = 1;
    if (v > MAX_CHANNELS) v = MAX_CHANNELS;
    midi_polyphony = v;

    int nc = song.numChannels;
    if (nc < 1) nc = 1;

    int base = nc;
    if (base + v > MAX_CHANNELS) base = MAX_CHANNELS - v;
    if (base < 0) base = 0;
    midi_pool_base = base;

    int want = base + v;
    if ((want & 1) != 0) want++;
    if (want > MAX_CHANNELS) want = MAX_CHANNELS;
    if (want < 2) want = 2;
    if (want > song.numChannels) song.numChannels = (int16_t)want;
}

// Allocate an engine channel for a MIDI note (round-robin, steal on full).
static int midi_alloc_channel(int note)
{
    // Retrigger of an already-active note: reuse its channel. FT2 channels are
    // monophonic, so a retrigger replaces the voice anyway.
    if (midi_note_to_ch[note] >= 0) return (int)midi_note_to_ch[note];

    int v = midi_polyphony;
    // First free pool slot, scanning from the round-robin cursor
    for (int i = 0; i < v; i++) {
        int idx = (midi_rr + i) % v;
        int ch = midi_pool_base + idx;
        if (ch >= 0 && ch < MAX_CHANNELS && midi_ch_note[ch] < 0) {
            midi_rr = (idx + 1) % v;
            midi_note_to_ch[note] = (int8_t)ch;
            midi_ch_note[ch] = (int8_t)note;
            midi_ch_held[ch] = false;
            return ch;
        }
    }
    // Pool full: steal the cursor channel (the stolen voice is replaced by the
    // new note on the same channel regardless)
    int ch = midi_pool_base + (midi_rr % v);
    int8_t old = midi_ch_note[ch];
    if (old >= 0) midi_note_to_ch[old] = -1;
    midi_rr = (midi_rr + 1) % v;
    midi_note_to_ch[note] = (int8_t)ch;
    midi_ch_note[ch] = (int8_t)note;
    midi_ch_held[ch] = false;
    return ch;
}

static void midi_free_channel(int ch, int note)
{
    if (ch < 0 || ch >= MAX_CHANNELS) return;
    midi_ch_note[ch] = -1;
    midi_ch_held[ch] = false;
    if (note >= 0 && note < 128 && midi_note_to_ch[note] == (int8_t)ch)
        midi_note_to_ch[note] = -1;
}

void ft2_midi_all_off(void)
{
    ft2_api_lock_engine();
    for (int ch = 0; ch < MAX_CHANNELS; ch++) {
        if (midi_ch_note[ch] >= 0) {
            keyOff(&channel[ch]);  // decay envelope, not a hard voice kill
            midi_ch_note[ch] = -1;
        }
        midi_ch_held[ch] = false;
    }
    for (int i = 0; i < 128; i++) midi_note_to_ch[i] = -1;
    midi_sustain_down = false;
    ft2_api_unlock_engine();
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

void ft2_midi_note_on(uint8_t midi_ch, uint8_t note, uint8_t vel)
{
    (void)midi_ch; // v1: all MIDI channels share one engine pool
    if (!midi_enabled) return;
    if (note > 127) note = 127;
    if (vel == 0) { ft2_midi_note_off(midi_ch, note); return; }

    ft2_api_lock_engine();

    // MIDI note -> FT2 note byte. Middle C (MIDI 60) = FT2 49 = C-4.
    // Out-of-range MIDI notes clamp into the playable range 1..96.
    int fnote = (int)note - 11;
    if (fnote < 1) fnote = 1;
    if (fnote > 96) fnote = 96;

    // Velocity -> FT2 volume (0..64)
    int vol = ((int)vel + 1) >> 1;
    if (vol > 64) vol = 64;

    int ch = midi_alloc_channel((int)note);

    // Live monitoring on the currently selected instrument
    if (midi_instrument >= 1 && midi_instrument <= MAX_INST) {
        playTone((uint8_t)ch, midi_instrument, (uint8_t)fnote, (int8_t)vol, 0, 0);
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

void ft2_midi_note_off(uint8_t midi_ch, uint8_t note)
{
    (void)midi_ch;
    if (!midi_enabled) return;
    if (note > 127) return;

    ft2_api_lock_engine();
    int ch = (int)midi_note_to_ch[note];
    if (ch < 0) { ft2_api_unlock_engine(); return; }

    if (midi_sustain_down) {
        // Pedal down: keep the voice ringing until the pedal is released
        midi_ch_held[ch] = true;
    } else {
        // FT2 note-off path: start the decay envelope from the sustain point
        keyOff(&channel[ch]);
        midi_free_channel(ch, (int)note);
    }
    ft2_api_unlock_engine();
}

void ft2_midi_sustain(bool down)
{
    if (!midi_enabled) return;

    ft2_api_lock_engine();
    if (down) {
        midi_sustain_down = true;
    } else if (midi_sustain_down) {
        midi_sustain_down = false;
        // Pedal released: every pedal-held note gets key-off (decay envelope)
        for (int ch = 0; ch < MAX_CHANNELS; ch++) {
            if (midi_ch_held[ch]) {
                int note = (int)midi_ch_note[ch];
                keyOff(&channel[ch]);
                midi_free_channel(ch, note);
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
    if (was && !enabled) ft2_midi_all_off();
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

void ft2_midi_set_polyphony(int voices)
{
    ft2_api_lock_engine();
    midi_polyphony = voices;
    midi_compute_pool();
    midi_reset_mapping(); // old mappings may point outside the new pool
    ft2_api_unlock_engine();
}

int ft2_midi_get_polyphony(void)
{
    ft2_api_lock_engine();
    int v = midi_polyphony;
    ft2_api_unlock_engine();
    return v;
}

void ft2_midi_on_module_load(void)
{
    ft2_api_lock_engine();
    midi_compute_pool();
    midi_reset_mapping();
    ft2_api_unlock_engine();
}