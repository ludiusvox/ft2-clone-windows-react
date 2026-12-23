import { useState, useEffect, useCallback, useRef } from 'react';
import { listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { TopDashboard } from './components/TopDashboard';
import { Scopes } from './components/Scopes';
import { PatternGrid } from './components/PatternGrid';
import { SheetMusic } from './components/SheetMusic';
import { SampleEditor } from './components/SampleEditor';
import { InstrumentEditor } from './components/InstrumentEditor';
import { Config } from './components/views/Config';
import { VstFx } from './components/views/VstFx';
import { Help } from './components/views/Help';
import { DiskOp, About, Nibbles } from './components/views/Placeholders';
import { UpdateAlert } from './components/UpdateAlert';
import { useHotkeys } from './hooks/useHotkeys';
import { useAppConfig } from './config/settings';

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
  visible_channels: number;
  playback_time_seconds: number;
  orders?: number[];
}

export type ViewMode = 'pattern' | 'sheet' | 'sample' | 'disk' | 'instr' | 'config' | 'help' | 'about' | 'nibbles' | 'fx';

function App() {
  const [viewMode, setViewMode] = useState<ViewMode>('pattern');
  const [activePattern, setActivePattern] = useState<number>(0);
  const [syncState, setSyncState] = useState<SyncState>({
    song_pos: 0, pattern_row: 0, tick: 0, speed: 6, bpm: 125,
    num_channels: 8, num_orders: 1, num_patterns: 256, num_instruments: 128, is_playing: false, current_pattern: 0,
    global_volume: 64, repeat_start: 0, visible_channels: 32, playback_time_seconds: 0, orders: []
  });
  const [scopeCount, setScopeCount] = useState<number>(32);
  const [moduleInfo, setModuleInfo] = useState<ModuleInfo | null>(null);
  const [selectedInstr, setSelectedInstr] = useState<number>(1);
  const [selectedSample, setSelectedSample] = useState<number>(0);
  const [config] = useAppConfig();
  const [midiRecording, setMidiRecording] = useState<boolean>(false);
  const toggleMidiRecord = useCallback(() => setMidiRecording(prev => !prev), []);

  useHotkeys({ onToggleMidiRecord: toggleMidiRecord });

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

  // Auto-load the saved VST2 FX chain on startup (paths persisted by the FX view).
  useEffect(() => {
    (async () => {
      try {
        const raw = localStorage.getItem('vst.chain');
        if (!raw) return;
        const paths = JSON.parse(raw);
        if (!Array.isArray(paths)) return;
        for (const p of paths) {
          if (typeof p !== 'string') continue;
          try {
            await invoke('vst_load', { path: p });
          } catch (e) {
            console.warn('VST auto-load failed:', p, e);
          }
        }
      } catch { /* ignore */ }
    })();
  }, []);

  const bcRef = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    const bc = new BroadcastChannel('ft2-sync');
    bc.onmessage = (event) => {
      if (event.data) {
        if (event.data.type === 'setBpm') {
          const bpm = Math.max(32, Math.min(255, event.data.bpm));
          invoke('set_bpm', { bpm }).catch(() => {});
        } else if (event.data.type === 'startPlayback') {
          invoke('start_playback').catch(() => {});
        } else if (event.data.type === 'stopPlayback') {
          invoke('stop_playback').catch(() => {});
        }
      }
    };
    bcRef.current = bc;
    return () => {
      bc.close();
    };
  }, []);

  useEffect(() => {
    let unlistenPromise: Promise<() => void> | null = null;

    // Use a flag to ensure we only process the event if the component is mounted
    let isMounted = true;

    unlistenPromise = listen<SyncState>('sync-state', (event) => {
      if (!isMounted) return;

      setSyncState(prevState => {
        // Drop the update if nothing changed to avoid React infinite loops
        if (
          prevState.tick === event.payload.tick &&
          prevState.pattern_row === event.payload.pattern_row &&
          prevState.is_playing === event.payload.is_playing &&
          prevState.current_pattern === event.payload.current_pattern &&
          prevState.song_pos === event.payload.song_pos &&
          prevState.bpm === event.payload.bpm &&
          prevState.speed === event.payload.speed &&
          prevState.global_volume === event.payload.global_volume
        ) {
          return prevState;
        }

        // Delay the side effects to break out of the synchronous React state update cycle
        setTimeout(() => {
          if (!isMounted) return;
          if (bcRef.current) {
            bcRef.current.postMessage({
              type: 'sync',
              bpm: event.payload.bpm,
              isPlaying: event.payload.is_playing
            });
          }

          setActivePattern(prevPatt =>
            prevPatt !== event.payload.current_pattern ? event.payload.current_pattern : prevPatt
          );
        }, 0);

        return event.payload;
      });
    });

    return () => {
      isMounted = false;
      if (unlistenPromise) {
        unlistenPromise.then(unlistenFn => unlistenFn());
      }
    };
  }, []);

  // --- MIDI input wiring: push settings to the Rust backend / C engine ---
  // Each selected device carries its own polyphony reserve; the backend turns
  // the selection into a per-device polyphony table for the engine.
  useEffect(() => {
    invoke('set_midi_input', {
      enabled: config.midiEnabled,
      devices: config.midiDevices,
      defaultPolyphony: config.midiPolyphony,
    }).catch((err) => console.error('MIDI input setup failed:', err));
  }, [config.midiEnabled, config.midiDevices]);

  useEffect(() => {
    invoke('set_midi_record_velocity', { on: config.recordVelocity }).catch(() => {});
  }, [config.recordVelocity]);

  useEffect(() => {
    invoke('set_midi_instrument', { inst: selectedInstr }).catch(() => {});
  }, [selectedInstr]);

  useEffect(() => {
    invoke('set_midi_record', { on: midiRecording }).catch(() => {});
    // Record mode runs the pattern like song mode does: make sure playback is running
    if (midiRecording) invoke('start_playback').catch(() => {});
  }, [midiRecording]);

  const handleModuleLoaded = (info: ModuleInfo) => {
    setModuleInfo(info);
    const firstPatt = info.orders && info.orders.length > 0 ? info.orders[0] : 0;
    setActivePattern(firstPatt);
    setViewMode('pattern');
    invoke('set_playback_position', { song_pos: 0, row: 0 }).catch(() => {});
  };

  // VXM load: hand the embedded TB-808 drum JSON to the drum machine window.
  // Live broadcast covers an open TB-808 window; localStorage covers windows
  // opened later (TB-808.html reads the key at startup).
  const handleVxmLoaded = (tb808Json: string | null) => {
    try {
      if (tb808Json) localStorage.setItem('vxm.tb808', tb808Json);
      else localStorage.removeItem('vxm.tb808');
    } catch { /* storage unavailable */ }
    if (tb808Json && bcRef.current) {
      bcRef.current.postMessage({ type: 'vxm-import-tb808', json: tb808Json });
    }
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
        onScopeCountChange={setScopeCount}
        midiRecording={midiRecording}
        onToggleMidiRecord={toggleMidiRecord}
      />

      {/* Middle Scopes */}
      <Scopes channelCount={scopeCount} />

      {/* Bottom Half */}
      {viewMode === 'pattern' && (
        <PatternGrid
          currentRow={syncState.pattern_row}
          currentPattern={syncState.is_playing ? syncState.current_pattern : activePattern}
          numChannels={syncState.num_channels}
          isPlaying={syncState.is_playing}
          midiRecording={midiRecording}
        />
      )}
      {viewMode === 'sheet' && (
        <SheetMusic
          currentRow={syncState.pattern_row}
          currentPattern={syncState.is_playing ? syncState.current_pattern : activePattern}
          numChannels={syncState.num_channels}
          isPlaying={syncState.is_playing}
          midiRecording={midiRecording}
        />
      )}
      {viewMode === 'sample' && <SampleEditor selectedInstr={selectedInstr} selectedSample={selectedSample} moduleInfo={moduleInfo} />}
      {viewMode === 'disk' && <DiskOp onModuleLoaded={handleModuleLoaded} onVxmLoaded={handleVxmLoaded} defaultSaveName={moduleInfo?.name} />}
      {viewMode === 'instr' && (
        <InstrumentEditor
          selectedInstr={selectedInstr}
          moduleInfo={moduleInfo}
          selectedSample={selectedSample}
          setSelectedSample={setSelectedSample}
        />
      )}
      {viewMode === 'config' && <Config />}
      {viewMode === 'fx' && <VstFx />}
      {viewMode === 'help' && <Help />}
      {viewMode === 'about' && <About />}
      {viewMode === 'nibbles' && <Nibbles />}
      <UpdateAlert />
    </div>
  );
}

export default App;
