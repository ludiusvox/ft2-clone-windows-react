#pragma once
#include <stdint.h>
#include <stdbool.h>

#define MAX_WAV_RENDER_FREQ 192000

static inline void setWavRenderBitDepth(int bitDepth) { (void)bitDepth; }
static inline void setWavRenderFrequency(uint32_t freq) { (void)freq; }
static inline void updateWavRendererSettings(void) {}
