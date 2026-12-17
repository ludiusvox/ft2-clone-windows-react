#pragma once
#include <stdint.h>
#include <stdbool.h>

#define SB_MASTERVOL_SCROLL 0
#define SB_POS_ED 1
#define SB_CHAN_SCROLL 2
#define SB_SAMPLE_LIST 3
#define PB_CHAN_SCROLL_LEFT 4
#define PB_CHAN_SCROLL_RIGHT 5

#define DONT_TRIGGER_CALLBACK 0
#define TRIGGER_CALLBACK 1

static inline void drawScrollBar(int sb) { (void)sb; }
static inline void showScrollBar(int sb) { (void)sb; }
static inline void hideScrollBar(int sb) { (void)sb; }
static inline void setScrollBarEnd(int sb, int end) { (void)sb; (void)end; }
static inline void setScrollBarPos(int sb, int pos, int trigger) { (void)sb; (void)pos; (void)trigger; }
static inline void setScrollBarPageLength(int sb, int len) { (void)sb; (void)len; }
static inline void showPushButton(int pb) { (void)pb; }
static inline void hidePushButton(int pb) { (void)pb; }
static inline int getMaxVisibleChannels(void) { return 12; }

static inline void okBox(int type, const char *title, const char *text, void *callback) {
    (void)type; (void)title; (void)text; (void)callback;
}

static inline void killPatternIfUnused(uint16_t pattNum) { (void)pattNum; }
static inline void checkMarkLimits(void) {}
static inline void drawSampleC4Hz(void) {}
static inline void resetPlaybackTime(void) {}
static inline void pbSwapInstrBank(void) {}
static inline void updateTextBoxPointers(void) {}
static inline void updateNewInstrument(void) {}
static inline void updateAdvEdit(void) {}
static inline void updateNewSample(void) {}
