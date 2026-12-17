#pragma once
#include <stdint.h>
#include <stdbool.h>

#define CONFIG_FILE_SIZE 4096
#define DEFAULT_AUDIO_DEV_STR "Default"

enum {
    BITDEPTH_16 = 1,
    BITDEPTH_32 = 2,
    BUFFSIZE_512 = 4,
    BUFFSIZE_1024 = 8,
    BUFFSIZE_2048 = 16,
    CONFIG_HIDE_ERRORS = 1,
    CONFIG_SCREEN_AUDIO = 0,
    PRECISE_BPM = 1
};

typedef struct config_t {
    uint8_t interpolation;
    uint32_t audioFreq;
    uint32_t specialFlags;
    uint32_t specialFlags2;
    int16_t masterVol;
    int16_t boostLevel;
    bool killNotesOnStopPlay;
    int16_t stdEnvPoints[16][2][12];
    uint8_t stdVolEnvLength[16];
    uint8_t stdVolEnvSustain[16];
    uint8_t stdVolEnvLoopStart[16];
    uint8_t stdVolEnvLoopEnd[16];
    uint16_t stdFadeout[16];
    uint8_t stdVibRate[16];
    uint8_t stdVibDepth[16];
    uint8_t stdVibSweep[16];
    uint8_t stdVibType[16];
    uint8_t stdVolEnvFlags[16];
    uint8_t stdPanEnvLength[16];
    uint8_t stdPanEnvSustain[16];
    uint8_t stdPanEnvLoopStart[16];
    uint8_t stdPanEnvLoopEnd[16];
    uint8_t stdPanEnvFlags[16];
} config_t;

extern config_t config;
static inline void setConfigAudioRadioButtonStates(void) {}
static inline void showConfigScreen(void) {}
