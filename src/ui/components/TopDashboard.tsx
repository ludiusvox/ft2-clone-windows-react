import React from 'react';
import { invoke } from '@tauri-apps/api/core';
import { ViewMode } from '../App';
import { Play, Square, Circle, HardDrive, Settings, HelpCircle, Info, SlidersHorizontal, Activity, ArrowUp, ArrowDown, Scissors, Maximize, Plus, Minus } from 'lucide-react';

interface SyncState {
  song_pos: number;
  pattern_row: number;
  tick: number;
  speed: number;
  bpm: number;
}

interface Props {
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;
  syncState: SyncState;
}

export function TopDashboard({ viewMode, setViewMode, syncState }: Props) {
  const rowHex = syncState.pattern_row.toString(16).toUpperCase().padStart(3, '0');
  const posHex = syncState.song_pos.toString(16).toUpperCase().padStart(2, '0');

  const playSong = () => invoke('start_playback');
  const stopSong = () => invoke('stop_playback');

  return (
    <div className="flex h-56 w-full gap-4 p-4 bg-bg border-b border-border">

      {/* 1. Module Info & Stats */}
      <div className="w-72 flex flex-col gap-3 modern-panel p-3">
        <div className="flex justify-between items-start">
           <div>
             <h1 className="text-lg font-bold text-text">Unknown Module</h1>
             <p className="text-xs text-textDim">Jeroen Tel (WAVE)</p>
           </div>
           <div className="text-right text-xs font-mono text-accent">
             00:01:58
           </div>
        </div>

        <div className="flex-1 bg-bg rounded p-2 text-xs font-mono text-textDim flex flex-col gap-1 border border-border overflow-y-auto">
          <div className="flex justify-between items-center">
            <span>Length:</span>
            <div className="flex items-center gap-2">
              <span className="text-text">21</span>
              <div className="flex flex-col"><button className="text-textDim hover:text-white"><ArrowUp size={10}/></button><button className="text-textDim hover:text-white"><ArrowDown size={10}/></button></div>
            </div>
          </div>
          <div className="flex justify-between items-center">
            <span>Restart:</span>
            <div className="flex items-center gap-2">
              <span className="text-text">00</span>
              <div className="flex flex-col"><button className="text-textDim hover:text-white"><ArrowUp size={10}/></button><button className="text-textDim hover:text-white"><ArrowDown size={10}/></button></div>
            </div>
          </div>
          <div className="flex justify-between items-center mt-2 border-t border-border pt-1">
            <span className="text-vol">Global Vol: 64</span>
          </div>
        </div>
      </div>

      {/* 2. Main Transport & Playback State */}
      <div className="w-80 modern-panel p-3 flex flex-col gap-2">
        <div className="grid grid-cols-3 gap-2">
          <button className="modern-btn modern-btn-active" onClick={playSong}><Play size={14}/> Song</button>
          <button className="modern-btn" onClick={playSong}><Play size={14}/> Ptn</button>
          <button className="modern-btn" onClick={stopSong}><Square size={14}/> Stop</button>
          <button className="modern-btn modern-btn-danger"><Circle size={14}/> Sng</button>
          <button className="modern-btn modern-btn-danger"><Circle size={14}/> Ptn</button>
          <button className="modern-btn border-dashed"><Plus size={14}/> Ins.</button>
          <button className="modern-btn border-dashed"><Minus size={14}/> Del.</button>
        </div>

        <div className="flex-1 grid grid-cols-2 gap-2 text-sm font-mono mt-1">
          <div className="bg-bg rounded border border-border flex items-center justify-between px-2">
            <span className="text-textDim text-[10px]">BPM</span><span className="text-note">{syncState.bpm}</span>
            <div className="flex flex-col"><button className="text-textDim hover:text-white"><ArrowUp size={10}/></button><button className="text-textDim hover:text-white"><ArrowDown size={10}/></button></div>
          </div>
          <div className="bg-bg rounded border border-border flex items-center justify-between px-2">
            <span className="text-textDim text-[10px]">SPD</span><span className="text-inst">{syncState.speed.toString().padStart(2, '0')}</span>
            <div className="flex flex-col"><button className="text-textDim hover:text-white"><ArrowUp size={10}/></button><button className="text-textDim hover:text-white"><ArrowDown size={10}/></button></div>
          </div>
          <div className="bg-bg rounded border border-border flex items-center justify-between px-2">
            <span className="text-textDim text-[10px]">ADD</span><span className="text-text">01</span>
            <div className="flex flex-col"><button className="text-textDim hover:text-white"><ArrowUp size={10}/></button><button className="text-textDim hover:text-white"><ArrowDown size={10}/></button></div>
          </div>
          <div className="flex gap-1">
             <button className="modern-btn flex-1 text-[10px] p-0 border-dashed">Expd.</button>
             <button className="modern-btn flex-1 text-[10px] p-0 border-dashed">Srnk.</button>
          </div>
        </div>
      </div>

      {/* 3. Navigation / Views */}
      <div className="w-48 modern-panel p-3 flex flex-col">
        <h2 className="text-xs text-textDim font-bold uppercase tracking-wider mb-2">Workspace</h2>
        <div className="grid grid-cols-2 gap-2 flex-1">
          <button className={`modern-btn !px-1 ${viewMode === 'pattern' ? 'modern-btn-active' : ''}`} onClick={() => setViewMode('pattern')}><Activity size={12}/> Track</button>
          <button className={`modern-btn !px-1 ${viewMode === 'sample' ? 'modern-btn-active' : ''}`} onClick={() => setViewMode('sample')}><Activity size={12}/> Smp</button>
          <button className={`modern-btn !px-1 ${viewMode === 'instr' ? 'modern-btn-active' : ''}`} onClick={() => setViewMode('instr')}><SlidersHorizontal size={12}/> Inst</button>
          <button className={`modern-btn !px-1 ${viewMode === 'disk' ? 'modern-btn-active' : ''}`} onClick={() => setViewMode('disk')}><HardDrive size={12}/> Disk</button>
          <button className={`modern-btn !px-1 ${viewMode === 'config' ? 'modern-btn-active' : ''}`} onClick={() => setViewMode('config')}><Settings size={12}/> Cfg</button>
          <button className={`modern-btn !px-1 ${viewMode === 'about' ? 'modern-btn-active' : ''}`} onClick={() => setViewMode('about')}><Info size={12}/> Abt</button>
        </div>
      </div>

      {/* 4. Instrument / Sample Editor (Replaces Edit Tools placeholder) */}
      <div className="flex-1 flex gap-2 h-full">
        {/* Instruments (01-128) */}
        <div className="flex-1 modern-panel flex overflow-hidden">
          <div className="w-6 flex flex-col font-mono text-[10px] text-textDim text-right pr-1 border-r border-border bg-black pt-1">
            {[1, 2, 3, 4, 5, 6, 7, 8].map(i => (
              <div key={i} className={i === 1 ? 'text-text bg-accent/30' : ''}>
                {i.toString().padStart(2, '0')}
              </div>
            ))}
          </div>
          <div className="flex-1 bg-black p-1">
            <div className="w-full bg-accent/40 text-text text-xs px-1 rounded-sm">Nine One One</div>
          </div>
        </div>

        {/* Samples (00-15) */}
        <div className="flex-1 modern-panel flex flex-col overflow-hidden">
          <div className="flex-1 flex overflow-hidden">
            <div className="w-6 flex flex-col font-mono text-[10px] text-textDim text-right pr-1 border-r border-border bg-black pt-1">
              {[0, 1, 2, 3, 4].map(i => (
                <div key={i} className={i === 0 ? 'text-text bg-accent/30' : ''}>
                  {i.toString().padStart(2, '0')}
                </div>
              ))}
            </div>
            <div className="flex-1 bg-black p-1">
              <div className="w-full bg-accent/40 text-text text-xs px-1 rounded-sm">Sample 00</div>
            </div>
          </div>

          {/* Bottom Area for Swap/Info */}
          <div className="h-6 border-t border-border flex justify-between px-2 items-center bg-panel font-mono text-textDim">
            <div className="flex gap-2">
               <button className="hover:text-white"><ArrowUp size={12}/></button>
               <button className="hover:text-white"><ArrowDown size={12}/></button>
            </div>
            <button className="modern-btn !px-2 !py-0 !h-5 text-[10px]">Swap Bank</button>
          </div>
        </div>
      </div>

    </div>
  );
}
