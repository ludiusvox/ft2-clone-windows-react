import React, { useState, useEffect, useCallback, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { ViewMode, SyncState, ModuleInfo } from '../App';
import { Play, Square, HardDrive, Settings, Info, SlidersHorizontal, Activity, ArrowUp, ArrowDown, Maximize, CircleHelp, Circle, AudioWaveform } from 'lucide-react';
import { toggleFullscreen } from '../utils/fullscreen';
import logoUrl from '../../../ai_studio_code.svg';

interface Props {
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;
  syncState: SyncState;
  moduleInfo: ModuleInfo | null;
  selectedInstr: number;
  setSelectedInstr: (n: number) => void;
  selectedSample: number;
  setSelectedSample: (n: number) => void;
  onPatternChange?: (patt: number) => void;
  onScopeCountChange?: (count: number) => void;
  midiRecording?: boolean;
  onToggleMidiRecord?: () => void;
}

function formatTime(totalSeconds?: number): string {
  if (totalSeconds === undefined || isNaN(totalSeconds) || totalSeconds < 0) return "00:00.0";
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  const tenths = Math.floor((totalSeconds % 1) * 10);
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${tenths}`;
}

const TimeDisplay = ({ isPlaying, syncTimeSeconds }: { isPlaying: boolean, syncTimeSeconds: number }) => {
  const [time, setTime] = useState(syncTimeSeconds);

  useEffect(() => {
    let frameId: number;
    const startPerf = performance.now();
    const startSync = syncTimeSeconds;

    const update = () => {
      setTime(startSync + (performance.now() - startPerf) / 1000);
      frameId = requestAnimationFrame(update);
    };

    if (isPlaying) {
      frameId = requestAnimationFrame(update);
    } else {
      setTime(syncTimeSeconds);
    }

    return () => cancelAnimationFrame(frameId);
  }, [isPlaying, syncTimeSeconds]);

  return <strong className="text-accent font-bold font-mono">{formatTime(time)}</strong>;
};

export function TopDashboard({ viewMode, setViewMode, syncState, moduleInfo, selectedInstr, setSelectedInstr, selectedSample, setSelectedSample, onPatternChange, onScopeCountChange, midiRecording = false, onToggleMidiRecord }: Props) {
  const [patternRows, setPatternRows] = useState<number>(64);
  const [scopeCount, setScopeCount] = useState<number>(32);
  const [editAddStep, setEditAddStep] = useState<number>(1);
  const [orderScrollOffset, setOrderScrollOffset] = useState<number>(0);
  const [activeListTab, setActiveListTab] = useState<'instr' | 'smp'>('instr');
  const [sampleNames, setSampleNames] = useState<string[]>(Array(16).fill(''));

  // Load sample names whenever the selected instrument changes
  const fetchSampleNames = useCallback(async () => {
    const names: string[] = [];
    for (let i = 0; i < 16; i++) {
      try {
        const name = await invoke<string>('get_sample_name', { instNum: selectedInstr, smpNum: i });
        names.push(name || '');
      } catch (err) {
        names.push('');
      }
    }
    setSampleNames(names);
  }, [selectedInstr]);

  useEffect(() => {
    if (activeListTab === 'smp') {
      fetchSampleNames();
    }
  }, [selectedInstr, activeListTab, moduleInfo, fetchSampleNames]);

  // Local values for instant UI feedback & queued rapid clicks
  const [localBpm, setLocalBpm] = useState<number>(syncState.bpm);
  const [localSpeed, setLocalSpeed] = useState<number>(syncState.speed);
  const [localSongLen, setLocalSongLen] = useState<number>(syncState.num_orders);
  const [localRepStart, setLocalRepStart] = useState<number>(syncState.repeat_start);
  const [localPattNum, setLocalPattNum] = useState<number>(syncState.current_pattern);
  const [localGlobalVol, setLocalGlobalVol] = useState<number>(syncState.global_volume);
  const [localOrders, setLocalOrders] = useState<number[]>([]);
  const [localSongPos, setLocalSongPos] = useState<number>(syncState.song_pos);
  const songPosRef = useRef<number>(syncState.song_pos);

  useEffect(() => {
    songPosRef.current = syncState.song_pos;
    setLocalSongPos(syncState.song_pos);
  }, [syncState.song_pos]);

  useEffect(() => {
    if (moduleInfo) {
      if (moduleInfo.orders && moduleInfo.orders.length > 0) {
        setLocalOrders(moduleInfo.orders);
        const firstPatt = moduleInfo.orders[0] !== undefined ? moduleInfo.orders[0] : 0;
        setLocalPattNum(firstPatt);
        pattNumRef.current = firstPatt;
      }
      setLocalSongLen(moduleInfo.song_length);
      songLenRef.current = moduleInfo.song_length;
      setLocalSongPos(0);
      songPosRef.current = 0;
    }
  }, [moduleInfo]);

  useEffect(() => {
    if (syncState.orders && syncState.orders.length > 0) {
      setLocalOrders(syncState.orders);
    }
  }, [syncState.orders]);

  const bpmRef = useRef(syncState.bpm);
  const speedRef = useRef(syncState.speed);
  const songLenRef = useRef(syncState.num_orders);
  const repStartRef = useRef(syncState.repeat_start);
  const pattNumRef = useRef(syncState.current_pattern);
  const patternRowsRef = useRef(patternRows);
  const globalVolRef = useRef(syncState.global_volume);

  useEffect(() => {
    bpmRef.current = syncState.bpm;
    setLocalBpm(syncState.bpm);
  }, [syncState.bpm]);

  useEffect(() => {
    speedRef.current = syncState.speed;
    setLocalSpeed(syncState.speed);
  }, [syncState.speed]);

  useEffect(() => {
    songLenRef.current = syncState.num_orders;
    setLocalSongLen(syncState.num_orders);
  }, [syncState.num_orders]);

  useEffect(() => {
    repStartRef.current = syncState.repeat_start;
    setLocalRepStart(syncState.repeat_start);
  }, [syncState.repeat_start]);

  useEffect(() => {
    if (syncState.is_playing) {
      pattNumRef.current = syncState.current_pattern;
      setLocalPattNum(syncState.current_pattern);
      if (onPatternChange) onPatternChange(syncState.current_pattern);
    }
  }, [syncState.current_pattern, syncState.is_playing, onPatternChange]);

  const orderListRef = useRef<HTMLDivElement>(null);

  // Keep order scroll position updated during song playback without shifting main window layout
  useEffect(() => {
    if (orderListRef.current) {
      const rowEl = document.getElementById(`order-row-${syncState.song_pos}`);
      if (rowEl) {
        const container = orderListRef.current;
        const top = rowEl.offsetTop - container.clientHeight / 2 + rowEl.clientHeight / 2;
        container.scrollTop = Math.max(0, top);
      }
    }
  }, [syncState.song_pos]);

  useEffect(() => {
    globalVolRef.current = syncState.global_volume;
    setLocalGlobalVol(syncState.global_volume);
  }, [syncState.global_volume]);

  const fetchPatternRows = useCallback(async (patt: number) => {
    try {
      const rows = await invoke<number>('get_pattern_num_rows', { patt });
      setPatternRows(rows);
      patternRowsRef.current = rows;
    } catch (e) {
      // default
    }
  }, []);

  useEffect(() => {
    fetchPatternRows(syncState.current_pattern);
  }, [syncState.current_pattern, fetchPatternRows]);

  const playSong = () => invoke('start_playback');
  const playPtn = () => invoke('play_pattern');
  const stopSong = () => invoke('stop_playback');

  // Order List & Song Length controls
  const handleInsertOrder = async () => {
    try {
      const currentPos = songPosRef.current;
      console.log(`[UI LOG] handleInsertOrder: currentPos=${currentPos}`);
      await invoke('insert_order', { pos: currentPos });
      const newLen = localSongLen + 1;
      setLocalSongLen(newLen);
      songLenRef.current = newLen;
      const nextPos = Math.min(255, currentPos + 1);
      await selectOrderPos(nextPos, newLen);
    } catch (err) {
      console.error('[UI LOG] handleInsertOrder failed:', err);
    }
  };

  const handleDeleteOrder = async () => {
    try {
      const currentPos = songPosRef.current;
      console.log(`[UI LOG] handleDeleteOrder: currentPos=${currentPos}`);
      await invoke('delete_order', { pos: currentPos });
      const newLen = Math.max(1, localSongLen - 1);
      setLocalSongLen(newLen);
      songLenRef.current = newLen;
      const nextPos = Math.min(newLen - 1, currentPos);
      await selectOrderPos(nextPos, newLen);
    } catch (err) {
      console.error('[UI LOG] handleDeleteOrder failed:', err);
    }
  };

  const handleSongLenChange = async (delta: number) => {
    const newLen = Math.max(1, Math.min(256, songLenRef.current + delta));
    songLenRef.current = newLen;
    setLocalSongLen(newLen);
    await invoke('set_song_length', { len: newLen });
    if (syncState.song_pos >= newLen) {
      await selectOrderPos(newLen - 1, newLen);
    }
  };

  const handleRepStartChange = (delta: number) => {
    const newRep = Math.max(0, Math.min(255, repStartRef.current + delta));
    repStartRef.current = newRep;
    setLocalRepStart(newRep);
    invoke('set_repeat_start', { repstart: newRep });
  };

  // Replayer controls
  const handleBpmChange = (delta: number) => {
    const newBpm = Math.max(32, Math.min(255, bpmRef.current + delta));
    bpmRef.current = newBpm;
    setLocalBpm(newBpm);
    invoke('set_bpm', { bpm: newBpm });
  };

  const handleBpmSetDirect = (value: number) => {
    const newBpm = Math.max(32, Math.min(255, value));
    bpmRef.current = newBpm;
    setLocalBpm(newBpm);
    invoke('set_bpm', { bpm: newBpm });
  };

  const handlePromptBpm = () => {
    const val = prompt('Enter BPM (32-255):', localBpm.toString());
    if (val !== null) {
      const parsed = parseInt(val, 10);
      if (!isNaN(parsed)) handleBpmSetDirect(parsed);
    }
  };

  const handleSpeedChange = (delta: number) => {
    const newSpeed = Math.max(1, Math.min(31, speedRef.current + delta));
    speedRef.current = newSpeed;
    setLocalSpeed(newSpeed);
    invoke('set_speed', { speed: newSpeed });
  };

  const handleAddStepChange = (delta: number) => {
    setEditAddStep(prev => Math.max(0, Math.min(16, prev + delta)));
  };

  const selectOrderPos = async (newPos: number, overrideLen?: number, overrideOrders?: number[]) => {
    const len = overrideLen !== undefined ? overrideLen : (songLenRef.current || localSongLen || syncState.num_orders || 1);
    const targetPos = len > 0 ? ((newPos % len) + len) % len : 0;
    songPosRef.current = targetPos;
    setLocalSongPos(targetPos);

    const currentOrders = overrideOrders || (localOrders.length > 0 ? localOrders : (syncState.orders || []));
    const immediatePatt = currentOrders[targetPos] !== undefined ? currentOrders[targetPos] : 0;

    pattNumRef.current = immediatePatt;
    setLocalPattNum(immediatePatt);
    if (onPatternChange) onPatternChange(immediatePatt);

    console.log(`[UI LOG] selectOrderPos: newPos=${newPos}, targetPos=${targetPos}, immediatePatt=${immediatePatt}`);

    await invoke('set_playback_position', { song_pos: targetPos, row: 0 });

    try {
      const info = await invoke<ModuleInfo>('get_module_info');
      if (info && info.orders && info.orders[targetPos] !== undefined) {
        const confirmedPatt = info.orders[targetPos];
        setLocalOrders(info.orders);
        pattNumRef.current = confirmedPatt;
        setLocalPattNum(confirmedPatt);
        if (onPatternChange) onPatternChange(confirmedPatt);
      }
    } catch (err) {
      console.error('[UI LOG] selectOrderPos get_module_info error:', err);
    }
  };

  // Pattern controls
  const handlePatternNumChange = async (delta: number) => {
    const activePos = songPosRef.current;
    const ordersList = syncState.orders && syncState.orders.length > 0 ? syncState.orders : localOrders;
    const currentPatt = ordersList[activePos] !== undefined ? ordersList[activePos] : localPattNum;
    const newPatt = ((currentPatt + delta) % 256 + 256) % 256;
    console.log(`[UI LOG] handlePatternNumChange: delta=${delta}, activePos=${activePos}, currentPatt=${currentPatt}, newPatt=${newPatt}`);
    pattNumRef.current = newPatt;
    setLocalPattNum(newPatt);
    if (onPatternChange) onPatternChange(newPatt);

    setLocalOrders(prev => {
      const next = [...prev];
      if (activePos < 256) {
        next[activePos] = newPatt;
      }
      return next;
    });

    await invoke('set_order_pattern', { pos: activePos, patt: newPatt });
    await invoke('set_playback_position', { song_pos: activePos, row: syncState.pattern_row });
  };

  const handlePatternRowsChange = (delta: number) => {
    const newRows = Math.max(1, Math.min(256, patternRowsRef.current + delta));
    patternRowsRef.current = newRows;
    setPatternRows(newRows);
    invoke('set_pattern_num_rows', { patt: syncState.current_pattern, num_rows: newRows });
  };

  const handleExpandPattern = () => {
    // Expd. adds 2 oscilloscope channels (max 32)
    setScopeCount(prev => {
      const next = Math.min(32, prev + 2);
      invoke('set_visible_channels', { count: next });
      if (onScopeCountChange) onScopeCountChange(next);
      return next;
    });
  };

  const handleShrinkPattern = () => {
    // Srnk. removes 2 oscilloscope channels (min 4)
    setScopeCount(prev => {
      const next = Math.max(4, prev - 2);
      invoke('set_visible_channels', { count: next });
      if (onScopeCountChange) onScopeCountChange(next);
      return next;
    });
  };

  // Global Volume controls
  const handleGlobalVolChange = (delta: number) => {
    const newVol = Math.max(0, Math.min(64, globalVolRef.current + delta));
    globalVolRef.current = newVol;
    setLocalGlobalVol(newVol);
    invoke('set_global_volume', { vol: newVol });
  };

  const moduleName = moduleInfo?.name && moduleInfo.name.trim().length > 0 ? moduleInfo.name : 'Untitled Module';
  const instruments = moduleInfo?.instrument_names || [];
  const orders = syncState.orders && syncState.orders.length > 0 ? syncState.orders : localOrders;

  const orderIndices = Array.from(
    { length: Math.max(1, localSongLen) },
    (_, i) => i
  );

  return (
    <div className="flex h-[230px] w-full gap-2 p-2 bg-bg border-b border-border text-text select-none text-xs">
      {/* 1. Order List / Song Length / Repeat Start Box */}
      <div className="flex-[1.1] min-w-[200px] modern-panel p-2 flex flex-col gap-1 shrink-0">
        <div className="flex gap-1 h-28">
          {/* Order Pos & Pattern Navigator Box */}
          <div className="flex-1 flex flex-col bg-black border border-border overflow-hidden">
            <div className="flex justify-between px-1.5 py-0.5 bg-panel border-b border-border text-[9px] font-bold text-textDim uppercase tracking-wider select-none shrink-0">
              <span title="Order Position">POS</span>
              <span title="Pattern Number">PAT</span>
            </div>
            <div
              ref={orderListRef}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  selectOrderPos(syncState.song_pos - 1);
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  selectOrderPos(syncState.song_pos + 1);
                }
              }}
              className="flex-1 overflow-y-auto p-1 font-mono text-[11px] flex flex-col relative outline-none focus:ring-1 focus:ring-accent/50"
            >
              {orderIndices.map(idx => {
                const patt = orders[idx] !== undefined ? orders[idx] : 0;
                const isSelected = idx === localSongPos;
                return (
                  <div
                    key={idx}
                    id={`order-row-${idx}`}
                    className={`flex justify-between items-center px-1.5 py-0.5 rounded cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-accent text-white font-bold border-l-4 border-white shadow-md ring-1 ring-white/40'
                        : 'text-textDim hover:bg-border/30 hover:text-white'
                    }`}
                    onClick={() => selectOrderPos(idx)}
                  >
                    <div className="flex items-center gap-1 font-mono">
                      {isSelected && <span className="text-[9px] text-yellow-300 font-bold">►</span>}
                      <span className={isSelected ? 'text-white font-bold' : 'text-accent font-bold'}>
                        {idx.toString(16).toUpperCase().padStart(2, '0')}
                      </span>
                    </div>
                    <span className="font-mono text-white font-bold">
                      {patt.toString(16).toUpperCase().padStart(2, '0')}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Order List Scroll Arrow Buttons */}
          <div className="flex flex-col gap-1 w-7 justify-center">
            <button
              className="modern-btn !p-0.5 flex items-center justify-center h-6"
              onClick={() => selectOrderPos(songPosRef.current - 1)}
              title="Previous Position in Sequence"
            >
              <ArrowUp size={10} />
            </button>
            <div className="w-full h-8 bg-black border border-border flex flex-col items-center justify-center font-mono" title="Current Order Position">
              <span className="text-[7px] text-textDim leading-none uppercase">POS</span>
              <span className="text-[10px] text-accent font-bold leading-none mt-0.5">{localSongPos.toString(16).toUpperCase().padStart(2, '0')}</span>
            </div>
            <button
              className="modern-btn !p-0.5 flex items-center justify-center h-6"
              onClick={() => selectOrderPos(songPosRef.current + 1)}
              title="Next Position in Sequence"
            >
              <ArrowDown size={10} />
            </button>
          </div>

          {/* Order Actions (Ins / Del) */}
          <div className="flex flex-col gap-1 w-14">
            <button className="modern-btn font-bold text-[10px] py-1 h-8" onClick={handleInsertOrder} title="Insert Order">
              Ins.
            </button>

            <div className="flex gap-1 h-6">
              <button className="modern-btn flex-1 !p-0 flex items-center justify-center" onClick={(e) => { e.stopPropagation(); handlePatternNumChange(1); }} title="Increase Pattern Number">
                <ArrowUp size={10} />
              </button>
              <button className="modern-btn flex-1 !p-0 flex items-center justify-center" onClick={(e) => { e.stopPropagation(); handlePatternNumChange(-1); }} title="Decrease Pattern Number">
                <ArrowDown size={10} />
              </button>
            </div>

            <button className="modern-btn font-bold text-[10px] py-1 h-8" onClick={handleDeleteOrder} title="Delete Order">
              Del.
            </button>
          </div>
        </div>

        {/* Songlen & Repstart Controls */}
        <div className="flex flex-col gap-1 mt-1 border-t border-border pt-1 font-mono">
          <div
            className="flex items-center justify-between"
            onWheel={(e) => { e.preventDefault(); handleSongLenChange(e.deltaY < 0 ? 1 : -1); }}
          >
            <span className="text-textDim text-[11px]">Songlen. <strong className="text-text">{localSongLen.toString().padStart(2, '0')}</strong></span>
            <div className="flex gap-0.5">
              <button className="modern-btn !p-0.5 w-5 h-5 flex items-center justify-center" onClick={() => handleSongLenChange(1)}><ArrowUp size={10}/></button>
              <button className="modern-btn !p-0.5 w-5 h-5 flex items-center justify-center" onClick={() => handleSongLenChange(-1)}><ArrowDown size={10}/></button>
            </div>
          </div>

          <div
            className="flex items-center justify-between"
            onWheel={(e) => { e.preventDefault(); handleRepStartChange(e.deltaY < 0 ? 1 : -1); }}
          >
            <span className="text-textDim text-[11px]">Repstart <strong className="text-text">{localRepStart.toString(16).toUpperCase().padStart(2, '0')}</strong></span>
            <div className="flex gap-0.5">
              <button className="modern-btn !p-0.5 w-5 h-5 flex items-center justify-center" onClick={() => handleRepStartChange(1)}><ArrowUp size={10}/></button>
              <button className="modern-btn !p-0.5 w-5 h-5 flex items-center justify-center" onClick={() => handleRepStartChange(-1)}><ArrowDown size={10}/></button>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Replayer Settings & Banner Box */}
      <div className="flex-1 min-w-[180px] modern-panel p-2 flex flex-col justify-between shrink-0">
        <div className="bg-panel border border-border p-1.5 rounded text-center relative group">
          <img src={logoUrl} alt="Vox Tracker based on FT2 Logo" className="h-16 w-full object-contain mb-1" />
          <h1 className="text-sm font-black text-accent tracking-widest uppercase truncate">{moduleName}</h1>
        </div>

        <div className="flex flex-col gap-1.5 font-mono">
          {/* BPM Box with mouse wheel, click up/down, and click to edit */}
          <div
            className="flex items-center justify-between bg-bg border border-border px-1.5 py-1 rounded cursor-pointer select-none hover:border-accent/50 transition-colors"
            onWheel={(e) => { e.preventDefault(); handleBpmChange(e.deltaY < 0 ? 1 : -1); }}
            onContextMenu={(e) => { e.preventDefault(); handleBpmChange(-1); }}
          >
            <span
              className="text-textDim text-[11px] flex-1"
              onClick={handlePromptBpm}
              title="Click/Double-click to set BPM, scroll wheel or click arrows to change"
            >
              BPM <strong className="text-note font-bold text-sm">{localBpm.toString().padStart(3, '0')}</strong>
            </span>
            <div className="flex gap-0.5" onClick={(e) => e.stopPropagation()}>
              <button className="modern-btn !p-0.5 w-5 h-5 flex items-center justify-center" onClick={() => handleBpmChange(1)} title="Increase BPM"><ArrowUp size={10}/></button>
              <button className="modern-btn !p-0.5 w-5 h-5 flex items-center justify-center" onClick={() => handleBpmChange(-1)} title="Decrease BPM"><ArrowDown size={10}/></button>
            </div>
          </div>

          <div
            className="flex items-center justify-between bg-bg border border-border px-1.5 py-1 rounded select-none"
            onWheel={(e) => { e.preventDefault(); handleSpeedChange(e.deltaY < 0 ? 1 : -1); }}
            onContextMenu={(e) => { e.preventDefault(); handleSpeedChange(-1); }}
          >
            <span className="text-textDim text-[11px]">Spd. <strong className="text-inst">{localSpeed.toString().padStart(2, '0')}</strong></span>
            <div className="flex gap-0.5">
              <button className="modern-btn !p-0.5 w-5 h-5 flex items-center justify-center" onClick={() => handleSpeedChange(1)}><ArrowUp size={10}/></button>
              <button className="modern-btn !p-0.5 w-5 h-5 flex items-center justify-center" onClick={() => handleSpeedChange(-1)}><ArrowDown size={10}/></button>
            </div>
          </div>

          <div
            className="flex items-center justify-between bg-bg border border-border px-1.5 py-1 rounded select-none"
            onWheel={(e) => { e.preventDefault(); handleAddStepChange(e.deltaY < 0 ? 1 : -1); }}
          >
            <span className="text-textDim text-[11px]">Add. <strong className="text-vol">{editAddStep.toString().padStart(2, '0')}</strong></span>
            <div className="flex gap-0.5">
              <button className="modern-btn !p-0.5 w-5 h-5 flex items-center justify-center" onClick={() => handleAddStepChange(1)}><ArrowUp size={10}/></button>
              <button className="modern-btn !p-0.5 w-5 h-5 flex items-center justify-center" onClick={() => handleAddStepChange(-1)}><ArrowDown size={10}/></button>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Pattern Controls Box */}
      <div className="flex-1 min-w-[170px] modern-panel p-2 flex flex-col justify-between shrink-0">
        <div className="flex flex-col gap-1.5 font-mono mt-1">
          <div
            className="flex items-center justify-between bg-bg border border-border px-1.5 py-1 rounded select-none"
            onWheel={(e) => { e.preventDefault(); handlePatternNumChange(e.deltaY < 0 ? 1 : -1); }}
          >
            <span className="text-textDim text-[11px]">Ptn. <strong className="text-accent">{localPattNum.toString(16).toUpperCase().padStart(2, '0')}</strong></span>
            <div className="flex gap-0.5">
              <button className="modern-btn !p-0.5 w-5 h-5 flex items-center justify-center" onClick={() => handlePatternNumChange(1)}><ArrowUp size={10}/></button>
              <button className="modern-btn !p-0.5 w-5 h-5 flex items-center justify-center" onClick={() => handlePatternNumChange(-1)}><ArrowDown size={10}/></button>
            </div>
          </div>

          <div
            className="flex items-center justify-between bg-bg border border-border px-1.5 py-1 rounded select-none"
            onWheel={(e) => { e.preventDefault(); handlePatternRowsChange(e.deltaY < 0 ? 1 : -1); }}
          >
            <span className="text-textDim text-[11px]">Ln. <strong className="text-text">{patternRows.toString().padStart(3, '0')}</strong></span>
            <div className="flex gap-0.5">
              <button className="modern-btn !p-0.5 w-5 h-5 flex items-center justify-center" onClick={() => handlePatternRowsChange(1)}><ArrowUp size={10}/></button>
              <button className="modern-btn !p-0.5 w-5 h-5 flex items-center justify-center" onClick={() => handlePatternRowsChange(-1)}><ArrowDown size={10}/></button>
            </div>
          </div>
        </div>

        <div className="flex gap-1 mt-2">
          <button className="modern-btn flex-1 py-1 font-bold text-[10px]" onClick={handleExpandPattern} title="Expand Pattern Rows">
            Expd.
          </button>
          <button className="modern-btn flex-1 py-1 font-bold text-[10px]" onClick={handleShrinkPattern} title="Shrink Pattern Rows">
            Srnk.
          </button>
        </div>

        {/* Sheet music & TB-808 toggles */}
        <div className="flex flex-col gap-1.5 font-mono">
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-textDim font-bold uppercase" title="Toggle sheet music view (treble/bass clef staves)">Sheet</span>
            <label className="relative inline-flex items-center cursor-pointer">
              <input type="checkbox" className="sr-only peer" checked={viewMode === 'sheet'}
                onChange={(e) => setViewMode(e.target.checked ? 'sheet' : 'pattern')} />
              <div className="w-7 h-4 bg-black border border-border peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-textDim after:border-border after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-orange-600 peer-checked:after:bg-white"></div>
            </label>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-textDim font-bold uppercase">TB-808</span>
            <label className="relative inline-flex items-center cursor-pointer">
              <input type="checkbox" className="sr-only peer" onChange={async (e) => {
                try {
                  console.log('[UI LOG] Toggling TB-808:', e.target.checked);
                  if (e.target.checked) {
                    await invoke('open_tb808');
                  } else {
                    await invoke('close_tb808');
                  }
                } catch (err) {
                  console.error('[UI LOG] open/close_tb808 failed:', err);
                }
              }} />
              <div className="w-7 h-4 bg-black border border-border peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-textDim after:border-border after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-orange-600 peer-checked:after:bg-white"></div>
            </label>
          </div>
        </div>

        {/* Global Volume & Clock */}
        <div className="border-t border-border pt-1 mt-1 font-mono flex items-center justify-between select-none">
          <div
            className="flex items-center gap-1"
            onWheel={(e) => { e.preventDefault(); handleGlobalVolChange(e.deltaY < 0 ? 1 : -1); }}
          >
            <span className="text-textDim text-[10px]">Vol.</span>
            <strong className="text-vol text-xs">{localGlobalVol.toString().padStart(2, '0')}</strong>
            <div className="flex flex-col gap-0.5">
              <button className="modern-btn !p-0 w-3.5 h-3.5 flex items-center justify-center" onClick={() => handleGlobalVolChange(1)}><ArrowUp size={8}/></button>
              <button className="modern-btn !p-0 w-3.5 h-3.5 flex items-center justify-center" onClick={() => handleGlobalVolChange(-1)}><ArrowDown size={8}/></button>
            </div>
          </div>

          <div className="flex items-center gap-1 text-[11px] text-text shrink-0">
            <span className="text-textDim text-[10px]">Time</span>
            <TimeDisplay isPlaying={syncState.is_playing} syncTimeSeconds={syncState.playback_time_seconds} />
          </div>
        </div>
      </div>

      {/* 4. Transport & Workspace Views */}
      <div className="flex-1 min-w-[170px] modern-panel p-2 flex flex-col justify-between shrink-0">
        <div>
          <div className="flex items-center justify-between mb-1">
            <h2 className="text-[10px] text-textDim font-bold uppercase tracking-wider">Playback</h2>
            <button
              className="modern-btn !p-1 text-[10px] flex items-center gap-1"
              onClick={() => toggleFullscreen()}
              title="Toggle Fullscreen (Alt+Enter or F11)"
            >
              <Maximize size={10} />
            </button>
          </div>
          <div className="grid grid-cols-4 gap-1">
            <button
              className={`modern-btn !px-1 py-1 flex items-center justify-center gap-1 text-[11px] ${
                syncState.is_playing ? 'modern-btn-active bg-orange-600/80 text-white font-bold shadow border border-orange-500/50 ring-1 ring-orange-400/30' : ''
              }`}
              onClick={playSong}
              title="Play Song"
            >
              <Play size={10}/> Song
            </button>
            <button
              className={`modern-btn !px-1 py-1 flex items-center justify-center gap-1 text-[11px] ${
                syncState.is_playing ? 'bg-orange-600/60 text-white font-bold border border-orange-500/30' : ''
              }`}
              onClick={playPtn}
              title="Play Pattern"
            >
              <Play size={10}/> Ptn
            </button>
            <button
              className={`modern-btn !px-1 py-1 flex items-center justify-center gap-1 text-[11px] ${
                midiRecording ? 'bg-red-600 text-white font-bold border border-red-400 shadow ring-1 ring-red-500/40 animate-pulse' : ''
              }`}
              onClick={onToggleMidiRecord}
              title="Record MIDI (Shift+Right Arrow)"
            >
              <Circle size={10} className={midiRecording ? 'fill-current' : ''}/> Rec
            </button>
            <button
              className={`modern-btn !px-1 py-1 flex items-center justify-center gap-1 text-[11px] ${
                !syncState.is_playing ? 'modern-btn-active bg-red-950/60 text-red-300 font-bold border border-red-800/50' : ''
              }`}
              onClick={stopSong}
              title="Stop Playback"
            >
              <Square size={10}/> Stop
            </button>
          </div>
        </div>

        <div>
          <h2 className="text-[10px] text-textDim font-bold uppercase tracking-wider mb-1">Workspace</h2>
          <div className="grid grid-cols-2 gap-1">
            <button className={`modern-btn !px-1 py-1 text-[10px] ${viewMode === 'pattern' ? 'modern-btn-active' : ''}`} onClick={() => setViewMode('pattern')}><Activity size={10}/> Track</button>
            <button className={`modern-btn !px-1 py-1 text-[10px] ${viewMode === 'sample' ? 'modern-btn-active' : ''}`} onClick={() => setViewMode('sample')}><Activity size={10}/> Smp</button>
            <button className={`modern-btn !px-1 py-1 text-[10px] ${viewMode === 'instr' ? 'modern-btn-active' : ''}`} onClick={() => setViewMode('instr')}><SlidersHorizontal size={10}/> Inst</button>
            <button className={`modern-btn !px-1 py-1 text-[10px] ${viewMode === 'disk' ? 'modern-btn-active' : ''}`} onClick={() => setViewMode('disk')}><HardDrive size={10}/> Disk</button>
            <button className={`modern-btn !px-1 py-1 text-[10px] ${viewMode === 'config' ? 'modern-btn-active' : ''}`} onClick={() => setViewMode('config')}><Settings size={10}/> Cfg</button>
            <button className={`modern-btn !px-1 py-1 text-[10px] ${viewMode === 'fx' ? 'modern-btn-active' : ''}`} onClick={() => setViewMode('fx')}><AudioWaveform size={10}/> FX</button>
            <div className="flex gap-1">
              <button className={`modern-btn flex-1 !px-1 py-1 text-[10px] ${viewMode === 'help' ? 'modern-btn-active' : ''}`} onClick={() => setViewMode('help')}><CircleHelp size={10}/> Help</button>
              <button className={`modern-btn flex-1 !px-1 py-1 text-[10px] ${viewMode === 'about' ? 'modern-btn-active' : ''}`} onClick={() => setViewMode('about')}><Info size={10}/> Abt</button>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Instruments/Samples list */}
      <div className="flex-1 flex gap-2 h-full min-w-[150px]">
        <div className="flex-1 modern-panel flex flex-col overflow-hidden">
          <div className="flex bg-panel border-b border-border h-6 shrink-0 font-bold text-[10px] uppercase tracking-wider text-textDim select-none">
            <button
              className={`flex-1 border-r border-border transition-colors flex items-center justify-center ${activeListTab === 'instr' ? 'bg-accent text-white' : 'hover:bg-border/30 hover:text-white'}`}
              onClick={() => setActiveListTab('instr')}
            >
              Instr
            </button>
            <button
              className={`flex-1 transition-colors flex items-center justify-center ${activeListTab === 'smp' ? 'bg-accent text-white' : 'hover:bg-border/30 hover:text-white'}`}
              onClick={() => setActiveListTab('smp')}
            >
              Sample
            </button>
          </div>

          <div className="flex justify-between items-center px-2 py-1 border-b border-border bg-black text-[10px] font-mono shrink-0">
            <span className="text-textDim">{activeListTab === 'instr' ? 'Selected Instr:' : 'Selected Smp:'}</span>
            <span className="text-accent font-bold">
              {activeListTab === 'instr' ? selectedInstr.toString(16).toUpperCase().padStart(2, '0') : selectedSample.toString(16).toUpperCase().padStart(2, '0')}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto font-mono text-[11px] bg-black p-1 flex flex-col gap-0.5">
            {activeListTab === 'instr' && Array.from({ length: 128 }, (_, i) => i + 1).map(idx => {
              const name = instruments[idx - 1] || '';
              const isSelected = selectedInstr === idx;
              return (
                <div
                  key={`inst-${idx}`}
                  className={`flex items-center gap-2 px-1 rounded cursor-pointer ${
                    isSelected ? 'bg-accent/50 text-white font-bold' : name ? 'text-text hover:bg-border/30' : 'text-textDim/40 hover:bg-border/20'
                  }`}
                  onClick={() => setSelectedInstr(idx)}
                >
                  <span className="w-5 text-right font-bold text-textDim shrink-0">{idx.toString(16).toUpperCase().padStart(2, '0')}</span>
                  <span className="truncate">{name || '---'}</span>
                </div>
              );
            })}

            {activeListTab === 'smp' && Array.from({ length: 16 }, (_, i) => i).map(idx => {
              const name = sampleNames[idx] || '';
              const isSelected = selectedSample === idx;
              return (
                <div
                  key={`smp-${idx}`}
                  className={`flex items-center gap-2 px-1 rounded cursor-pointer ${
                    isSelected ? 'bg-accent/50 text-white font-bold' : name ? 'text-text hover:bg-border/30' : 'text-textDim/40 hover:bg-border/20'
                  }`}
                  onClick={() => setSelectedSample(idx)}
                >
                  <span className="w-5 text-right font-bold text-textDim shrink-0">{idx.toString(16).toUpperCase().padStart(2, '0')}</span>
                  <span className="truncate">{name || '---'}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
