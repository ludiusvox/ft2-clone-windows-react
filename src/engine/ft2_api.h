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
} ft2_sync_state_t;

int ft2_api_init(int sampleRate);
int ft2_api_load_module(const uint8_t *data, size_t length);
void ft2_api_play(void);
void ft2_api_pause(void);
void ft2_api_stop(void);
void ft2_api_set_position(int songPos, int row);

// Render audio (called by Rust audio thread)
void ft2_api_render_float(float *bufferL, float *bufferR, int numSamples);

// Engine tick (simulates the 60hz loop for now)
void ft2_api_tick(void);

// Fast state extraction for the UI loop
void ft2_api_get_sync_state(ft2_sync_state_t *outState);

#ifdef __cplusplus
}
#endif

#endif // FT2_API_H
