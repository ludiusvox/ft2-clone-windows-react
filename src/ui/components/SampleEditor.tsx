import React, { useEffect, useRef, useState, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { ModuleInfo } from '../App';
import { ArrowUp, ArrowDown, ChevronLeft, ChevronRight, Play, Square } from 'lucide-react';
import { formatNote } from './PatternGrid';

interface Props {
  selectedInstr: number;
  selectedSample: number;
  moduleInfo?: ModuleInfo | null;
}

interface SampleInfo {
  length: number;
  loop_type: number; // 0 = none, 1 = forward, 2 = pingpong
  loop_start: number;
  loop_length: number;
  volume: number;
  fine_tune: number;
  relative_note: number;
  is_16bit: number;
}

export function SampleEditor({ selectedInstr, selectedSample, moduleInfo }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [sampleData, setSampleData] = useState<number[]>([]);
  const [sampleInfo, setSampleInfo] = useState<SampleInfo>({
    length: 0, loop_type: 0, loop_start: 0, loop_length: 0,
    volume: 64, fine_tune: 0, relative_note: 0, is_16bit: 0
  });
  const [playNote, setPlayNote] = useState<number>(49); // C-4
  const [playheadPos, setPlayheadPos] = useState<number>(-1);

  // Selection & dragging state
  const [isSelecting, setIsSelecting] = useState(false);
  const [selectStartSample, setSelectStartSample] = useState<number | null>(null);
  const [selectEndSample, setSelectEndSample] = useState<number | null>(null);

  const fetchSampleDataAndInfo = useCallback(async () => {
    try {
      const raw = await invoke<number[]>('get_sample_waveform', {
        instNum: selectedInstr,
        smpNum: selectedSample,
        maxSamples: 4096,
      });
      setSampleData(raw);

      const info = await invoke<SampleInfo>('get_sample_info', {
        instNum: selectedInstr,
        smpNum: selectedSample,
      });
      setSampleInfo(info);
    } catch (err) {
      setSampleData([]);
      setSampleInfo({ length: 0, loop_type: 0, loop_start: 0, loop_length: 0, volume: 64, fine_tune: 0, relative_note: 0, is_16bit: 0 });
    }
  }, [selectedInstr, selectedSample]);

  useEffect(() => {
    fetchSampleDataAndInfo();
  }, [fetchSampleDataAndInfo, selectedInstr, selectedSample, moduleInfo]);

  // Polling playhead playback position
  useEffect(() => {
    let active = true;
    let animId: number;

    const pollPosition = async () => {
      if (!active) return;
      try {
        const pos = await invoke<number>('get_sample_playback_position', { ch: 0 });
        if (active) setPlayheadPos(pos);
      } catch {
        if (active) setPlayheadPos(-1);
      }
      if (active) {
        animId = requestAnimationFrame(pollPosition);
      }
    };

    animId = requestAnimationFrame(pollPosition);
    return () => {
      active = false;
      cancelAnimationFrame(animId);
    };
  }, []);

  // Draw waveform, loop markers, selection range, and playhead bar
  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w === 0 || h === 0) return;

    canvas.width = w;
    canvas.height = h;

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    // Draw zero line
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    const totalSamples = sampleInfo.length > 0 ? sampleInfo.length : sampleData.length;

    if (sampleData.length === 0 || totalSamples === 0) {
      ctx.fillStyle = '#666';
      ctx.font = '12px monospace';
      ctx.fillText('No sample data loaded', 20, h / 2 + 4);
      return;
    }

    // Draw loop region overlay if loop is enabled
    if (sampleInfo.loop_type > 0 && sampleInfo.loop_length > 0 && totalSamples > 0) {
      const loopStartPx = (sampleInfo.loop_start / totalSamples) * w;
      const loopEndPx = ((sampleInfo.loop_start + sampleInfo.loop_length) / totalSamples) * w;
      const loopWidthPx = Math.max(2, loopEndPx - loopStartPx);

      ctx.fillStyle = sampleInfo.loop_type === 1 ? 'rgba(0, 255, 128, 0.12)' : 'rgba(255, 180, 0, 0.12)';
      ctx.fillRect(loopStartPx, 0, loopWidthPx, h);

      // Loop start line (green)
      ctx.strokeStyle = '#00FF66';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(loopStartPx, 0);
      ctx.lineTo(loopStartPx, h);
      ctx.stroke();

      ctx.fillStyle = '#00FF66';
      ctx.font = '10px monospace';
      ctx.fillText('S', loopStartPx + 3, 14);

      // Loop end line (red/amber)
      ctx.strokeStyle = sampleInfo.loop_type === 1 ? '#FF4444' : '#FFAA00';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(loopEndPx, 0);
      ctx.lineTo(loopEndPx, h);
      ctx.stroke();

      ctx.fillStyle = sampleInfo.loop_type === 1 ? '#FF4444' : '#FFAA00';
      ctx.font = '10px monospace';
      ctx.fillText('E', loopEndPx - 10, 14);
    }

    // Draw active user selection range if selecting
    if (selectStartSample !== null && selectEndSample !== null && totalSamples > 0) {
      const startSmp = Math.min(selectStartSample, selectEndSample);
      const endSmp = Math.max(selectStartSample, selectEndSample);
      const selStartPx = (startSmp / totalSamples) * w;
      const selEndPx = (endSmp / totalSamples) * w;

      ctx.fillStyle = 'rgba(79, 141, 250, 0.25)';
      ctx.fillRect(selStartPx, 0, selEndPx - selStartPx, h);

      ctx.strokeStyle = '#4F8DFA';
      ctx.lineWidth = 1;
      ctx.strokeRect(selStartPx, 0, selEndPx - selStartPx, h);
    }

    // Draw Waveform Line
    ctx.strokeStyle = '#4F8DFA';
    ctx.lineWidth = 1.5;
    ctx.beginPath();

    const step = w / sampleData.length;
    sampleData.forEach((v, idx) => {
      const norm = v / 128.0; // range -1..1
      const y = h / 2 - (norm * (h / 2 - 12));
      const x = idx * step;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Draw Vertical Playhead Bar if playing sample
    if (playheadPos >= 0 && totalSamples > 0) {
      const playheadPx = (playheadPos / totalSamples) * w;

      // Glow backdrop line
      ctx.strokeStyle = 'rgba(0, 255, 204, 0.4)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(playheadPx, 0);
      ctx.lineTo(playheadPx, h);
      ctx.stroke();

      // Sharp center playhead line
      ctx.strokeStyle = '#00FFCC';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(playheadPx, 0);
      ctx.lineTo(playheadPx, h);
      ctx.stroke();

      // Top and bottom marker arrows
      ctx.fillStyle = '#00FFCC';
      ctx.beginPath();
      ctx.moveTo(playheadPx - 5, 0);
      ctx.lineTo(playheadPx + 5, 0);
      ctx.lineTo(playheadPx, 7);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(playheadPx - 5, h);
      ctx.lineTo(playheadPx + 5, h);
      ctx.lineTo(playheadPx, h - 7);
      ctx.closePath();
      ctx.fill();
    }
  }, [sampleData, sampleInfo, playheadPos, selectStartSample, selectEndSample]);

  useEffect(() => {
    drawCanvas();

    const canvas = canvasRef.current;
    if (!canvas) return;

    const observer = new ResizeObserver(() => {
      drawCanvas();
    });

    observer.observe(canvas);
    return () => {
      observer.disconnect();
    };
  }, [drawCanvas]);

  // Waveform click / drag mouse handlers
  const getSampleIndexFromMouse = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return 0;
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    const totalSamples = sampleInfo.length > 0 ? sampleInfo.length : sampleData.length;
    if (totalSamples <= 0 || rect.width <= 0) return 0;
    return Math.floor((x / rect.width) * totalSamples);
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const smpIdx = getSampleIndexFromMouse(e);
    setIsSelecting(true);
    setSelectStartSample(smpIdx);
    setSelectEndSample(smpIdx);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isSelecting) return;
    const smpIdx = getSampleIndexFromMouse(e);
    setSelectEndSample(smpIdx);
  };

  const handleMouseUp = async () => {
    if (!isSelecting) return;
    setIsSelecting(false);

    if (selectStartSample !== null && selectEndSample !== null) {
      const totalSamples = sampleInfo.length > 0 ? sampleInfo.length : sampleData.length;
      let start = Math.min(selectStartSample, selectEndSample);
      let end = Math.max(selectStartSample, selectEndSample);

      if (end - start < 10) {
        // Single click: set loop start to click point, keep loop length if loop active
        start = Math.max(0, Math.min(start, totalSamples - 1));
        const len = sampleInfo.loop_length > 0 ? sampleInfo.loop_length : Math.max(0, totalSamples - start);
        end = Math.min(totalSamples, start + len);
      }

      const loopLen = Math.max(0, end - start);
      const currentLoopType = sampleInfo.loop_type === 0 ? 1 : sampleInfo.loop_type; // Default to Forward if no loop

      try {
        await invoke('set_sample_loop', {
          inst_num: selectedInstr,
          smp_num: 0,
          loop_type: currentLoopType,
          loop_start: start,
          loop_length: loopLen,
        });
        await fetchSampleDataAndInfo();
      } catch (err) {
        console.error('Failed to set sample loop range:', err);
      }
    }
  };

  const handleLoopTypeChange = async (newType: number) => {
    const totalSamples = sampleInfo.length > 0 ? sampleInfo.length : sampleData.length;
    const loopStart = sampleInfo.loop_start;
    const loopLength = sampleInfo.loop_length > 0 ? sampleInfo.loop_length : totalSamples;

    try {
      await invoke('set_sample_loop', {
        instNum: selectedInstr,
        smpNum: selectedSample,
        loopType: newType,
        loopStart: loopStart,
        loopLength: loopLength,
      });
      await fetchSampleDataAndInfo();
    } catch (err) {
      console.error('Failed to update loop type:', err);
    }
  };

  const handlePlaySample = () => {
    invoke('trigger_note', { ch: 0, note: playNote, instNum: selectedInstr, vol: 64 });
  };

  const handleStopSample = () => {
    invoke('note_off', { ch: 0 });
  };

  const handleOctaveUp = () => {
    setPlayNote(n => Math.min(96, n + 12));
  };

  const handleOctaveDown = () => {
    setPlayNote(n => Math.max(1, n - 12));
  };

  return (
    <div className="flex-1 flex flex-col bg-bg overflow-hidden p-2 gap-2 text-xs select-none">
      {/* Waveform Area (Top) */}
      <div className="flex-1 modern-panel flex items-center bg-black border-border relative overflow-hidden group cursor-crosshair">
        <canvas
          ref={canvasRef}
          className="w-full h-full block"
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
        />
      </div>

      {/* Editor Controls (Bottom) */}
      <div className="h-40 modern-panel bg-panel flex flex-col overflow-hidden shrink-0">
        <div className="h-5 bg-black flex items-center border-b border-border">
          <button className="h-full w-8 bg-panel border-r border-border flex items-center justify-center hover:bg-border transition-colors"><ChevronLeft size={14} className="text-textDim"/></button>
          <div className="flex-1 h-full bg-bg relative px-px">
            <div className="absolute top-px h-[calc(100%-2px)] left-[10%] w-[30%] bg-accent/40 border border-accent/60 rounded-sm"></div>
          </div>
          <button className="h-full w-8 bg-panel border-l border-border flex items-center justify-center hover:bg-border transition-colors"><ChevronRight size={14} className="text-textDim"/></button>
        </div>

        <div className="flex-1 flex p-2 gap-3 items-stretch min-h-0">
          <div className="flex flex-col justify-around w-24">
            <div className="flex justify-between items-center text-[10px] uppercase font-bold text-textDim tracking-wider">
              <span>Play Smp:</span>
              <div className="flex gap-1">
                <button className="hover:text-white" onClick={handleOctaveUp} title="Octave Up"><ArrowUp size={12}/></button>
                <button className="hover:text-white" onClick={handleOctaveDown} title="Octave Down"><ArrowDown size={12}/></button>
              </div>
            </div>

            <button
              className="bg-black border border-border text-center rounded py-1 text-note font-mono text-sm font-bold hover:border-accent flex items-center justify-center gap-1 cursor-pointer transition-colors active:scale-95"
              onClick={handlePlaySample}
              title="Click to audition sample note"
            >
              <Play size={12} fill="currentColor" /> {formatNote(playNote)}
            </button>

            <div className="flex justify-between items-center">
              <button className="modern-btn w-full !px-1 flex items-center justify-center gap-1" onClick={handleStopSample}>
                <Square size={10} /> Stop
              </button>
            </div>
          </div>

          <div className="flex flex-col justify-around w-20">
            <button className="modern-btn modern-btn-active !py-1">Wave</button>
            <button className="modern-btn !py-1">Range</button>
            <button className="modern-btn !py-1">Display</button>
          </div>

          <div className="flex flex-col justify-around w-20">
            <button className="modern-btn !py-1 text-textDim/50">Show r.</button>
            <button className="modern-btn !py-1">Range all</button>
            <button className="modern-btn modern-btn-active !py-1">Sample</button>
          </div>

          <div className="flex flex-col justify-around w-20">
            <button className="modern-btn !py-1">Zoom out</button>
            <button className="modern-btn !py-1">Show all</button>
            <button className="modern-btn !py-1">Save rng.</button>
          </div>

          <div className="flex flex-col justify-around w-16">
            <button className="modern-btn !py-1">Cut</button>
            <button className="modern-btn !py-1">Copy</button>
            <button className="modern-btn !py-1">Paste</button>
          </div>

          <div className="flex flex-col justify-around w-16">
            <button className="modern-btn !py-1">Crop</button>
            <button className="modern-btn !py-1">Volume</button>
            <button className="modern-btn !py-1">Effects</button>
          </div>

          {/* Loop Mode Controls */}
          <div className="flex flex-col justify-around w-32 pl-2 border-l border-border/50">
            <span className="text-[10px] font-bold uppercase text-textDim tracking-wider">Loop Mode:</span>
            <label className="flex items-center gap-2 cursor-pointer text-textDim hover:text-white transition-colors">
              <input
                type="radio"
                name="loop"
                className="accent-accent"
                checked={sampleInfo.loop_type === 0}
                onChange={() => handleLoopTypeChange(0)}
              /> No loop
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-textDim hover:text-white transition-colors">
              <input
                type="radio"
                name="loop"
                className="accent-accent"
                checked={sampleInfo.loop_type === 1}
                onChange={() => handleLoopTypeChange(1)}
              /> Forward
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-textDim hover:text-white transition-colors">
              <input
                type="radio"
                name="loop"
                className="accent-accent"
                checked={sampleInfo.loop_type === 2}
                onChange={() => handleLoopTypeChange(2)}
              /> Pingpong
            </label>
          </div>

          <div className="flex flex-col justify-around w-24">
            <button className="modern-btn !py-1 mb-2">Exit</button>
            <label className="flex items-center gap-2 cursor-pointer text-textDim hover:text-white transition-colors">
              <input type="radio" name="res" className="accent-accent" checked={sampleInfo.is_16bit === 0} readOnly /> 8-bit
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-textDim hover:text-white transition-colors">
              <input type="radio" name="res" className="accent-accent" checked={sampleInfo.is_16bit === 1} readOnly /> 16-bit
            </label>
          </div>

          <div className="flex flex-col justify-around flex-1 font-mono pl-4 border-l border-border/50 text-[11px]">
            <div className="flex justify-between items-center"><span className="text-textDim text-[10px]">Length</span><span className="text-text tracking-wider">{sampleInfo.length || sampleData.length}</span></div>
            <div className="flex justify-between items-center"><span className="text-textDim text-[10px]">Loop Start</span><span className="text-note tracking-wider">{sampleInfo.loop_start}</span></div>
            <div className="flex justify-between items-center"><span className="text-textDim text-[10px]">Loop End</span><span className="text-accent tracking-wider">{sampleInfo.loop_start + sampleInfo.loop_length}</span></div>
            <div className="flex justify-between items-center"><span className="text-textDim text-[10px]">Instr</span><span className="text-text tracking-wider">{selectedInstr.toString(16).toUpperCase().padStart(2, '0')}</span></div>
          </div>
        </div>
      </div>
    </div>
  );
}
