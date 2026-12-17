#include "ft2_structs.h"
#include "ft2_config.h"
#include "ft2_replayer.h"

editor_t editor;
ui_t ui;
cursor_t cursor;
config_t config;
hpcFreq_t hpcFreq = {10000000ULL, 1.0 / 10000000.0};
lastChInstr_t lastChInstr[MAX_CHANNELS];
