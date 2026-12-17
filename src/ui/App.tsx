import { useState, useEffect, useCallback } from 'react';
import { listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { TopDashboard } from './components/TopDashboard';
import { Scopes } from './components/Scopes';
import { PatternGrid } from './components/PatternGrid';
import { SampleEditor } from './components/SampleEditor';
import { InstrumentEditor } from './components/InstrumentEditor';
import { Config } from './components/views/Config';
import { Help } from './components/views/Help';
import { DiskOp, About, Nibbles } from './components/views/Placeholders';
import { useHotkeys } from './hooks/useHotkeys';

export interface ModuleInfo {
  name: string;
  song_length: number;
  num_channels: number;
  num_patterns: number;
  num_instruments: number;
  orders: number[];
  instrument_names: string[];
}

export interface SyncState {
  song_pos: number;
  pattern_row: number;
  tick: number;
  speed: number;
  bpm: number;
  num_channels: number;
  num_orders: number;
  num_patterns: number;
  num_instruments: number;
  is_playing: boolean;
  current_pattern: number;
  global_volume: number;
  repeat_start: number;
  playback_time_seconds: number;
  orders?: number[];
}

export type ViewMode = 'pattern' | 'sample' | 'disk' | 'instr' | 'config' | 'help' | 'about' | 'nibbles';

function App() {
  useHotkeys();
  const [viewMode, setViewMode] = useState<ViewMode>('pattern');
  const [activePattern, setActivePattern] = useState<number>(0);
  const [syncState, setSyncState] = useState<SyncState>({
    song_pos: 0, pattern_row: 0, tick: 0, speed: 6, bpm: 125,
    num_channels: 8, num_orders: 1, num_patterns: 256, num_instruments: 128, is_playing: false, current_pattern: 0,
    global_volume: 64, repeat_start: 0, playback_time_seconds: 0, orders: []
  });
  const [moduleInfo, setModuleInfo] = useState<ModuleInfo | null>(null);
  const [selectedInstr, setSelectedInstr] = useState<number>(1);
  const [selectedSample, setSelectedSample] = useState<number>(0);

  const fetchModuleInfo = useCallback(async () => {
    try {
      const info = await invoke<ModuleInfo>('get_module_info');
      setModuleInfo(info);
    } catch (err) {
      console.error('Failed to get module info:', err);
    }
  }, []);

  useEffect(() => {
    fetchModuleInfo();
  }, [fetchModuleInfo]);

  useEffect(() => {
    const unlisten = listen<SyncState>('sync-state', (event) => {
      setSyncState(event.payload);
      if (event.payload.is_playing) {
        setActivePattern(event.payload.current_pattern);
      }
    });

    return () => {
      unlisten.then(f => f());
    };
  }, []);

  const handleModuleLoaded = (info: ModuleInfo) => {
    setModuleInfo(info);
    const firstPatt = info.orders && info.orders.length > 0 ? info.orders[0] : 0;
    setActivePattern(firstPatt);
    setViewMode('pattern');
    invoke('set_playback_position', { song_pos: 0, row: 0 }).catch(() => {});
  };

  return (
    <div className="h-full w-full flex flex-col select-none overflow-hidden bg-bg min-w-[800px] min-h-[600px]">
      {/* Top Half */}
      <TopDashboard
        viewMode={viewMode}
        setViewMode={setViewMode}
        syncState={syncState}
        moduleInfo={moduleInfo}
        selectedInstr={selectedInstr}
        setSelectedInstr={setSelectedInstr}
        selectedSample={selectedSample}
        setSelectedSample={setSelectedSample}
        onPatternChange={setActivePattern}
      />

      {/* Middle Scopes */}
      <Scopes />

      {/* Bottom Half */}
      {viewMode === 'pattern' && (
        <PatternGrid
          currentRow={syncState.pattern_row}
          currentPattern={syncState.is_playing ? syncState.current_pattern : activePattern}
          numChannels={syncState.num_channels}
          isPlaying={syncState.is_playing}
        />
      )}
      {viewMode === 'sample' && <SampleEditor selectedInstr={selectedInstr} selectedSample={selectedSample} />}
      {viewMode === 'disk' && <DiskOp onModuleLoaded={handleModuleLoaded} />}
      {viewMode === 'instr' && (
        <InstrumentEditor selectedInstr={selectedInstr} moduleInfo={moduleInfo} />
      )}
      {viewMode === 'config' && <Config />}
      {viewMode === 'help' && <Help />}
      {viewMode === 'about' && <About />}
      {viewMode === 'nibbles' && <Nibbles />}
    </div>
  );
}

export default App;
