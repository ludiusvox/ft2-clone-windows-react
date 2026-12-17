#pragma once
#include <stdint.h>
#include <stdbool.h>

typedef struct pattCoord_t {
	int32_t upperRowsY;
	int32_t lowerRowsY;
	int32_t upperRowsTextY;
	int32_t midRowTextY;
	int32_t lowerRowsTextY;
	int32_t numUpperRows;
	int32_t numLowerRows;
} pattCoord_t;

typedef struct pattCoord2_t {
	int32_t upperRowsY;
	int32_t lowerRowsY;
	int32_t upperRowsH;
	int32_t lowerRowsH;
} pattCoord2_t;

typedef struct pattCoordsMouse_t {
	int32_t upperRowsY;
	int32_t midRowY;
	int32_t lowerRowsY;
	int32_t numUpperRows;
} pattCoordsMouse_t;

typedef struct markCoord_t {
	int32_t upperRowsY;
	int32_t midRowY;
	int32_t lowerRowsY;
} markCoord_t;
