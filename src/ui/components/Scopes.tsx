import React from 'react';

// Original FT2 scopes are exactly 36px high. We'll use a precise grid.
const SCOPE_HEIGHT_PX = 36;
const MAX_CHANNELS = 32;

export function Scopes() {
  const channels = Array.from({ length: 32 }, (_, i) => i + 1);

  return (
    <div className="w-full bg-panel border-y border-border p-1 overflow-hidden">
      {/* 2 rows, exactly 16 columns */}
      <div
        className="grid gap-[1px] bg-border w-full"
        style={{
          gridTemplateColumns: 'repeat(16, 1fr)',
          gridTemplateRows: `repeat(2, ${SCOPE_HEIGHT_PX}px)`
        }}
      >
        {channels.map(ch => (
          <div key={ch} className="bg-bg relative flex flex-col overflow-hidden group">
            {/* Channel Number (Top Left, classic FT2 style) */}
            <div className="absolute top-0 left-0 px-1 bg-border/50 text-textDim text-[9px] font-mono leading-none py-0.5">
              {ch.toString().padStart(2, '0')}
            </div>

            {/* Fake Waveform Container (Centered) */}
            <div className="flex-1 flex items-center justify-center relative">
              <div className="w-full h-px bg-accent/20 absolute"></div>
              {/* Dummy active wave state for visual flavor */}
              {ch % 3 === 0 && (
                 <div className="w-3/4 h-[8px] bg-accent/30 rounded blur-[1px] absolute"></div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
