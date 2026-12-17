#pragma once
#include <stdint.h>
#include <stdbool.h>

#define SCOPE_FRAC_SCALE (1ULL << 32)
#define SCOPE_HZ 60.0

static inline void drawScopes(void) {}
static inline void resetScopes(void) {}
static inline void stopAllScopes(void) {}

struct chSyncData_t;
static inline void handleScopesFromChQueue(struct chSyncData_t *entry, uint8_t *status) {
    (void)entry; (void)status;
}
