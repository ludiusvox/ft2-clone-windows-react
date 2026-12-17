import { useState, useEffect } from 'react';
import { listen } from '@tauri-apps/api/event';
import { TopDashboard } from './components/TopDashboard';
import { Scopes } from './components/Scopes';
import { PatternGrid } from './components/PatternGrid';
import { SampleEditor } from './components/SampleEditor';
import { InstrumentEditor } from './components/InstrumentEditor';
import { Config } from './components/views/Config';
import { DiskOp, Help, About, Nibbles } from './components/views/Placeholders';
import { useHotkeys } from './hooks/useHotkeys';

// Define the incoming state from Rust
interface SyncState {
  song_pos: number;
  pattern_row: number;
  tick: number;
  speed: number;
  bpm: number;
}

export type ViewMode = 'pattern' | 'sample' | 'disk' | 'instr' | 'config' | 'help' | 'about' | 'nibbles';

function App() {
  useHotkeys();
  const [viewMode, setViewMode] = useState<ViewMode>('pattern');
  const [syncState, setSyncState] = useState<SyncState>({
    song_pos: 0, pattern_row: 0, tick: 0, speed: 6, bpm: 125
  });

  // Listen for the 60hz state updates from Rust
  useEffect(() => {
    const unlisten = listen<SyncState>('sync-state', (event) => {
      setSyncState(event.payload);
    });

    return () => {
      unlisten.then(f => f());
    };
  }, []);

  return (
    <div className="h-screen w-screen flex flex-col select-none overflow-hidden bg-bg" style={{ minWidth: 800, minHeight: 600 }}>
      {/* Top Half */}
      <TopDashboard viewMode={viewMode} setViewMode={setViewMode} syncState={syncState} />

      {/* Middle Scopes */}
      <Scopes />

      {/* Bottom Half */}
      {viewMode === 'pattern' && <PatternGrid currentRow={syncState.pattern_row} />}
      {viewMode === 'sample' && <SampleEditor />}
      {viewMode === 'disk' && <DiskOp />}
      {viewMode === 'instr' && <InstrumentEditor />}
      {viewMode === 'config' && <Config />}
      {viewMode === 'help' && <Help />}
      {viewMode === 'about' && <About />}
      {viewMode === 'nibbles' && <Nibbles />}
    </div>
  );
}

export default App;
