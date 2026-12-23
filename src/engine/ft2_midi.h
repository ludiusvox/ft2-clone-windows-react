#ifndef FT2_MIDI_H
#define FT2_MIDI_H

#include <stdint.h>
#include <stdbool.h>

#ifdef __cplusplus
extern "C" {
#endif

// Hardware MIDI controller input layer (see ft2_midi.c).
// All entry points are thread-safe: they take the engine lock internally and
// are meant to be called from the midir/winmm callback thread.
//
// Every connected input device owns its own polyphony reserve: a contiguous
// range of engine channels laid out above the module's own channels. The
// device index (`dev`) is the connection order maintained by the Rust
// backend; ft2_midi_set_polyphony_table() defines the table that maps those
// indices to per-device voice counts.

#define FT2_MIDI_MAX_DEVICES   3  // must match MIDI_MAX_CONNECTIONS in lib.rs
#define FT2_MIDI_DEFAULT_POLY  8

void ft2_midi_init(void);                    // once, from ft2_api_init
void ft2_midi_set_enabled(bool enabled);      // master switch for MIDI input
void ft2_midi_note_on(uint8_t midi_ch, uint8_t note, uint8_t vel, int dev);
void ft2_midi_note_off(uint8_t midi_ch, uint8_t note, int dev);
void ft2_midi_sustain(bool down, int dev);          // CC64 sustain pedal, per device
void ft2_midi_pitch_bend(uint8_t midi_ch, int value14, int dev); // 14-bit bend wheel, per device
void ft2_midi_all_off(int dev);                     // panic; dev < 0 = all devices
void ft2_midi_set_instrument(uint8_t inst);   // FT2 instrument number (1-128) for live+record
void ft2_midi_set_record_velocity(bool on);   // record velocity -> volume column
void ft2_midi_set_record(bool on);             // record mode: live notes -> pattern cells
// Per-device polyphony table: polyphonies[i] is the voice reserve for device
// index i (0..count-1); count <= FT2_MIDI_MAX_DEVICES. Recomputes the
// channel pools and invalidates existing note mappings. Pass count 0 to clear.
void ft2_midi_set_polyphony_table(const int* polyphonies, int count);
void ft2_midi_on_module_load(void);            // recompute pools after a module load
bool ft2_midi_is_recording(void);
int  ft2_midi_get_polyphony(void);             // total voices across all devices

#ifdef __cplusplus
}
#endif

#endif
