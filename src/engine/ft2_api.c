#include "ft2_api.h"
#include <stdlib.h>
#include <string.h>

static bool is_playing = false;
// Initialize with some fake starting state
static ft2_sync_state_t current_state = {0, 0, 0, 6, 125};
static int dummy_tick_counter = 0;

int ft2_api_init(int sampleRate) {
    return 0; // 0 = success
}

int ft2_api_load_module(const uint8_t *data, size_t length) {
    return 0;
}

void ft2_api_play(void) {
    is_playing = true;
}

void ft2_api_pause(void) {
    is_playing = false;
}

void ft2_api_stop(void) {
    is_playing = false;
    current_state.songPos = 0;
    current_state.patternRow = 0;
    current_state.tick = 0;
    dummy_tick_counter = 0;
}

void ft2_api_set_position(int songPos, int row) {
    current_state.songPos = songPos;
    current_state.patternRow = row;
    current_state.tick = 0;
}

void ft2_api_tick(void) {
    // This is a temporary dummy tick to prove the IPC bridge works
    // before we compile the giant ft2_replayer.c loop
    if (!is_playing) return;

    dummy_tick_counter++;
    // Advance row every ~6 frames (~10 rows a second)
    if (dummy_tick_counter >= 6) {
        dummy_tick_counter = 0;
        current_state.patternRow++;

        if (current_state.patternRow >= 64) {
            current_state.patternRow = 0;
            current_state.songPos++;
        }
    }
}

void ft2_api_render_float(float *bufferL, float *bufferR, int numSamples) {
    memset(bufferL, 0, numSamples * sizeof(float));
    memset(bufferR, 0, numSamples * sizeof(float));
}

void ft2_api_get_sync_state(ft2_sync_state_t *outState) {
    if (outState) {
        *outState = current_state;
    }
}
