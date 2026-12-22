import React, { useEffect, useState, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { ModuleInfo } from '../App';
import { Activity, Square, TrendingDown, TrendingUp, X, ChevronLeft, ChevronRight } from 'lucide-react';

interface Props {
  selectedInstr: number;
  moduleInfo: ModuleInfo | null;
  selectedSample?: number;
  setSelectedSample?: (s: number) => void;
}

export interface Ft2Envelope {
  flags: number;
  num_points: number;
  sustain_point: number;
  loop_start: number;
  loop_end: number;
  points: number[][]; // [x, y][]
}

export interface Ft2InstrumentParams {
  volume: number;
  panning: number;
  finetune: number;
  relative_note: number;
  fadeout: number;
}

const DEFAULT_VOL_ENV: Ft2Envelope = {
  flags: 1,
  num_points: 4,
  sustain_point: 1,
  loop_start: 0,
  loop_end: 3,
  points: [
    [0, 64],
    [20, 48],
    [60, 20],
    [120, 0],
    [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]
  ]
};

const DEFAULT_PAN_ENV: Ft2Envelope = {
  flags: 0,
  num_points: 2,
  sustain_point: 0,
  loop_start: 0,
  loop_end: 1,
  points: [
    [0, 32],
    [100, 32],
    [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]
  ]
};

const DEFAULT_RES_ENV: Ft2Envelope = {
  flags: 0,
  num_points: 2,
  sustain_point: 0,
  loop_start: 0,
  loop_end: 1,
  points: [
    [0, 32],
    [100, 32],
    [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]
  ]
};

type EnvType = 0 | 1 | 2; // 0 = volume, 1 = panning, 2 = resonance

const ENV_TABS: { label: string; type: EnvType; color: string }[] = [
  { label: 'Volume', type: 0, color: '#F7768E' },
  { label: 'Panning', type: 1, color: '#7DCFFF' },
  { label: 'Resonance', type: 2, color: '#B388FF' },
];

type PresetKind = 'square' | 'zigzag-down' | 'zigzag-up';

// Envelope shape presets: [tick, value] points over the 0..325 tick span, values 0..64.
const ENVELOPE_PRESETS: Record<PresetKind, number[][]> = {
  // Square wave: two full on/off cycles
  square: [[0, 64], [81, 64], [81, 0], [162, 0], [162, 64], [243, 64], [243, 0], [325, 0]],
  // Descending staircase 64 -> 0 (4 steps)
  'zigzag-down': [[0, 64], [65, 64], [65, 48], [130, 48], [130, 32], [195, 32], [195, 16], [260, 16], [260, 0], [325, 0]],
  // Ascending staircase 0 -> 64 (4 steps)
  'zigzag-up': [[0, 0], [65, 0], [65, 16], [130, 16], [130, 32], [195, 32], [195, 48], [260, 48], [260, 64], [325, 64]],
};

export function InstrumentEditor({ selectedInstr, moduleInfo, selectedSample, setSelectedSample }: Props) {
  const instName = moduleInfo?.instrument_names[selectedInstr - 1] || '';

  const [volEnv, setVolEnv] = useState<Ft2Envelope>(DEFAULT_VOL_ENV);
  const [panEnv, setPanEnv] = useState<Ft2Envelope>(DEFAULT_PAN_ENV);
  const [resEnv, setResEnv] = useState<Ft2Envelope>(DEFAULT_RES_ENV);
  const [envTab, setEnvTab] = useState<EnvType>(0);
  const [sampleMap, setSampleMap] = useState<number[]>(Array(96).fill(0));
  const [params, setParams] = useState<Ft2InstrumentParams>({
    volume: 64,
    panning: 128,
    finetune: 0,
    relative_note: 0,
    fadeout: 0
  });

  const loadData = useCallback(async () => {
    try {
      const vEnv = await invoke<Ft2Envelope>('get_envelope', { instNum: selectedInstr, envType: 0 });
      if (vEnv && vEnv.num_points > 0) setVolEnv(vEnv);
      else setVolEnv(DEFAULT_VOL_ENV);

      const pEnv = await invoke<Ft2Envelope>('get_envelope', { instNum: selectedInstr, envType: 1 });
      if (pEnv && pEnv.num_points > 0) setPanEnv(pEnv);
      else setPanEnv(DEFAULT_PAN_ENV);

      const rEnv = await invoke<Ft2Envelope>('get_envelope', { instNum: selectedInstr, envType: 2 });
      if (rEnv && rEnv.num_points > 0) setResEnv(rEnv);
      else setResEnv(DEFAULT_RES_ENV);

      const p = await invoke<Ft2InstrumentParams>('get_instrument_params', { instNum: selectedInstr });
      if (p) setParams(p);

      const map = await invoke<number[]>('get_sample_map', { instNum: selectedInstr });
      if (map && map.length === 96) setSampleMap(map);
      else setSampleMap(Array(96).fill(0));
    } catch {
      // fallback
    }
  }, [selectedInstr]);

  useEffect(() => {
    loadData();
  }, [loadData, selectedInstr]);

  const updateVolEnv = (next: Ft2Envelope) => {
    setVolEnv(next);
    invoke('set_envelope', { instNum: selectedInstr, envType: 0, env: next });
  };

  const updatePanEnv = (next: Ft2Envelope) => {
    setPanEnv(next);
    invoke('set_envelope', { instNum: selectedInstr, envType: 1, env: next });
  };

  const updateResEnv = (next: Ft2Envelope) => {
    setResEnv(next);
    invoke('set_envelope', { instNum: selectedInstr, envType: 2, env: next });
  };

  const applyEnv = (envType: EnvType, next: Ft2Envelope) => {
    if (envType === 0) updateVolEnv(next);
    else if (envType === 1) updatePanEnv(next);
    else updateResEnv(next);
  };

  // Apply one of the envelope shape presets to the given envelope. Turns the
  // envelope ON so the preset is immediately audible, and clamps sustain/loop
  // point indices into the new point count.
  const applyPreset = (envType: EnvType, kind: PresetKind) => {
    const pts = ENVELOPE_PRESETS[kind];
    const env = envType === 0 ? volEnv : envType === 1 ? panEnv : resEnv;
    const points = env.points.map(p => [...p]);
    for (let i = 0; i < 12; i++) points[i] = i < pts.length ? [...pts[i]] : [0, 0];
    const np = pts.length;
    const sustainPoint = Math.max(0, Math.min(env.sustain_point, np - 1));
    const loopStart = Math.max(0, Math.min(env.loop_start, np - 1));
    const loopEnd = Math.max(loopStart, Math.min(env.loop_end, np - 1));
    const next: Ft2Envelope = {
      ...env,
      flags: env.flags | 1,
      num_points: np,
      points,
      sustain_point: sustainPoint,
      loop_start: loopStart,
      loop_end: loopEnd,
    };
    applyEnv(envType, next);
  };

  const updateParams = (next: Ft2InstrumentParams) => {
    setParams(next);
    invoke('set_instrument_params', { instNum: selectedInstr, params: next });
  };

  const triggerTestNote = (note: number) => {
    invoke('trigger_note', { ch: 0, note, instNum: selectedInstr, vol: 64 });
  };

  const stopTestNote = () => {
    invoke('note_off', { ch: 0 });
  };

  const handleKeyClick = (note: number, e?: React.MouseEvent) => {
    if (note < 1 || note > 96) return;
    const isRightClick = e && e.button === 2;
    const curSmp = sampleMap[note - 1] ?? 0;
    const nextSmp = isRightClick ? (curSmp + 15) % 16 : (curSmp + 1) % 16;

    const nextMap = [...sampleMap];
    nextMap[note - 1] = nextSmp;
    setSampleMap(nextMap);

    invoke('set_note_sample', { instNum: selectedInstr, note, smpNum: nextSmp });

    if (setSelectedSample) {
      setSelectedSample(nextSmp);
    }

    triggerTestNote(note);
  };

  const handleEnvelopeClick = (envType: EnvType, e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    const maxTicks = 325;
    const tick = Math.round((clickX / rect.width) * maxTicks);
    const val = Math.round(64 - (clickY / rect.height) * 64);

    const env = envType === 0 ? volEnv : envType === 1 ? panEnv : resEnv;
    if (env.num_points >= 12) return;

    const newPoints = env.points.map(pt => [...pt]);
    newPoints[env.num_points] = [Math.max(0, Math.min(325, tick)), Math.max(0, Math.min(64, val))];

    // Sort points by x tick
    const validPts = newPoints.slice(0, env.num_points + 1).sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < 12; i++) {
      if (i < validPts.length) newPoints[i] = validPts[i];
      else newPoints[i] = [0, 0];
    }

    const next: Ft2Envelope = {
      ...env,
      num_points: env.num_points + 1,
      points: newPoints
    };

    applyEnv(envType, next);
  };

  const renderEnvelopeGraph = (envType: EnvType, env: Ft2Envelope, color: string) => {
    const num = Math.max(1, Math.min(12, env.num_points));
    const activePts = env.points.slice(0, num);
    const maxTicks = 325;

    const svgPts = activePts.map(pt => {
      const x = (pt[0] / maxTicks) * 100; // %
      const y = (1 - pt[1] / 64) * 100; // %
      return `${x},${y}`;
    }).join(' ');

    return (
      <svg
        className="w-full h-full absolute inset-0 cursor-crosshair"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        onClick={(e) => handleEnvelopeClick(envType, e)}
      >
        <polyline points={svgPts} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
        {activePts.map((pt, i) => {
          const cx = (pt[0] / maxTicks) * 100;
          const cy = (1 - pt[1] / 64) * 100;
          const isSustain = (env.flags & 2) && env.sustain_point === i;
          const isLoop = (env.flags & 4) && (i >= env.loop_start && i <= env.loop_end);
          return (
            <circle
              key={i}
              cx={cx}
              cy={cy}
              r="2.5"
              fill={isSustain ? '#FFD166' : isLoop ? '#06D6A0' : 'white'}
              stroke="#000"
              strokeWidth="0.5"
              vectorEffect="non-scaling-stroke"
            />
          );
        })}
      </svg>
    );
  };

  const renderEnvelopeSection = (title: string, envType: EnvType, color: string) => {
    const env = envType === 0 ? volEnv : envType === 1 ? panEnv : resEnv;
    const isEnabled = (env.flags & 1) !== 0;
    const isSustain = (env.flags & 2) !== 0;
    const isLoop = (env.flags & 4) !== 0;

    const toggleFlag = (bit: number) => {
      const nextFlags = env.flags ^ bit;
      const next = { ...env, flags: nextFlags };
      applyEnv(envType, next);
    };

    const addPoint = () => {
      if (env.num_points >= 12) return;
      const lastPt = env.points[env.num_points - 1] || [0, 64];
      const newPoints = env.points.map(p => [...p]);
      newPoints[env.num_points] = [Math.min(325, lastPt[0] + 20), lastPt[1]];
      const next = { ...env, num_points: env.num_points + 1, points: newPoints };
      applyEnv(envType, next);
    };

    const delPoint = () => {
      if (env.num_points <= 2) return;
      const next = { ...env, num_points: env.num_points - 1 };
      applyEnv(envType, next);
    };

    const changeSustain = (delta: number) => {
      const p = Math.max(0, Math.min(env.num_points - 1, env.sustain_point + delta));
      const next = { ...env, sustain_point: p };
      applyEnv(envType, next);
    };

    const changeLoopStart = (delta: number) => {
      const p = Math.max(0, Math.min(env.loop_end, env.loop_start + delta));
      const next = { ...env, loop_start: p };
      applyEnv(envType, next);
    };

    const changeLoopEnd = (delta: number) => {
      const p = Math.max(env.loop_start, Math.min(env.num_points - 1, env.loop_end + delta));
      const next = { ...env, loop_end: p };
      applyEnv(envType, next);
    };

    return (
      <div className="flex-1 modern-panel flex p-2 gap-2">
        <div className="flex-[3] flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              className="accent-accent cursor-pointer"
              checked={isEnabled}
              onChange={() => toggleFlag(1)}
            />
            <span className="font-bold text-textDim">{title} envelope:</span>
            <span className="ml-auto text-textDim text-[10px]">Points: {env.num_points}/12</span>
          </div>

          <div className="flex-1 bg-black border border-border relative rounded overflow-hidden">
            <div className="absolute top-1/2 left-0 w-full h-px bg-border/40"></div>
            {renderEnvelopeGraph(envType, env, color)}
          </div>
        </div>

        <div className="flex-[1] flex flex-col gap-1 min-w-[125px]">
          <div className="flex gap-1">
            <button className="modern-btn flex-1 !px-1 !py-0.5 text-[10px]" onClick={addPoint}>Add</button>
            <button className="modern-btn flex-1 !px-1 !py-0.5 text-[10px]" onClick={delPoint}>Del</button>
          </div>

          <div className="flex gap-1" title="Envelope shape presets (applies to the selected envelope tab)">
            <button
              className="modern-btn flex-1 !px-1 !py-0.5 flex items-center justify-center"
              title="Square envelope preset"
              onClick={() => applyPreset(envType, 'square')}
            ><Square size={11}/></button>
            <button
              className="modern-btn flex-1 !px-1 !py-0.5 flex items-center justify-center"
              title="Zigzag down envelope preset"
              onClick={() => applyPreset(envType, 'zigzag-down')}
            ><TrendingDown size={11}/></button>
            <button
              className="modern-btn flex-1 !px-1 !py-0.5 flex items-center justify-center"
              title="Zigzag up envelope preset"
              onClick={() => applyPreset(envType, 'zigzag-up')}
            ><TrendingUp size={11}/></button>
          </div>

          <div className="flex-1 border border-border rounded p-1 flex flex-col justify-around bg-bg text-[10px]">
            <label className="flex items-center gap-1 cursor-pointer">
              <input type="checkbox" className="accent-accent" checked={isSustain} onChange={() => toggleFlag(2)}/> Sustain:
            </label>
            <div className="flex justify-between items-center px-1">
              <span>Point</span>
              <span className="text-white font-mono font-bold">{env.sustain_point.toString().padStart(2, '0')}</span>
              <div className="flex flex-col gap-0.5">
                <button className="hover:text-white" onClick={() => changeSustain(1)}><ChevronLeft size={10} className="rotate-90"/></button>
                <button className="hover:text-white" onClick={() => changeSustain(-1)}><ChevronRight size={10} className="rotate-90"/></button>
              </div>
            </div>

            <label className="flex items-center gap-1 cursor-pointer">
              <input type="checkbox" className="accent-accent" checked={isLoop} onChange={() => toggleFlag(4)}/> Env.loop:
            </label>
            <div className="flex justify-between items-center px-1">
              <span>Start</span>
              <span className="text-white font-mono font-bold">{env.loop_start.toString().padStart(2, '0')}</span>
              <div className="flex flex-col gap-0.5">
                <button className="hover:text-white" onClick={() => changeLoopStart(1)}><ChevronLeft size={10} className="rotate-90"/></button>
                <button className="hover:text-white" onClick={() => changeLoopStart(-1)}><ChevronRight size={10} className="rotate-90"/></button>
              </div>
            </div>

            <div className="flex justify-between items-center px-1">
              <span>End</span>
              <span className="text-white font-mono font-bold">{env.loop_end.toString().padStart(2, '0')}</span>
              <div className="flex flex-col gap-0.5">
                <button className="hover:text-white" onClick={() => changeLoopEnd(1)}><ChevronLeft size={10} className="rotate-90"/></button>
                <button className="hover:text-white" onClick={() => changeLoopEnd(-1)}><ChevronRight size={10} className="rotate-90"/></button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderSlider = (label: string, val: number, min: number, max: number, color: string, onChange: (v: number) => void) => {
    const pct = Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100));
    return (
      <div className="flex items-center gap-1 text-[11px]">
        <span className="w-16 text-textDim">{label}</span>
        <span className={`w-10 font-mono font-bold ${color}`}>{val.toString()}</span>
        <button className="modern-btn !p-0.5 w-4 h-4 flex items-center justify-center" onClick={() => onChange(Math.max(min, val - 1))}><ChevronLeft size={12}/></button>
        <div
          className="flex-1 h-3 bg-bg border border-border rounded overflow-hidden cursor-pointer relative"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const clickPct = (e.clientX - rect.left) / rect.width;
            const newV = Math.round(min + clickPct * (max - min));
            onChange(Math.max(min, Math.min(max, newV)));
          }}
        >
          <div className="h-full bg-accent/60" style={{ width: `${pct}%` }}></div>
        </div>
        <button className="modern-btn !p-0.5 w-4 h-4 flex items-center justify-center" onClick={() => onChange(Math.min(max, val + 1))}><ChevronRight size={12}/></button>
      </div>
    );
  };

  const numOctaves = 8;
  const whiteKeys = Array.from({ length: numOctaves * 7 });

  return (
    <div className="flex-1 flex flex-col bg-bg overflow-hidden p-2 gap-2 text-xs select-none">
      <div className="flex items-center gap-2 bg-panel p-2 border border-border rounded font-mono">
        <span className="text-textDim font-bold">Instrument {selectedInstr.toString(16).toUpperCase().padStart(2, '0')}:</span>
        <span className="text-accent font-bold">{instName || 'Empty instrument'}</span>
      </div>

      <div className="flex-1 flex gap-2 overflow-hidden min-h-0">
        <div className="flex-[5] flex flex-col gap-2 min-h-0">
          <div className="flex gap-1 shrink-0">
            {ENV_TABS.map((t) => (
              <button
                key={t.type}
                className={`modern-btn flex-1 !py-1 text-[11px] font-bold ${envTab === t.type ? '!bg-accent !text-white' : ''}`}
                onClick={() => setEnvTab(t.type)}
              >
                {t.label}
              </button>
            ))}
          </div>
          {renderEnvelopeSection(ENV_TABS[envTab].label, envTab, ENV_TABS[envTab].color)}
        </div>

        <div className="flex-[3] modern-panel flex flex-col p-3 gap-2 overflow-y-auto">
          <div className="flex flex-col gap-1.5 border-b border-border pb-2">
            {renderSlider("Volume", params.volume, 0, 64, "text-note", (v) => updateParams({ ...params, volume: v }))}
            {renderSlider("Panning", params.panning, 0, 255, "text-inst", (v) => updateParams({ ...params, panning: v }))}
            {renderSlider("F.tune", params.finetune, -128, 127, "text-text", (v) => updateParams({ ...params, finetune: v }))}
          </div>

          <div className="flex flex-col gap-1.5 border-b border-border pb-2">
            {renderSlider("Fadeout", params.fadeout, 0, 4095, "text-text", (v) => updateParams({ ...params, fadeout: v }))}
            {renderSlider("Rel.Note", params.relative_note, -96, 96, "text-text", (v) => updateParams({ ...params, relative_note: v }))}
          </div>

          <div className="flex items-center justify-between py-1">
            <div className="flex gap-2 text-textDim">
              <button className="hover:text-white" onClick={() => triggerTestNote(49)}><Activity size={16}/></button>
              <button className="hover:text-white" onClick={stopTestNote}><Square size={16}/></button>
              <button className="hover:text-white" onClick={() => updateParams({ ...params, volume: Math.max(0, params.volume - 4) })}><TrendingDown size={16}/></button>
              <button className="hover:text-white" onClick={() => updateParams({ ...params, volume: Math.min(64, params.volume + 4) })}><TrendingUp size={16}/></button>
            </div>
            <button className="modern-btn !px-4" onClick={stopTestNote}><X size={14}/> Stop Note</button>
          </div>

          <div className="grid grid-cols-2 gap-2 mt-auto">
            <button className="modern-btn" onClick={() => updateParams({ ...params, relative_note: Math.min(96, params.relative_note + 12) })}>Octave up</button>
            <button className="modern-btn" onClick={() => updateParams({ ...params, relative_note: Math.min(96, params.relative_note + 1) })}>Halftone up</button>
            <button className="modern-btn" onClick={() => updateParams({ ...params, relative_note: Math.max(-96, params.relative_note - 12) })}>Octave down</button>
            <button className="modern-btn" onClick={() => updateParams({ ...params, relative_note: Math.max(-96, params.relative_note - 1) })}>Halftone down</button>
          </div>
        </div>
      </div>

      {/* Piano Keyboard Preview */}
      <div className="h-20 modern-panel overflow-x-auto flex border-t border-border bg-black relative p-1 rounded-b-none shrink-0">
        <div className="flex h-full min-w-max relative">
          {whiteKeys.map((_, i) => {
            const octave = Math.floor(i / 7);
            const noteOffset = [0, 2, 4, 5, 7, 9, 11][i % 7];
            const baseNote = octave * 12 + noteOffset + 1; // 1-indexed
            const isBlackKeyAfter = [0, 1, 3, 4, 5].includes(i % 7);
            const blackNote = baseNote + 1;

            const baseSmp = sampleMap[baseNote - 1] ?? 0;
            const blackSmp = sampleMap[blackNote - 1] ?? 0;

            return (
              <div key={i} className="relative h-full flex" style={{ width: '28px' }}>
                <div
                  className="w-full h-full border border-border bg-white rounded-b flex flex-col justify-end items-center pb-1 text-black font-bold text-[9px] hover:bg-gray-200 active:bg-accent cursor-pointer transition-colors"
                  onMouseDown={(e) => handleKeyClick(baseNote, e)}
                  onMouseUp={stopTestNote}
                  onMouseLeave={stopTestNote}
                  onContextMenu={(e) => { e.preventDefault(); handleKeyClick(baseNote, e); }}
                >
                  {baseNote <= 96 ? baseSmp.toString() : ''}
                </div>

                {isBlackKeyAfter && (
                  <div
                    className="absolute top-0 right-[-10px] w-[20px] h-[60%] bg-panel border-x border-b border-black rounded-b z-10 flex flex-col justify-end items-center pb-1 text-white font-bold text-[8px] shadow-lg hover:bg-border active:bg-accent cursor-pointer transition-colors"
                    onMouseDown={(e) => handleKeyClick(blackNote, e)}
                    onMouseUp={stopTestNote}
                    onMouseLeave={stopTestNote}
                    onContextMenu={(e) => { e.preventDefault(); handleKeyClick(blackNote, e); }}
                  >
                    {blackNote <= 96 ? blackSmp.toString() : ''}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
