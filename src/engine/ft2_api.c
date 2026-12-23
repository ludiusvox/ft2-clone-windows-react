#include "ft2_api.h"
#include "ft2_header.h"
#include "ft2_audio.h"
#include "ft2_wav_renderer.h"
#include "ft2_replayer.h"
#include "ft2_tables.h"
#include "ft2_structs.h"
#include "ft2_midi.h"
#include "mixer/ft2_mix.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <time.h>

#ifdef _WIN32
#include <windows.h>
static CRITICAL_SECTION engine_lock;
static bool engine_lock_inited = false;
static inline void api_lock(void) {
    if (!engine_lock_inited) {
        InitializeCriticalSection(&engine_lock);
        engine_lock_inited = true;
    }
    EnterCriticalSection(&engine_lock);
}
static inline void api_unlock(void) {
    LeaveCriticalSection(&engine_lock);
}
static inline bool api_trylock(void) {
    if (!engine_lock_inited) {
        InitializeCriticalSection(&engine_lock);
        engine_lock_inited = true;
    }
    return TryEnterCriticalSection(&engine_lock) != 0;
}
#else
#include <pthread.h>
static pthread_mutex_t engine_lock;
static pthread_once_t engine_lock_once = PTHREAD_ONCE_INIT;

static void init_engine_lock(void) {
    pthread_mutexattr_t attr;
    pthread_mutexattr_init(&attr);
    pthread_mutexattr_settype(&attr, PTHREAD_MUTEX_RECURSIVE);
    pthread_mutex_init(&engine_lock, &attr);
    pthread_mutexattr_destroy(&attr);
}

static inline void api_lock(void) {
    pthread_once(&engine_lock_once, init_engine_lock);
    pthread_mutex_lock(&engine_lock);
}
static inline void api_unlock(void) {
    pthread_mutex_unlock(&engine_lock);
}
static inline bool api_trylock(void) {
    pthread_once(&engine_lock_once, init_engine_lock);
    return pthread_mutex_trylock(&engine_lock) == 0;
}
#endif

// Exported engine lock for engine-internal modules (ft2_midi.c).
// Recursive on both Windows (CRITICAL_SECTION) and POSIX (PTHREAD_MUTEX_RECURSIVE).
void ft2_api_lock_engine(void) { api_lock(); }
void ft2_api_unlock_engine(void) { api_unlock(); }

// --- Playback clock (wall-clock based, drives the UI "Time" display) ---
static uint64_t g_playbackStartMs = 0;      // 0 = stopped
static int g_visibleChannels = 32;           // number of channel scopes/pattern columns shown

static uint64_t get_time_ms(void) {
#ifdef _WIN32
    return (uint64_t)GetTickCount64();
#else
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (uint64_t)ts.tv_sec * 1000ull + (uint64_t)ts.tv_nsec / 1000000ull;
#endif
}

int ft2_api_init(int sampleRate) {
    api_lock();
    calcMiscReplayerVars();
    setupReplayer();
    ft2_midi_init();
    audio.freq = (sampleRate > 0) ? sampleRate : 48000;
    audio.linearPeriodsFlag = true;
    note2PeriodLUT = linearPeriodLUT;
    calcPanningTable();
    calcReplayerVars(FT2_REF_AUDIO_RATE, audio.freq);
    setMixerBPM(125);
    setAudioAmp(32, 256, true);
    setupAudioBuffers();
    audio.tickSampleCounter = 0;
    api_unlock();
    return 0;
}

void ft2_api_play(void) {
    api_lock();
    g_playbackStartMs = get_time_ms();
    pbPlaySong();
    api_unlock();
}

void ft2_api_play_pattern(void) {
    api_lock();
    g_playbackStartMs = get_time_ms();
    pbPlayPtn();
    api_unlock();
}

void ft2_api_pause(void) {
    api_lock();
    g_playbackStartMs = 0;
    songPlaying = false;
    playMode = PLAYMODE_IDLE;
    api_unlock();
}

void ft2_api_stop(void) {
    api_lock();
    g_playbackStartMs = 0;
    songPlaying = false;
    playMode = PLAYMODE_IDLE;
    stopVoices();
    ft2_midi_all_off(-1);
    setSongPos(0, 0, RESET_SONG_TICK);
    api_unlock();
}

void ft2_api_set_position(int songPos, int row) {
    fprintf(stderr, "[C ENGINE] ft2_api_set_position: songPos=%d, row=%d\n", songPos, row);
    api_lock();
    setSongPos(songPos, row, RESET_SONG_TICK);
    api_unlock();
}

void ft2_api_tick(void) {
    api_lock();
    if (songPlaying) {
        tickReplayer();
    }
    api_unlock();
}

void ft2_api_get_sync_state(ft2_sync_state_t *outState) {
    if (!outState) return;
    api_lock();
    outState->songPos = songPlaying ? song.curReplayerSongPos : song.songPos;
    outState->patternRow = songPlaying ? song.curReplayerRow : song.row;
    outState->tick = songPlaying ? song.curReplayerTick : song.tick;
    outState->speed = song.speed;
    outState->bpm = song.BPM;
    outState->numChannels = song.numChannels;
    outState->numOrders = song.songLength;
    outState->numPatterns = MAX_PATTERNS;
    outState->numInstruments = MAX_INST;
    outState->isPlaying = songPlaying ? 1 : 0;
    outState->currentPattern = songPlaying ? song.curReplayerPattNum : ((song.songPos >= 0 && song.songPos < MAX_ORDERS) ? song.orders[song.songPos] : 0);
    outState->globalVolume = song.globalVolume;
    outState->repeatStart = song.songLoopStart;

    // Playback clock: wall-clock time since playback started (smooth, always iterates).
    if (songPlaying && g_playbackStartMs > 0) {
        outState->playbackTimeSeconds = (double)(get_time_ms() - g_playbackStartMs) / 1000.0;
    } else {
        outState->playbackTimeSeconds = 0.0;
    }
    outState->visibleChannels = g_visibleChannels;

    api_unlock();
}

void ft2_api_set_visible_channels(int count) {
    if (count < 4) count = 4;
    if (count > MAX_CHANNELS) count = MAX_CHANNELS;
    api_lock();
    g_visibleChannels = count;
    api_unlock();
}

int ft2_api_get_visible_channels(void) {
    api_lock();
    int res = g_visibleChannels;
    api_unlock();
    return res;
}

void ft2_api_get_module_name(char *outName, size_t maxLen) {
    if (!outName || maxLen == 0) return;
    api_lock();
    snprintf(outName, maxLen, "%s", song.name);
    api_unlock();
}

void ft2_api_get_instrument_name(int instNum, char *outName, size_t maxLen) {
    if (!outName || maxLen == 0) return;
    api_lock();
    if (instNum >= 1 && instNum <= MAX_INST) {
        snprintf(outName, maxLen, "%s", song.instrName[instNum]);
    } else {
        outName[0] = '\0';
    }
    api_unlock();
}

void ft2_api_get_sample_name(int instNum, int smpNum, char *outName, size_t maxLen) {
    if (!outName || maxLen == 0) return;
    api_lock();
    if (instNum >= 1 && instNum <= MAX_INST && smpNum >= 0 && smpNum < MAX_SMP_PER_INST && instr[instNum]) {
        snprintf(outName, maxLen, "%s", instr[instNum]->smp[smpNum].name);
    } else {
        outName[0] = '\0';
    }
    api_unlock();
}

int ft2_api_get_sample_length(int instNum, int smpNum) {
    api_lock();
    int len = 0;
    if (instNum >= 1 && instNum <= MAX_INST && smpNum >= 0 && smpNum < MAX_SMP_PER_INST && instr[instNum]) {
        len = instr[instNum]->smp[smpNum].length;
    }
    api_unlock();
    return len;
}

int ft2_api_get_sample_data(int instNum, int smpNum, int8_t *outBuffer, int maxSamples) {
    if (!outBuffer || maxSamples <= 0) return 0;
    api_lock();
    int readCount = 0;
    if (instNum >= 1 && instNum <= MAX_INST && smpNum >= 0 && smpNum < MAX_SMP_PER_INST && instr[instNum]) {
        sample_t *s = &instr[instNum]->smp[smpNum];
        if (s->dataPtr && s->length > 0) {
            readCount = (s->length < maxSamples) ? s->length : maxSamples;
            if (s->flags & SAMPLE_16BIT) {
                int16_t *s16 = (int16_t *)s->dataPtr;
                for (int i = 0; i < readCount; i++) {
                    outBuffer[i] = (int8_t)(s16[i] >> 8);
                }
            } else {
                memcpy(outBuffer, s->dataPtr, readCount);
            }
        }
    }
    api_unlock();
    return readCount;
}

void ft2_api_get_orders(uint8_t *outOrders, int maxOrders) {
    if (!outOrders || maxOrders <= 0) return;
    api_lock();
    int count = (maxOrders < MAX_ORDERS) ? maxOrders : MAX_ORDERS;
    memcpy(outOrders, song.orders, count);
    api_unlock();
}

void ft2_api_render_interleaved(float *buffer, int numFrames) {
    if (!buffer || numFrames <= 0) return;
    if (!api_trylock()) {
        memset(buffer, 0, numFrames * 2 * sizeof(float));
        return;
    }
    // ft2_audio_render_float mixes into an internal buffer of maxSamplesPerTick
    // samples (see setupAudioBuffers); segment the request so ANY numFrames is
    // safe — a single oversized call would write out of bounds (heap corruption).
    const int32_t maxFreq = MAX(MAX_AUDIO_FREQ, MAX_WAV_RENDER_FREQ);
    const int maxSeg = (int)ceil((double)maxFreq / (double)(MIN_BPM / 2.5)) + 1;
    int off = 0;
    while (off < numFrames) {
        int n = (numFrames - off) < maxSeg ? (numFrames - off) : maxSeg;
        ft2_audio_render_float(buffer + (size_t)off * 2, (uint32_t)n);
        off += n;
    }
    api_unlock();
}

void ft2_api_set_interpolation(int interpolationType) {
    if (interpolationType < 0 || interpolationType > 5) return;
    api_lock();
    audioSetInterpolationType((uint8_t)interpolationType);
    api_unlock();
}

int ft2_api_get_pattern_cell(int patt, int row, int ch, ft2_pattern_cell_t *cell) {
    if (!cell || patt < 0 || patt >= MAX_PATTERNS || ch < 0 || ch >= MAX_CHANNELS) return -1;
    api_lock();
    int numRows = patternNumRows[patt];
    if (row < 0 || row >= numRows) {
        api_unlock();
        return -1;
    }

    if (pattern[patt] == NULL) {
        memset(cell, 0, sizeof(ft2_pattern_cell_t));
        api_unlock();
        return 0;
    }

    note_t *n = &pattern[patt][row * MAX_CHANNELS + ch];
    cell->note = n->note;
    cell->instr = n->instr;
    cell->vol = n->vol;
    cell->efx = n->efx;
    cell->efxParam = n->efxData;
    api_unlock();
    return 0;
}

int ft2_api_set_pattern_cell(int patt, int row, int ch, uint8_t note, uint8_t instr, uint8_t vol, uint8_t efx, uint8_t efxParam) {
    if (patt < 0 || patt >= MAX_PATTERNS || ch < 0 || ch >= MAX_CHANNELS) return -1;
    api_lock();
    int numRows = patternNumRows[patt];
    if (row < 0 || row >= numRows) {
        api_unlock();
        return -1;
    }

    if (pattern[patt] == NULL) {
        pattern[patt] = (note_t *)calloc(numRows * MAX_CHANNELS, sizeof(note_t));
        if (pattern[patt] == NULL) {
            api_unlock();
            return -1;
        }
    }

    note_t *n = &pattern[patt][row * MAX_CHANNELS + ch];
    n->note = note;
    n->instr = instr;
    n->vol = vol;
    n->efx = efx;
    n->efxData = efxParam;
    api_unlock();
    return 0;
}

int ft2_api_get_pattern_num_rows(int patt) {
    if (patt < 0 || patt >= MAX_PATTERNS) return 64;
    api_lock();
    int res = patternNumRows[patt];
    api_unlock();
    return res;
}

void ft2_api_set_pattern_num_rows(int patt, int numRows) {
    if (patt < 0 || patt >= MAX_PATTERNS) return;
    if (numRows < 1) numRows = 1;
    if (numRows > MAX_PATT_LEN) numRows = MAX_PATT_LEN;

    api_lock();
    if (pattern[patt] != NULL && numRows != patternNumRows[patt]) {
        note_t *newPatt = (note_t *)calloc(numRows * MAX_CHANNELS, sizeof(note_t));
        if (newPatt) {
            int copyRows = (numRows < patternNumRows[patt]) ? numRows : patternNumRows[patt];
            memcpy(newPatt, pattern[patt], copyRows * MAX_CHANNELS * sizeof(note_t));
            free(pattern[patt]);
            pattern[patt] = newPatt;
        }
    }
    patternNumRows[patt] = numRows;
    api_unlock();
}

void ft2_api_expand_pattern(int patt) {
    if (patt < 0 || patt >= MAX_PATTERNS) return;
    api_lock();
    int oldRows = patternNumRows[patt];
    int newRows = oldRows * 2;
    if (newRows > MAX_PATT_LEN) newRows = MAX_PATT_LEN;
    if (pattern[patt] == NULL || newRows == oldRows) {
        patternNumRows[patt] = newRows;
        api_unlock();
        return;
    }

    note_t *newPatt = (note_t *)calloc(newRows * MAX_CHANNELS, sizeof(note_t));
    if (newPatt) {
        for (int r = 0; r < oldRows && (r * 2) < newRows; r++) {
            memcpy(&newPatt[(r * 2) * MAX_CHANNELS], &pattern[patt][r * MAX_CHANNELS], MAX_CHANNELS * sizeof(note_t));
        }
        free(pattern[patt]);
        pattern[patt] = newPatt;
        patternNumRows[patt] = newRows;
    }
    api_unlock();
}

void ft2_api_shrink_pattern(int patt) {
    if (patt < 0 || patt >= MAX_PATTERNS) return;
    api_lock();
    int oldRows = patternNumRows[patt];
    int newRows = oldRows / 2;
    if (newRows < 1) newRows = 1;
    if (pattern[patt] == NULL || newRows == oldRows) {
        patternNumRows[patt] = newRows;
        api_unlock();
        return;
    }

    note_t *newPatt = (note_t *)calloc(newRows * MAX_CHANNELS, sizeof(note_t));
    if (newPatt) {
        for (int r = 0; r < newRows; r++) {
            memcpy(&newPatt[r * MAX_CHANNELS], &pattern[patt][(r * 2) * MAX_CHANNELS], MAX_CHANNELS * sizeof(note_t));
        }
        free(pattern[patt]);
        pattern[patt] = newPatt;
        patternNumRows[patt] = newRows;
    }
    api_unlock();
}

void ft2_api_set_bpm(int bpm) {
    if (bpm < 32) bpm = 32;
    if (bpm > 255) bpm = 255;
    api_lock();
    song.BPM = bpm;
    setMixerBPM(bpm);
    api_unlock();
}

void ft2_api_set_speed(int speed) {
    if (speed < 1) speed = 1;
    if (speed > 31) speed = 31;
    api_lock();
    song.speed = speed;
    if (song.tick > speed) song.tick = speed;
    api_unlock();
}

void ft2_api_set_song_length(int len) {
    if (len < 1) len = 1;
    if (len > 256) len = 256;
    api_lock();
    song.songLength = len;
    if (song.songPos >= song.songLength) song.songPos = song.songLength - 1;
    if (song.songLoopStart >= song.songLength) song.songLoopStart = song.songLength - 1;
    api_unlock();
}

void ft2_api_set_repeat_start(int repstart) {
    if (repstart < 0) repstart = 0;
    if (repstart >= 256) repstart = 255;
    api_lock();
    song.songLoopStart = repstart;
    if (song.songLoopStart >= song.songLength) song.songLoopStart = song.songLength - 1;
    api_unlock();
}

int ft2_api_get_repeat_start(void) {
    api_lock();
    int res = song.songLoopStart;
    api_unlock();
    return res;
}

void ft2_api_set_global_volume(int vol) {
    if (vol < 0) vol = 0;
    if (vol > 64) vol = 64;
    api_lock();
    song.globalVolume = vol;
    api_unlock();
}

int ft2_api_get_global_volume(void) {
    api_lock();
    int res = song.globalVolume;
    api_unlock();
    return res;
}

void ft2_api_insert_order(int pos) {
    if (pos < 0 || pos >= 256) return;
    fprintf(stderr, "[C ENGINE] ft2_api_insert_order: pos=%d\n", pos);
    api_lock();

    uint8_t highestPatt = 0;
    for (int i = 0; i < song.songLength; i++) {
        if (song.orders[i] >= highestPatt) {
            highestPatt = song.orders[i] + 1;
        }
    }

    int insertPos = pos + 1;
    if (insertPos >= 256) insertPos = 255;

    if (song.songLength < 256) song.songLength++;

    for (int i = song.songLength - 1; i > insertPos; i--) {
        song.orders[i] = song.orders[i - 1];
    }
    song.orders[insertPos] = highestPatt;

    api_unlock();
}

void ft2_api_delete_order(int pos) {
    if (pos < 0 || pos >= song.songLength) return;
    fprintf(stderr, "[C ENGINE] ft2_api_delete_order: pos=%d\n", pos);
    api_lock();
    for (int i = pos; i < song.songLength - 1; i++) {
        song.orders[i] = song.orders[i + 1];
    }
    song.orders[song.songLength - 1] = 0;
    if (song.songLength > 1) song.songLength--;
    if (song.songPos >= song.songLength) song.songPos = song.songLength - 1;
    api_unlock();
}

void ft2_api_set_order_pattern(int pos, uint8_t patt) {
    if (pos < 0 || pos >= 256) return;
    fprintf(stderr, "[C ENGINE] ft2_api_set_order_pattern: pos=%d, patt=%d\n", pos, patt);
    api_lock();
    song.orders[pos] = patt;
    if (song.songPos == pos) {
        song.pattNum = patt;
        song.curReplayerPattNum = patt;
        song.currNumRows = patternNumRows[patt];
    }
    api_unlock();
}

int ft2_api_set_sample_loop(int instNum, int smpNum, uint8_t loopType, int32_t loopStart, int32_t loopLength) {
    if (instNum < 0 || instNum >= MAX_INST || smpNum < 0 || smpNum >= MAX_SMP_PER_INST) return -1;
    api_lock();
    if (instr[instNum] == NULL && instNum >= 1 && instNum <= MAX_INST) {
        allocateInstr((int16_t)instNum);
    }
    instr_t *ins = instr[instNum];
    if (!ins) {
        api_unlock();
        return -1;
    }
    sample_t *s = &ins->smp[smpNum];

    s->flags &= ~(LOOP_FORWARD | LOOP_PINGPONG);
    s->flags |= (loopType & (LOOP_FORWARD | LOOP_PINGPONG));
    if (loopStart < 0) loopStart = 0;
    if (loopStart > s->length) loopStart = s->length;
    if (loopLength < 0) loopLength = 0;
    if (loopStart + loopLength > s->length) loopLength = s->length - loopStart;

    s->loopStart = loopStart;
    s->loopLength = loopLength;
    api_unlock();
    return 0;
}

int ft2_api_get_sample_info(int instNum, int smpNum, ft2_sample_info_t *outInfo) {
    if (!outInfo || instNum < 1 || instNum > MAX_INST || smpNum < 0 || smpNum >= MAX_SMP_PER_INST) return -1;
    api_lock();
    memset(outInfo, 0, sizeof(ft2_sample_info_t));
    instr_t *ins = instr[instNum];
    if (ins) {
        sample_t *s = &ins->smp[smpNum];
        outInfo->length = s->length;
        outInfo->loopType = GET_LOOPTYPE(s->flags);
        outInfo->loopStart = s->loopStart;
        outInfo->loopLength = s->loopLength;
        outInfo->volume = s->volume;
        outInfo->fineTune = s->finetune;
        outInfo->relativeNote = s->relativeNote;
        outInfo->is16Bit = (s->flags & SAMPLE_16BIT) ? 1 : 0;
        outInfo->panning = s->panning;
        outInfo->flags = s->flags;
    }
    api_unlock();
    return 0;
}

int ft2_api_trim_sample(int instNum, int smpNum, int32_t startSample, int32_t endSample) {
    if (instNum < 0 || instNum >= MAX_INST || smpNum < 0 || smpNum >= MAX_SMP_PER_INST) return -1;
    api_lock();
    instr_t *ins = instr[instNum];
    if (!ins) {
        api_unlock();
        return -1;
    }
    sample_t *s = &ins->smp[smpNum];
    if (!s->dataPtr || s->length <= 0) {
        api_unlock();
        return -1;
    }

    if (startSample < 0) startSample = 0;
    if (endSample > s->length) endSample = s->length;
    if (startSample >= endSample) {
        api_unlock();
        return -1;
    }

    int32_t newLen = endSample - startSample;
    int bytesPerSample = (s->flags & SAMPLE_16BIT) ? 2 : 1;
    int8_t *newData = (int8_t *)malloc(newLen * bytesPerSample + SAMPLE_PAD_LENGTH);
    if (!newData) {
        api_unlock();
        return -1;
    }

    memset(newData, 0, newLen * bytesPerSample + SAMPLE_PAD_LENGTH);
    memcpy(newData + SMP_DAT_OFFSET, s->dataPtr + startSample * bytesPerSample, newLen * bytesPerSample);

    freeSmpData(s);
    s->origDataPtr = newData;
    s->dataPtr = newData + SMP_DAT_OFFSET;
    s->length = newLen;
    s->loopStart = 0;
    s->loopLength = 0;
    s->flags &= ~(LOOP_FORWARD | LOOP_PINGPONG);
    api_unlock();
    return 0;
}

int ft2_api_normalize_sample(int instNum, int smpNum) {
    if (instNum < 0 || instNum >= MAX_INST || smpNum < 0 || smpNum >= MAX_SMP_PER_INST) return -1;
    api_lock();
    instr_t *ins = instr[instNum];
    if (!ins) {
        api_unlock();
        return -1;
    }
    sample_t *s = &ins->smp[smpNum];
    if (!s->dataPtr || s->length <= 0) {
        api_unlock();
        return -1;
    }

    if (s->flags & SAMPLE_16BIT) {
        int16_t *s16 = (int16_t *)s->dataPtr;
        int16_t maxPeak = 0;
        for (int32_t i = 0; i < s->length; i++) {
            int16_t val = abs(s16[i]);
            if (val > maxPeak) maxPeak = val;
        }
        if (maxPeak > 0 && maxPeak < 32767) {
            double scale = 32767.0 / (double)maxPeak;
            for (int32_t i = 0; i < s->length; i++) {
                int32_t v = (int32_t)round(s16[i] * scale);
                if (v > 32767) v = 32767;
                if (v < -32768) v = -32768;
                s16[i] = (int16_t)v;
            }
        }
    } else {
        int8_t *s8 = s->dataPtr;
        int8_t maxPeak = 0;
        for (int32_t i = 0; i < s->length; i++) {
            int8_t val = abs(s8[i]);
            if (val > maxPeak) maxPeak = val;
        }
        if (maxPeak > 0 && maxPeak < 127) {
            double scale = 127.0 / (double)maxPeak;
            for (int32_t i = 0; i < s->length; i++) {
                int32_t v = (int32_t)round(s8[i] * scale);
                if (v > 127) v = 127;
                if (v < -128) v = -128;
                s8[i] = (int8_t)v;
            }
        }
    }
    api_unlock();
    return 0;
}

void ft2_api_trigger_note(int ch, uint8_t note, uint8_t instNum, uint8_t vol) {
    if (ch < 0 || ch >= MAX_CHANNELS) return;
    api_lock();
    if (instr[instNum] == NULL && instNum >= 1 && instNum <= MAX_INST) {
        allocateInstr((int16_t)instNum);
    }
    playTone((uint8_t)ch, (uint8_t)instNum, note, vol > 0 ? (int8_t)vol : -1, 0, 0);
    updateVoices();
    api_unlock();
}

void ft2_api_note_off(int ch) {
    if (ch < 0 || ch >= MAX_CHANNELS) return;
    api_lock();
    playTone((uint8_t)ch, 0, NOTE_OFF, -1, 0, 0);
    stopVoice(ch);
    updateVoices();
    api_unlock();
}

int32_t ft2_api_get_sample_position(int ch) {
    if (ch < 0 || ch >= MAX_CHANNELS) return -1;
    api_lock();
    int32_t pos = -1;
    voice_t *v = &voice[ch];
    if (v && v->active) {
        pos = v->position;
    }
    api_unlock();
    return pos;
}

// Current playback period of an engine channel (0 = inactive/unknown).
// Used by tests to observe pitch-bend offsets; small enough to be useful
// for debugging too.
int32_t ft2_api_get_channel_period(int ch) {
    if (ch < 0 || ch >= MAX_CHANNELS) return 0;
    api_lock();
    int32_t p = (int32_t)channel[ch].finalPeriod;
    api_unlock();
    return p;
}

void ft2_api_set_channel_mute(int ch, bool mute) {
    if (ch < 0 || ch >= MAX_CHANNELS) return;
    api_lock();
    editor.channelMuted[ch] = mute;
    channel[ch].channelOff = mute;
    api_unlock();
}

bool ft2_api_get_channel_mute(int ch) {
    if (ch < 0 || ch >= MAX_CHANNELS) return false;
    api_lock();
    bool m = editor.channelMuted[ch];
    api_unlock();
    return m;
}

void ft2_api_toggle_channel_mute(int ch) {
    if (ch < 0 || ch >= MAX_CHANNELS) return;
    api_lock();
    editor.channelMuted[ch] = !editor.channelMuted[ch];
    channel[ch].channelOff = editor.channelMuted[ch];
    api_unlock();
}

void ft2_api_get_channel_mutes(bool *outMutes, int maxCh) {
    if (!outMutes || maxCh <= 0) return;
    api_lock();
    int limit = maxCh < MAX_CHANNELS ? maxCh : MAX_CHANNELS;
    for (int i = 0; i < limit; i++) {
        outMutes[i] = editor.channelMuted[i];
    }
    api_unlock();
}

int ft2_api_load_module(const uint8_t *data, size_t length) {
    if (!data || length < 60) return -1;

    api_lock();

    stopVoices();
    songPlaying = false;
    playMode = PLAYMODE_IDLE;

    freeAllPatterns();
    freeAllInstr();

    if (length >= sizeof(xmHdr_t) && memcmp(data, "Extended Module: ", 17) == 0) {
        xmHdr_t *h = (xmHdr_t *)data;

        if (h->headerSize < 4 || (size_t)(60 + h->headerSize) > length) {
            api_unlock();
            return -1;
        }

        uint16_t numOrders = h->numOrders;
        uint16_t numChannels = h->numChannels;
        uint16_t numPatterns = h->numPatterns;
        uint16_t numInstr = h->numInstr;
        uint16_t speed = h->speed;
        uint16_t bpm = h->BPM;

        if (numChannels < 1) numChannels = 1;
        if (numChannels > MAX_CHANNELS) numChannels = MAX_CHANNELS;
        if (numPatterns > MAX_PATTERNS) numPatterns = MAX_PATTERNS;
        if (numInstr > MAX_INST) numInstr = MAX_INST;

        memset(song.name, 0, sizeof(song.name));
        memcpy(song.name, h->name, 20);
        song.name[20] = '\0';
        memset(song.instrName, 0, sizeof(song.instrName));

        song.songLength = numOrders;
        song.songLoopStart = h->songLoopStart;
        song.numChannels = numChannels;
        ft2_midi_on_module_load(); // MIDI voice pool starts above the module's channels
        song.speed = speed ? speed : 6;
        song.BPM = bpm ? bpm : 125;
        song.initialSpeed = song.speed;

        memcpy(song.orders, h->orders, 256);

        size_t pos = 60 + (size_t)h->headerSize;
        for (int i = 0; i < numPatterns && pos < length; i++) {
            if (pos + 9 > length) break;
            uint32_t patHdrLen = *(uint32_t *)(data + pos);
            if (patHdrLen < 9 || pos + patHdrLen > length) break;

            uint16_t numRows = *(uint16_t *)(data + pos + 5);
            uint16_t dataSize = *(uint16_t *)(data + pos + 7);
            pos += patHdrLen;

            if (numRows < 1) numRows = 64;
            if (numRows > MAX_PATT_LEN) numRows = MAX_PATT_LEN;
            patternNumRows[i] = numRows;

            if (pattern[i] != NULL) { free(pattern[i]); pattern[i] = NULL; }
            pattern[i] = (note_t *)calloc(numRows * MAX_CHANNELS, sizeof(note_t));
            if (!pattern[i]) break;

            if (dataSize > 0 && pos + dataSize <= length) {
                size_t pEnd = pos + dataSize;
                for (int r = 0; r < numRows && pos < pEnd; r++) {
                    for (int c = 0; c < numChannels && pos < pEnd; c++) {
                        note_t *n = &pattern[i][r * MAX_CHANNELS + c];
                        uint8_t b = data[pos++];
                        if (b & 0x80) {
                            if (b & 1) n->note = (pos < pEnd) ? data[pos++] : 0;
                            if (b & 2) n->instr = (pos < pEnd) ? data[pos++] : 0;
                            if (b & 4) n->vol = (pos < pEnd) ? data[pos++] : 0;
                            if (b & 8) n->efx = (pos < pEnd) ? data[pos++] : 0;
                            if (b & 16) n->efxData = (pos < pEnd) ? data[pos++] : 0;
                        } else {
                            n->note = b;
                            if (pos < pEnd) n->instr = data[pos++];
                            if (pos < pEnd) n->vol = data[pos++];
                            if (pos < pEnd) n->efx = data[pos++];
                            if (pos < pEnd) n->efxData = data[pos++];
                        }
                    }
                }
                pos = pEnd;
            }
        }

        for (int i = 1; i <= numInstr && pos < length; i++) {
            if (pos + 33 > length) break;
            uint32_t insHdrSize = *(uint32_t *)(data + pos);
            if (insHdrSize < 33 || pos + insHdrSize > length) break;

            memcpy(song.instrName[i], data + pos + 7, 22);
            song.instrName[i][22] = '\0';

            uint16_t numSmp = *(uint16_t *)(data + pos + 27);
            allocateInstr(i);
            instr_t *ins = instr[i];
            if (!ins) {
                pos += insHdrSize;
                continue;
            }

            if (numSmp > 0) {
                if (insHdrSize >= 129) {
                    memcpy(ins->note2SampleLUT, data + pos + 33, 96);
                }
                pos += insHdrSize;

                uint16_t smpToRead = (numSmp > 16) ? 16 : numSmp;
                xmSmpHdr_t smpHdrs[16];
                memset(smpHdrs, 0, sizeof(smpHdrs));
                for (int s = 0; s < smpToRead && pos + 40 <= length; s++) {
                    memcpy(&smpHdrs[s], data + pos, sizeof(xmSmpHdr_t));
                    pos += 40;
                }
                if (numSmp > smpToRead && pos + (numSmp - smpToRead) * 40 <= length) {
                    pos += (numSmp - smpToRead) * 40;
                }

                for (int s = 0; s < smpToRead; s++) {
                    sample_t *smp = &ins->smp[s];
                    uint32_t len = smpHdrs[s].length;
                    smp->volume = smpHdrs[s].volume;
                    smp->finetune = smpHdrs[s].finetune;
                    smp->flags = smpHdrs[s].flags;
                    smp->panning = smpHdrs[s].panning;
                    smp->relativeNote = smpHdrs[s].relativeNote;
                    smp->length = (smp->flags & SAMPLE_16BIT) ? (len / 2) : len;
                    smp->loopStart = (smp->flags & SAMPLE_16BIT) ? (smpHdrs[s].loopStart / 2) : smpHdrs[s].loopStart;
                    smp->loopLength = (smp->flags & SAMPLE_16BIT) ? (smpHdrs[s].loopLength / 2) : smpHdrs[s].loopLength;
                    memcpy(smp->name, smpHdrs[s].name, 22);
                    smp->name[22] = '\0';

                    if (len > 0 && pos + len <= length) {
                        int8_t *sBuffer = (int8_t *)malloc(len + SAMPLE_PAD_LENGTH);
                        if (sBuffer) {
                            memset(sBuffer, 0, len + SAMPLE_PAD_LENGTH);
                            int8_t *dst = sBuffer + SMP_DAT_OFFSET;
                            if (smp->flags & SAMPLE_16BIT) {
                                int16_t *dst16 = (int16_t *)dst;
                                int16_t old16 = 0;
                                for (uint32_t k = 0; k < len / 2; k++) {
                                    int16_t delta = (int16_t)(data[pos + k * 2] | ((uint16_t)data[pos + k * 2 + 1] << 8));
                                    old16 += delta;
                                    dst16[k] = old16;
                                }
                            } else {
                                int8_t old8 = 0;
                                for (uint32_t k = 0; k < len; k++) {
                                    old8 += (int8_t)data[pos + k];
                                    dst[k] = old8;
                                }
                            }
                            smp->origDataPtr = sBuffer;
                            smp->dataPtr = dst;
                        }
                        pos += len;
                    }
                }
            } else {
                pos += insHdrSize;
            }
        }

        setMixerBPM(song.BPM);
        setSongPos(0, 0, RESET_SONG_TICK);
        api_unlock();
        return 0;
    }

    // MOD format loader fallback (4CHN / M.K. / FLT4 / 6CHN / 8CHN)
    if (length >= 1084) {
        const char *tag = (const char *)(data + 1080);
        int channels = 0;
        if (memcmp(tag, "M.K.", 4) == 0 || memcmp(tag, "FLT4", 4) == 0 || memcmp(tag, "4CHN", 4) == 0) channels = 4;
        else if (memcmp(tag, "6CHN", 4) == 0) channels = 6;
        else if (memcmp(tag, "8CHN", 4) == 0) channels = 8;

        if (channels > 0) {
            if (channels > MAX_CHANNELS) channels = MAX_CHANNELS;
            song.numChannels = channels;
            ft2_midi_on_module_load(); // MIDI voice pool starts above the module's channels
            song.speed = 6;
            song.BPM = 125;
            song.initialSpeed = 6;
            song.songLength = data[950];
            if (song.songLength > 128) song.songLength = 128;
            song.songLoopStart = data[951];
            memcpy(song.orders, data + 952, 128);

            int maxPat = 0;
            for (int o = 0; o < 128; o++) {
                if (song.orders[o] > maxPat) maxPat = song.orders[o];
            }
            int numPats = maxPat + 1;
            if (numPats > MAX_PATTERNS) numPats = MAX_PATTERNS;

            // Load 31 MOD samples headers
            for (int i = 1; i <= 31; i++) {
                allocateInstr(i);
                instr_t *ins = instr[i];
                if (!ins) continue;

                size_t smpOffset = 20 + (i - 1) * 30;
                uint16_t lenBytes = (data[smpOffset + 22] << 8) | data[smpOffset + 23];
                lenBytes *= 2; // MOD sample length is stored in words
                uint8_t fine = data[smpOffset + 24] & 0x0F;
                uint8_t vol = data[smpOffset + 25];
                uint16_t lStart = (data[smpOffset + 26] << 8) | data[smpOffset + 27];
                lStart *= 2;
                uint16_t lLen = (data[smpOffset + 28] << 8) | data[smpOffset + 29];
                lLen *= 2;

                sample_t *smp = &ins->smp[0];
                smp->volume = (vol > 64) ? 64 : vol;
                smp->finetune = (fine & 0x08) ? (fine - 16) : fine;
                smp->panning = 128;
                smp->length = lenBytes;
                if (lLen > 2) {
                    smp->flags |= LOOP_FORWARD;
                    smp->loopStart = lStart;
                    smp->loopLength = lLen;
                }
            }

            size_t pos = 1084;
            for (int p = 0; p < numPats && pos + 64 * channels * 4 <= length; p++) {
                patternNumRows[p] = 64;
                pattern[p] = (note_t *)calloc(64 * MAX_CHANNELS, sizeof(note_t));
                if (!pattern[p]) break;

                for (int r = 0; r < 64; r++) {
                    for (int c = 0; c < channels; c++) {
                        note_t *n = &pattern[p][r * MAX_CHANNELS + c];
                        uint8_t b0 = data[pos++];
                        uint8_t b1 = data[pos++];
                        uint8_t b2 = data[pos++];
                        uint8_t b3 = data[pos++];

                        uint8_t sampleNum = (b0 & 0xF0) | (b2 >> 4);
                        uint16_t period = ((b0 & 0x0F) << 8) | b1;
                        uint8_t efx = b2 & 0x0F;
                        uint8_t efxParam = b3;

                        n->instr = sampleNum;
                        n->efx = efx;
                        n->efxData = efxParam;

                        // Approximate MOD period to FT2 note index
                        if (period > 0) {
                            uint8_t bestNote = 1;
                            int minDiff = 999999;
                            for (int nIdx = 1; nIdx <= 96; nIdx++) {
                                int diff = abs(note2PeriodLUT[nIdx - 1] - period);
                                if (diff < minDiff) {
                                    minDiff = diff;
                                    bestNote = nIdx;
                                }
                            }
                            n->note = bestNote;
                        }
                    }
                }
            }

            // Read sample audio data
            for (int i = 1; i <= 31; i++) {
                instr_t *ins = instr[i];
                if (!ins) continue;
                sample_t *smp = &ins->smp[0];
                if (smp->length > 0 && pos + smp->length <= length) {
                    int8_t *sBuffer = (int8_t *)malloc(smp->length + SAMPLE_PAD_LENGTH);
                    if (sBuffer) {
                        memset(sBuffer, 0, smp->length + SAMPLE_PAD_LENGTH);
                        int8_t *dst = sBuffer + SMP_DAT_OFFSET;
                        memcpy(dst, data + pos, smp->length);
                        smp->origDataPtr = sBuffer;
                        smp->dataPtr = dst;
                    }
                    pos += smp->length;
                }
            }

            setMixerBPM(song.BPM);
            setSongPos(0, 0, RESET_SONG_TICK);
            api_unlock();
            return 0;
        }
    }

    api_unlock();
    return -1;
}

int ft2_api_get_envelope(int instNum, int envType, ft2_envelope_t *outEnv) {
    if (!outEnv || instNum < 1 || instNum > MAX_INST) return -1;
    memset(outEnv, 0, sizeof(ft2_envelope_t));

    api_lock();
    instr_t *ins = instr[instNum];
    if (ins == NULL) {
        api_unlock();
        return 0;
    }

    if (envType == 0) { // Volume envelope
        outEnv->flags = ins->volEnvFlags;
        outEnv->numPoints = ins->volEnvLength;
        outEnv->sustainPoint = ins->volEnvSustain;
        outEnv->loopStart = ins->volEnvLoopStart;
        outEnv->loopEnd = ins->volEnvLoopEnd;
        memcpy(outEnv->points, ins->volEnvPoints, sizeof(outEnv->points));
    } else if (envType == 2) { // Resonance envelope
        outEnv->flags = ins->resEnvFlags;
        outEnv->numPoints = ins->resEnvLength;
        outEnv->sustainPoint = ins->resEnvSustain;
        outEnv->loopStart = ins->resEnvLoopStart;
        outEnv->loopEnd = ins->resEnvLoopEnd;
        memcpy(outEnv->points, ins->resEnvPoints, sizeof(outEnv->points));
    } else { // Panning envelope
        outEnv->flags = ins->panEnvFlags;
        outEnv->numPoints = ins->panEnvLength;
        outEnv->sustainPoint = ins->panEnvSustain;
        outEnv->loopStart = ins->panEnvLoopStart;
        outEnv->loopEnd = ins->panEnvLoopEnd;
        memcpy(outEnv->points, ins->panEnvPoints, sizeof(outEnv->points));
    }

    api_unlock();
    return 0;
}

int ft2_api_set_envelope(int instNum, int envType, const ft2_envelope_t *inEnv) {
    if (!inEnv || instNum < 1 || instNum > MAX_INST) return -1;

    api_lock();
    if (instr[instNum] == NULL) {
        instr[instNum] = (instr_t *)calloc(1, sizeof(instr_t));
        if (instr[instNum] == NULL) {
            api_unlock();
            return -1;
        }
    }

    instr_t *ins = instr[instNum];
    if (envType == 0) { // Volume envelope
        ins->volEnvFlags = inEnv->flags;
        ins->volEnvLength = inEnv->numPoints > 12 ? 12 : inEnv->numPoints;
        ins->volEnvSustain = inEnv->sustainPoint;
        ins->volEnvLoopStart = inEnv->loopStart;
        ins->volEnvLoopEnd = inEnv->loopEnd;
        memcpy(ins->volEnvPoints, inEnv->points, sizeof(ins->volEnvPoints));
    } else if (envType == 2) { // Resonance envelope
        ins->resEnvFlags = inEnv->flags;
        ins->resEnvLength = inEnv->numPoints > 12 ? 12 : inEnv->numPoints;
        ins->resEnvSustain = inEnv->sustainPoint;
        ins->resEnvLoopStart = inEnv->loopStart;
        ins->resEnvLoopEnd = inEnv->loopEnd;
        memcpy(ins->resEnvPoints, inEnv->points, sizeof(ins->resEnvPoints));
    } else { // Panning envelope
        ins->panEnvFlags = inEnv->flags;
        ins->panEnvLength = inEnv->numPoints > 12 ? 12 : inEnv->numPoints;
        ins->panEnvSustain = inEnv->sustainPoint;
        ins->panEnvLoopStart = inEnv->loopStart;
        ins->panEnvLoopEnd = inEnv->loopEnd;
        memcpy(ins->panEnvPoints, inEnv->points, sizeof(ins->panEnvPoints));
    }

    api_unlock();
    return 0;
}

int ft2_api_get_instrument_params(int instNum, ft2_instrument_params_t *outParams) {
    if (!outParams || instNum < 1 || instNum > MAX_INST) return -1;
    memset(outParams, 0, sizeof(ft2_instrument_params_t));

    api_lock();
    instr_t *ins = instr[instNum];
    if (ins == NULL) {
        outParams->volume = 64;
        outParams->panning = 128;
        api_unlock();
        return 0;
    }

    sample_t *smp = &ins->smp[0];
    outParams->volume = smp->volume;
    outParams->panning = smp->panning;
    outParams->finetune = smp->finetune;
    outParams->relativeNote = smp->relativeNote;
    outParams->fadeout = ins->fadeout;

    api_unlock();
    return 0;
}

int ft2_api_set_instrument_params(int instNum, const ft2_instrument_params_t *inParams) {
    if (!inParams || instNum < 1 || instNum > MAX_INST) return -1;

    api_lock();
    if (instr[instNum] == NULL) {
        instr[instNum] = (instr_t *)calloc(1, sizeof(instr_t));
        if (instr[instNum] == NULL) {
            api_unlock();
            return -1;
        }
    }

    instr_t *ins = instr[instNum];
    sample_t *smp = &ins->smp[0];
    smp->volume = (uint8_t)(inParams->volume < 0 ? 0 : (inParams->volume > 64 ? 64 : inParams->volume));
    smp->panning = (uint8_t)(inParams->panning < 0 ? 0 : (inParams->panning > 255 ? 255 : inParams->panning));
    smp->finetune = (int8_t)inParams->finetune;
    smp->relativeNote = (int8_t)inParams->relativeNote;
    ins->fadeout = (uint16_t)inParams->fadeout;

    api_unlock();
    return 0;
}

int ft2_api_get_sample_map(int instNum, uint8_t *outMap, int maxNotes) {
    if (!outMap || instNum < 1 || instNum > MAX_INST || maxNotes <= 0) return -1;
    memset(outMap, 0, (size_t)maxNotes);

    api_lock();
    instr_t *ins = instr[instNum];
    if (ins != NULL) {
        int count = maxNotes < 96 ? maxNotes : 96;
        memcpy(outMap, ins->note2SampleLUT, (size_t)count);
    }
    api_unlock();
    return 0;
}

int ft2_api_set_sample_map(int instNum, const uint8_t *inMap, int maxNotes) {
    if (!inMap || instNum < 1 || instNum > MAX_INST || maxNotes <= 0) return -1;

    api_lock();
    if (instr[instNum] == NULL) {
        allocateInstr((int16_t)instNum);
    }

    instr_t *ins = instr[instNum];
    if (ins != NULL) {
        int count = maxNotes < 96 ? maxNotes : 96;
        memcpy(ins->note2SampleLUT, inMap, (size_t)count);
    }
    api_unlock();
    return 0;
}

int ft2_api_set_note_sample(int instNum, int note, uint8_t smpNum) {
    if (instNum < 1 || instNum > MAX_INST || note < 1 || note > 96) return -1;

    api_lock();
    if (instr[instNum] == NULL) {
        allocateInstr((int16_t)instNum);
    }

    instr_t *ins = instr[instNum];
    if (ins != NULL) {
        ins->note2SampleLUT[note - 1] = smpNum & 0xF;
    }
    api_unlock();
    return 0;
}

void ft2_api_get_scopes(ft2_scope_channel_t *outScopes, int maxChannels) {
    if (!outScopes || maxChannels <= 0) return;
    memset(outScopes, 0, sizeof(ft2_scope_channel_t) * maxChannels);

    api_lock();
    int limit = maxChannels < MAX_CHANNELS ? maxChannels : MAX_CHANNELS;

    for (int c = 0; c < limit; c++) {
        voice_t *v = &voice[c];
        if (v && v->active && v->fVolume > 0.001f) {
            outScopes[c].active = 1;
            outScopes[c].volume = (uint8_t)(v->fVolume * 64.0f);

            int32_t pos = v->position;
            int32_t smpLen = v->sampleEnd;
            if (smpLen > 0 && (v->base8 || v->base16)) {
                for (int i = 0; i < 32; i++) {
                    int32_t p = pos + i * 4;
                    if (p >= smpLen) {
                        if (v->loopLength > 0) p = v->loopStart + ((p - v->loopStart) % v->loopLength);
                        else p = smpLen - 1;
                    }
                    if (p < 0) p = 0;

                    if (v->base16) {
                        int16_t val16 = v->base16[p];
                        outScopes[c].waveform[i] = (int8_t)(val16 >> 8);
                    } else if (v->base8) {
                        outScopes[c].waveform[i] = v->base8[p];
                    }
                }
            }
        }
    }

    api_unlock();
}

/* ==================== VXM project save/load support ==================== */

void ft2_api_get_song_params(ft2_song_params_t *outParams) {
    if (!outParams) return;
    memset(outParams, 0, sizeof(ft2_song_params_t));
    api_lock();
    memcpy(outParams->name, song.name, 20);
    outParams->name[20] = '\0';
    outParams->bpm = song.BPM;
    outParams->speed = song.speed;
    outParams->initialSpeed = song.initialSpeed;
    outParams->numChannels = song.numChannels;
    outParams->globalVolume = song.globalVolume;
    outParams->songLength = song.songLength;
    outParams->repeatStart = song.songLoopStart;
    api_unlock();
}

void ft2_api_set_song_params(const ft2_song_params_t *inParams) {
    if (!inParams) return;
    api_lock();

    memcpy(song.name, inParams->name, 20);
    song.name[20] = '\0';

    int32_t bpm = inParams->bpm;
    if (bpm < 32) bpm = 32;
    if (bpm > 255) bpm = 255;
    song.BPM = (uint16_t)bpm;

    int32_t speed = inParams->speed;
    if (speed < 1) speed = 1;
    if (speed > 31) speed = 31;
    song.speed = (uint16_t)speed;

    int32_t ispeed = inParams->initialSpeed;
    if (ispeed < 1) ispeed = 1;
    if (ispeed > 31) ispeed = 31;
    song.initialSpeed = (uint16_t)ispeed;

    int32_t nc = inParams->numChannels;
    if (nc < 1) nc = 1;
    if (nc > MAX_CHANNELS) nc = MAX_CHANNELS;
    song.numChannels = (int16_t)nc;

    int32_t gv = inParams->globalVolume;
    if (gv < 0) gv = 0;
    if (gv > 64) gv = 64;
    song.globalVolume = (uint16_t)gv;

    int32_t sl = inParams->songLength;
    if (sl < 1) sl = 1;
    if (sl > MAX_ORDERS) sl = MAX_ORDERS;
    song.songLength = (uint16_t)sl;

    int32_t rs = inParams->repeatStart;
    if (rs < 0) rs = 0;
    if (rs > MAX_ORDERS - 1) rs = MAX_ORDERS - 1;
    song.songLoopStart = (uint16_t)rs;

    song.songPos = 0;
    song.pattNum = 0;
    song.row = 0;
    song.tick = 0;
    song.currNumRows = 0;

    setMixerBPM(song.BPM);
    ft2_midi_on_module_load(); // MIDI voice pool starts above the module's channels
    api_unlock();
}

void ft2_api_reset_song(void) {
    api_lock();
    stopVoices();
    songPlaying = false;
    playMode = PLAYMODE_IDLE;
    freeAllPatterns();
    freeAllInstr();
    memset(patternNumRows, 0, sizeof(patternNumRows));
    memset(song.name, 0, sizeof(song.name));
    memset(song.instrName, 0, sizeof(song.instrName));
    memset(song.orders, 0, sizeof(song.orders));
    song.songPos = 0;
    song.pattNum = 0;
    song.row = 0;
    song.tick = 0;
    song.currNumRows = 0;
    song.songLength = 1;
    song.songLoopStart = 0;
    song.numChannels = 8;
    song.speed = 6;
    song.initialSpeed = 6;
    song.BPM = 125;
    song.globalVolume = 64;
    song.pBreakFlag = false;
    song.posJumpFlag = false;
    song.isModified = false;
    setMixerBPM(song.BPM);
    api_unlock();
}

int ft2_api_instr_exists(int instNum) {
    if (instNum < 1 || instNum > MAX_INST) return 0;
    api_lock();
    int exists = (instr[instNum] != NULL) ? 1 : 0;
    api_unlock();
    return exists;
}

int ft2_api_ensure_instrument(int instNum) {
    if (instNum < 1 || instNum > MAX_INST) return 0;
    api_lock();
    if (instr[instNum] == NULL) {
        allocateInstr((int16_t)instNum);
    }
    int ok = (instr[instNum] != NULL) ? 1 : 0;
    api_unlock();
    return ok;
}

void ft2_api_set_instrument_name(int instNum, const char *name) {
    if (instNum < 1 || instNum > MAX_INST || !name) return;
    api_lock();
    size_t n = strlen(name);
    if (n > 22) n = 22;
    memcpy(song.instrName[instNum], name, n);
    song.instrName[instNum][n] = '\0';
    api_unlock();
}

void ft2_api_set_orders(const uint8_t *orders, int count) {
    if (!orders) return;
    if (count < 1) count = 1;
    if (count > MAX_ORDERS) count = MAX_ORDERS;
    api_lock();
    memcpy(song.orders, orders, (size_t)count);
    memset(song.orders + count, 0, sizeof(song.orders) - (size_t)count);
    song.songLength = (uint16_t)count;
    if (song.songPos >= count) song.songPos = count - 1;
    if (song.songLoopStart >= (uint16_t)count) song.songLoopStart = (uint16_t)(count - 1);
    api_unlock();
}

int ft2_api_get_pattern_rows(int patt, uint8_t *outCells, int maxCells) {
    if (patt < 0 || patt >= MAX_PATTERNS || !outCells || maxCells <= 0) return -1;
    api_lock();
    int numRows = patternNumRows[patt];
    int byteCount = 0;
    if (numRows > 0) {
        byteCount = numRows * MAX_CHANNELS * (int)sizeof(note_t);
        if (byteCount > maxCells) byteCount = maxCells;
        if (pattern[patt] != NULL) {
            memcpy(outCells, pattern[patt], (size_t)byteCount);
        } else {
            memset(outCells, 0, (size_t)byteCount);
        }
    }
    api_unlock();
    return byteCount;
}

int ft2_api_set_pattern_rows(int patt, int numRows, const uint8_t *cells, int cellBytes) {
    if (patt < 0 || patt >= MAX_PATTERNS || numRows < 1 || numRows > MAX_PATT_LEN) return -1;
    api_lock();
    int needBytes = numRows * MAX_CHANNELS * (int)sizeof(note_t);
    if (pattern[patt] == NULL || patternNumRows[patt] != numRows) {
        note_t *newPatt = (note_t *)calloc((size_t)numRows * MAX_CHANNELS, sizeof(note_t));
        if (newPatt == NULL) {
            api_unlock();
            return -1;
        }
        free(pattern[patt]);
        pattern[patt] = newPatt;
    }
    patternNumRows[patt] = (int16_t)numRows;
    if (cells != NULL && cellBytes > 0) {
        int copyBytes = (cellBytes < needBytes) ? cellBytes : needBytes;
        memcpy(pattern[patt], cells, (size_t)copyBytes);
        if (copyBytes < needBytes) {
            memset((uint8_t *)pattern[patt] + copyBytes, 0, (size_t)(needBytes - copyBytes));
        }
    } else {
        memset(pattern[patt], 0, (size_t)needBytes);
    }
    api_unlock();
    return 0;
}

int ft2_api_get_sample_raw(int instNum, int smpNum, uint8_t *outBuf, int maxBytes) {
    if (instNum < 1 || instNum > MAX_INST || smpNum < 0 || smpNum >= MAX_SMP_PER_INST || !outBuf || maxBytes <= 0) return -1;
    api_lock();
    int n = 0;
    instr_t *ins = instr[instNum];
    if (ins != NULL) {
        sample_t *s = &ins->smp[smpNum];
        if (s->dataPtr != NULL && s->length > 0) {
            int byteLen = (int)s->length * ((s->flags & SAMPLE_16BIT) ? 2 : 1);
            n = (byteLen < maxBytes) ? byteLen : maxBytes;
            memcpy(outBuf, s->dataPtr, (size_t)n);
        }
    }
    api_unlock();
    return n;
}

int ft2_api_set_sample_data(int instNum, int smpNum, const ft2_sample_info_t *hdr, const uint8_t *data, int byteLen) {
    if (instNum < 1 || instNum > MAX_INST || smpNum < 0 || smpNum >= MAX_SMP_PER_INST || !hdr) return -1;
    api_lock();
    if (instr[instNum] == NULL) {
        allocateInstr((int16_t)instNum);
    }
    instr_t *ins = instr[instNum];
    if (ins == NULL) {
        api_unlock();
        return -1;
    }

    sample_t *s = &ins->smp[smpNum];
    freeSmpData(s);
    memset(s, 0, sizeof(sample_t));
    s->panning = 128;
    s->volume = 64;

    int32_t length = hdr->length;
    if (length < 0) length = 0;
    if (length > MAX_SAMPLE_LEN) length = MAX_SAMPLE_LEN;
    s->length = length;

    int volume = hdr->volume;
    if (volume < 0) volume = 0;
    if (volume > 64) volume = 64;
    s->volume = (uint8_t)volume;
    s->finetune = hdr->fineTune;
    s->relativeNote = hdr->relativeNote;
    s->flags = hdr->flags;
    s->flags = (uint8_t)((s->flags & ~(uint8_t)0x03) | (hdr->loopType & (uint8_t)0x03)); // loop type lives in the low flags bits
    s->panning = hdr->panning;

    int32_t loopStart = hdr->loopStart;
    if (loopStart < 0) loopStart = 0;
    if (loopStart > length) loopStart = length;
    int32_t loopLength = hdr->loopLength;
    if (loopLength < 0) loopLength = 0;
    if (loopStart + loopLength > length) loopLength = length - loopStart;
    s->loopStart = loopStart;
    s->loopLength = loopLength;

    if (length > 0 && data != NULL && byteLen > 0) {
        int bytesPerSample = (s->flags & SAMPLE_16BIT) ? 2 : 1;
        int needBytes = (int)length * bytesPerSample;
        int8_t *buf = (int8_t *)malloc((size_t)needBytes + SAMPLE_PAD_LENGTH);
        if (buf != NULL) {
            memset(buf, 0, (size_t)needBytes + SAMPLE_PAD_LENGTH);
            int copyBytes = (byteLen < needBytes) ? byteLen : needBytes;
            memcpy(buf + SMP_DAT_OFFSET, data, (size_t)copyBytes);
            s->origDataPtr = buf;
            s->dataPtr = buf + SMP_DAT_OFFSET;
        } else {
            s->length = 0; // out of memory: leave the sample empty
        }
    }
    api_unlock();
    return 0;
}

void ft2_api_set_sample_name(int instNum, int smpNum, const char *name) {
    if (instNum < 1 || instNum > MAX_INST || smpNum < 0 || smpNum >= MAX_SMP_PER_INST || !name) return;
    api_lock();
    if (name[0] == '\0' && instr[instNum] == NULL) {
        api_unlock();
        return; // don't allocate an instrument just for an empty name
    }
    if (instr[instNum] == NULL) {
        allocateInstr((int16_t)instNum);
    }
    instr_t *ins = instr[instNum];
    if (ins != NULL) {
        size_t n = strlen(name);
        if (n > 22) n = 22;
        memcpy(ins->smp[smpNum].name, name, n);
        ins->smp[smpNum].name[n] = '\0';
    }
    api_unlock();
}
