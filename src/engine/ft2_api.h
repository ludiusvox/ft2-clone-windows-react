#ifndef FT2_API_H
#define FT2_API_H

#include <stdint.h>
#include <stddef.h>
#include <stdbool.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
    int32_t songPos;
    int32_t patternRow;
    int32_t tick;
    int32_t speed;
    int32_t bpm;
    int32_t numChannels;
    int32_t numOrders;
    int32_t numPatterns;
    int32_t numInstruments;
    int32_t isPlaying;
    int32_t currentPattern;
    int32_t globalVolume;
    int32_t repeatStart;
    int32_t padding;
    int32_t visibleChannels;
    double playbackTimeSeconds;
} ft2_sync_state_t;

typedef struct {
    uint8_t note;
    uint8_t instr;
    uint8_t vol;
    uint8_t efx;
    uint8_t efxParam;
} ft2_pattern_cell_t;

int ft2_api_init(int sampleRate);
int ft2_api_load_module(const uint8_t *data, size_t length);
void ft2_api_play(void);
void ft2_api_play_pattern(void);
void ft2_api_pause(void);
void ft2_api_stop(void);
void ft2_api_set_position(int songPos, int row);

// Audio rendering (interleaved stereo floats)
void ft2_api_render_interleaved(float *buffer, int numFrames);
void ft2_api_set_interpolation(int interpolationType);

// 60Hz engine tick
void ft2_api_tick(void);

// Sync state for frontend
void ft2_api_get_sync_state(ft2_sync_state_t *outState);

// Module info getters
void ft2_api_get_module_name(char *outName, size_t maxLen);
void ft2_api_get_instrument_name(int instNum, char *outName, size_t maxLen);
void ft2_api_get_sample_name(int instNum, int smpNum, char *outName, size_t maxLen);
int ft2_api_get_sample_length(int instNum, int smpNum);
int ft2_api_get_sample_data(int instNum, int smpNum, int8_t *outBuffer, int maxSamples);
void ft2_api_get_orders(uint8_t *outOrders, int maxOrders);

// Pattern editing
int ft2_api_get_pattern_cell(int patt, int row, int ch, ft2_pattern_cell_t *cell);
int ft2_api_set_pattern_cell(int patt, int row, int ch, uint8_t note, uint8_t instr, uint8_t vol, uint8_t efx, uint8_t efxParam);
int ft2_api_get_pattern_num_rows(int patt);
void ft2_api_set_pattern_num_rows(int patt, int numRows);
void ft2_api_expand_pattern(int patt);
void ft2_api_shrink_pattern(int patt);

// Song & Replayer controls
void ft2_api_set_bpm(int bpm);
void ft2_api_set_speed(int speed);
void ft2_api_set_song_length(int len);
void ft2_api_set_repeat_start(int repstart);
int ft2_api_get_repeat_start(void);
void ft2_api_set_global_volume(int vol);
int ft2_api_get_global_volume(void);

// Order List Editing
void ft2_api_insert_order(int pos);
void ft2_api_delete_order(int pos);
void ft2_api_set_order_pattern(int pos, uint8_t patt);

// Sample editing
typedef struct {
    int32_t length;
    uint8_t loopType; // 0 = none, 1 = forward, 2 = pingpong
    int32_t loopStart;
    int32_t loopLength;
    uint8_t volume;
    int8_t fineTune;
    int8_t relativeNote;
    uint8_t is16Bit;
    uint8_t panning; // added for VXM save/load
    uint8_t flags;   // raw sample flags byte, added for VXM save/load
} ft2_sample_info_t;

int ft2_api_set_sample_loop(int instNum, int smpNum, uint8_t loopType, int32_t loopStart, int32_t loopLength);
int ft2_api_get_sample_info(int instNum, int smpNum, ft2_sample_info_t *outInfo);
int ft2_api_trim_sample(int instNum, int smpNum, int32_t startSample, int32_t endSample);
int ft2_api_normalize_sample(int instNum, int smpNum);

// Live note trigger (MIDI / piano keyboard) & voice position
void ft2_api_trigger_note(int ch, uint8_t note, uint8_t instr, uint8_t vol);
void ft2_api_note_off(int ch);
int32_t ft2_api_get_sample_position(int ch);
int32_t ft2_api_get_channel_period(int ch); // finalPeriod of engine channel (tests/debug)

// Channel Mute API
void ft2_api_set_channel_mute(int ch, bool mute);
bool ft2_api_get_channel_mute(int ch);
void ft2_api_toggle_channel_mute(int ch);
void ft2_api_get_channel_mutes(bool *outMutes, int maxCh);

// Instrument & Envelope editing
typedef struct {
    uint8_t flags;       // bit 0: enabled, bit 1: sustain, bit 2: loop
    uint8_t numPoints;   // 0 to 12
    uint8_t sustainPoint;// 0 to 11
    uint8_t loopStart;   // 0 to 11
    uint8_t loopEnd;     // 0 to 11
    int16_t points[12][2]; // [x, y]
} ft2_envelope_t;

typedef struct {
    int volume;
    int panning;
    int finetune;
    int relativeNote;
    int fadeout;
} ft2_instrument_params_t;

int ft2_api_get_envelope(int instNum, int envType, ft2_envelope_t *outEnv);
int ft2_api_set_envelope(int instNum, int envType, const ft2_envelope_t *inEnv);
int ft2_api_get_instrument_params(int instNum, ft2_instrument_params_t *outParams);
int ft2_api_set_instrument_params(int instNum, const ft2_instrument_params_t *inParams);
int ft2_api_get_sample_map(int instNum, uint8_t *outMap, int maxNotes);
int ft2_api_set_sample_map(int instNum, const uint8_t *inMap, int maxNotes);
int ft2_api_set_note_sample(int instNum, int note, uint8_t smpNum);

// Engine lock (recursive), exported for engine-internal modules (ft2_midi.c)
void ft2_api_lock_engine(void);
void ft2_api_unlock_engine(void);

// Oscilloscope API
typedef struct {
    uint8_t active;
    uint8_t volume;
    int8_t waveform[32];
} ft2_scope_channel_t;

void ft2_api_get_scopes(ft2_scope_channel_t *outScopes, int maxChannels);

// Visible channel count (oscilloscope / pattern columns), clamped 4..32
void ft2_api_set_visible_channels(int count);
int ft2_api_get_visible_channels(void);

// ==================== VXM project save/load support ====================
// Bulk song state accessors used by the VXM save/load commands (src-tauri/src/vxm.rs).

typedef struct {
    char name[21];        // module name (20 chars + NUL)
    int32_t bpm;
    int32_t speed;
    int32_t initialSpeed;
    int32_t numChannels;
    int32_t globalVolume;
    int32_t songLength;   // number of orders
    int32_t repeatStart;
} ft2_song_params_t;

void ft2_api_get_song_params(ft2_song_params_t *outParams);
void ft2_api_set_song_params(const ft2_song_params_t *inParams);

// Tears down the loaded song: stops playback, frees all patterns/instruments,
// resets song parameters to defaults. Used before a VXM import.
void ft2_api_reset_song(void);

int ft2_api_instr_exists(int instNum);          // 1 if instrument slot is allocated
int ft2_api_ensure_instrument(int instNum);     // allocate if missing; returns 1 on success
void ft2_api_set_instrument_name(int instNum, const char *name);

void ft2_api_set_orders(const uint8_t *orders, int count); // bulk order list + song length

// Pattern cell blobs: flat arrays of note_t (5 bytes: note,instr,vol,efx,efxData),
// row-major with a MAX_CHANNELS (32) stride. get returns bytes copied (0 = empty),
// set replaces the whole pattern (allocating as needed) and returns 0 on success.
int ft2_api_get_pattern_rows(int patt, uint8_t *outCells, int maxCells);
int ft2_api_set_pattern_rows(int patt, int numRows, const uint8_t *cells, int cellBytes);

// Raw sample audio as stored in the engine (absolute samples, native endian:
// 1 byte/sample 8-bit, 2 bytes/sample 16-bit). get returns bytes copied (0 = none).
int ft2_api_get_sample_raw(int instNum, int smpNum, uint8_t *outBuf, int maxBytes);

// Replaces a sample slot's header + audio buffer. hdr supplies length/loop/volume/
// finetune/flags/panning/relativeNote; data supplies the raw audio bytes.
// Returns 0 on success, -1 on bad arguments.
int ft2_api_set_sample_data(int instNum, int smpNum, const ft2_sample_info_t *hdr, const uint8_t *data, int byteLen);
void ft2_api_set_sample_name(int instNum, int smpNum, const char *name);

#ifdef __cplusplus
}
#endif

#endif // FT2_API_H
