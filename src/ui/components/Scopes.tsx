import React, { useEffect, useRef, useState, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';

interface ScopeChannel {
  active: number;
  volume: number;
  waveform: number[];
}

const SCOPE_HEIGHT_PX = 36;

export function Scopes({ channelCount }: { channelCount: number }) {
  const canvasRefs = useRef<(HTMLCanvasElement | null)[]>([]);
  const [mutes, setMutes] = useState<boolean[]>(Array(32).fill(false));
  // Clamp incoming count to the supported 4..32 range (steps of 2 from Expd./Srnk.)
  const count = Math.max(4, Math.min(32, Math.round(channelCount / 2) * 2));

  const fetchMutes = useCallback(async () => {
    try {
      const channelMutes = await invoke<boolean[]>('get_channel_mutes');
      setMutes(channelMutes);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetchMutes();
  }, [fetchMutes]);

  const handleToggleMute = async (chIdx: number) => {
    try {
      const isMuted = await invoke<boolean>('toggle_channel_mute', { ch: chIdx });
      setMutes(prev => {
        const next = [...prev];
        next[chIdx] = isMuted;
        return next;
      });
    } catch (err) {
      console.error('Failed to toggle mute:', err);
    }
  };

  useEffect(() => {
    let running = true;
    let animId: number;

    const updateScopes = async () => {
      if (!running) return;
      try {
        const scopes = await invoke<ScopeChannel[]>('get_scopes');
        scopes.forEach((ch, idx) => {
          const canvas = canvasRefs.current[idx];
          if (!canvas) return;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;

          const w = canvas.width = canvas.clientWidth || 60;
          const h = canvas.height = canvas.clientHeight || SCOPE_HEIGHT_PX;

          const isMuted = mutes[idx];

          ctx.fillStyle = isMuted ? '#1A0C0C' : '#0F1115';
          ctx.fillRect(0, 0, w, h);

          // Draw center zero line
          ctx.strokeStyle = isMuted ? 'rgba(255, 100, 100, 0.15)' : 'rgba(255,255,255,0.08)';
          ctx.beginPath();
          ctx.moveTo(0, h / 2);
          ctx.lineTo(w, h / 2);
          ctx.stroke();

          if (!isMuted && ch.active && ch.waveform && ch.waveform.length > 0) {
            ctx.strokeStyle = '#4F8DFA';
            ctx.lineWidth = 1.2;
            ctx.beginPath();

            const step = w / ch.waveform.length;
            ch.waveform.forEach((v, i) => {
              const norm = v / 128.0;
              const y = h / 2 - norm * (h / 2 - 2);
              const x = i * step;
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            });
            ctx.stroke();
          }
        });
      } catch {
        // ignore errors
      }

      if (running) {
        animId = requestAnimationFrame(updateScopes);
      }
    };

    animId = requestAnimationFrame(updateScopes);
    return () => {
      running = false;
      cancelAnimationFrame(animId);
    };
  }, [mutes]);

  const channels = Array.from({ length: count }, (_, i) => i + 1);
  // Lay the scopes out in rows of up to 16 so the strip stays compact.
  const gridCols = Math.min(count, 16);
  const gridRows = Math.ceil(count / gridCols);

  return (
    <div className="w-full bg-panel border-y border-border p-1 overflow-hidden shrink-0 select-none">
      <div
        className="grid gap-[1px] bg-border w-full"
        style={{
          gridTemplateColumns: `repeat(${gridCols}, 1fr)`,
          gridTemplateRows: `repeat(${gridRows}, ${SCOPE_HEIGHT_PX}px)`
        }}
      >
        {channels.map((ch, idx) => {
          const isMuted = mutes[idx];
          return (
            <div
              key={ch}
              className={`relative flex flex-col overflow-hidden cursor-pointer transition-colors ${
                isMuted ? 'bg-red-950/40 hover:bg-red-900/50' : 'bg-bg hover:bg-panel'
              }`}
              onClick={() => handleToggleMute(idx)}
              title={`Click to ${isMuted ? 'unmute' : 'mute'} channel ${ch}`}
            >
              <div className="absolute top-0 left-0 px-1 bg-border/60 text-textDim text-[9px] font-mono leading-none py-0.5 z-10 pointer-events-none flex items-center gap-1">
                <span className={isMuted ? 'line-through text-red-400 font-bold' : ''}>
                  {ch.toString().padStart(2, '0')}
                </span>
                {isMuted && <span className="text-red-400 font-bold text-[8px] uppercase">MUTE</span>}
              </div>
              <canvas
                ref={(el) => { canvasRefs.current[idx] = el; }}
                className="w-full h-full block pointer-events-none"
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
