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

void ft2_midi_init(void);                    // once, from ft2_api_init
void ft2_midi_set_enabled(bool enabled);      // master switch for MIDI input
void ft2_midi_note_on(uint8_t midi_ch, uint8_t note, uint8_t vel);
void ft2_midi_note_off(uint8_t midi_ch, uint8_t note);
void ft2_midi_sustain(bool down);              // CC64 sustain pedal
void ft2_midi_all_off(void);                   // panic (CC120-127, stop, disable)
void ft2_midi_set_instrument(uint8_t inst);   // FT2 instrument number (1-128) for live+record
void ft2_midi_set_record_velocity(bool on);   // record velocity -> volume column
void ft2_midi_set_record(bool on);             // record mode: live notes -> pattern cells
void ft2_midi_set_polyphony(int voices);       // 1..32; recomputes the channel pool
void ft2_midi_on_module_load(void);            // recompute pool after a module load
bool ft2_midi_is_recording(void);
int  ft2_midi_get_polyphony(void);

#ifdef __cplusplus
}
#endif

#endif
