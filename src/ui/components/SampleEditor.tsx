import React from 'react';
import { ArrowUp, ArrowDown, ChevronLeft, ChevronRight } from 'lucide-react';

export function SampleEditor() {
  return (
    <div className="flex-1 flex flex-col bg-bg overflow-hidden p-2 gap-2 text-xs select-none">

      {/* Waveform Area (Top) */}
      <div className="flex-1 modern-panel flex items-center bg-black border-border relative overflow-hidden group">
        {/* Zero-crossing line */}
        <div className="w-full border-t border-border/50 absolute top-1/2"></div>

        {/* Fake modern waveform block (Placeholder for Canvas rendering later) */}
        <div className="absolute inset-0 flex items-center px-4">
          <div className="h-16 w-2/3 bg-accent/60 blur-[1px] ml-4"></div>
          <div className="h-2 w-1/3 bg-textDim/40"></div>
        </div>

        {/* Playhead line */}
        <div className="absolute left-1/4 h-full w-px bg-accent/80 shadow-[0_0_8px_rgba(79,141,250,1)]"></div>
      </div>

      {/* Editor Controls (Bottom) */}
      <div className="h-40 modern-panel bg-panel flex flex-col overflow-hidden shrink-0">

        {/* Scrollbar Area */}
        <div className="h-5 bg-black flex items-center border-b border-border">
          <button className="h-full w-8 bg-panel border-r border-border flex items-center justify-center hover:bg-border transition-colors"><ChevronLeft size={14} className="text-textDim"/></button>
          <div className="flex-1 h-full bg-bg relative px-px">
            <div className="absolute top-px h-[calc(100%-2px)] left-[10%] w-[30%] bg-accent/40 border border-accent/60 rounded-sm"></div>
          </div>
          <button className="h-full w-8 bg-panel border-l border-border flex items-center justify-center hover:bg-border transition-colors"><ChevronRight size={14} className="text-textDim"/></button>
        </div>

        {/* Button Grid Matrix */}
        <div className="flex-1 flex p-2 gap-3 items-stretch min-h-0">

          {/* Play & Note selection */}
          <div className="flex flex-col justify-around w-20">
            <div className="flex justify-between items-center text-[10px] uppercase font-bold text-textDim tracking-wider">
              <span>Play:</span>
              <button className="hover:text-white"><ArrowUp size={12}/></button>
            </div>
            <div className="bg-black border border-border text-center rounded py-1 text-note font-mono text-sm font-bold">C-4</div>
            <div className="flex justify-between items-center">
              <button className="modern-btn w-full !px-1">Stop</button>
            </div>
          </div>

          {/* View Modes */}
          <div className="flex flex-col justify-around w-20">
            <button className="modern-btn modern-btn-active !py-1">Wave</button>
            <button className="modern-btn !py-1">Range</button>
            <button className="modern-btn !py-1">Display</button>
          </div>

          {/* Select & Zoom Tools */}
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

          {/* Edit Tools */}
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

          {/* Loop Mode Radio Buttons */}
          <div className="flex flex-col justify-around w-28 pl-2 border-l border-border/50">
            <label className="flex items-center gap-2 cursor-pointer text-textDim hover:text-white transition-colors">
              <input type="radio" name="loop" className="accent-accent" defaultChecked /> No loop
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-textDim hover:text-white transition-colors">
              <input type="radio" name="loop" className="accent-accent" /> Forward
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-textDim hover:text-white transition-colors">
              <input type="radio" name="loop" className="accent-accent" /> Pingpong
            </label>
          </div>

          {/* Resolution & Exit */}
          <div className="flex flex-col justify-around w-24">
            <button className="modern-btn !py-1 mb-2">Exit</button>
            <label className="flex items-center gap-2 cursor-pointer text-textDim hover:text-white transition-colors">
              <input type="radio" name="res" className="accent-accent" defaultChecked /> 8-bit
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-textDim hover:text-white transition-colors">
              <input type="radio" name="res" className="accent-accent" /> 16-bit
            </label>
          </div>

          {/* Hex Stats Display */}
          <div className="flex flex-col justify-around flex-1 font-mono pl-4 border-l border-border/50">
            <div className="flex justify-between items-center"><span className="text-textDim text-[10px]">Display</span><span className="text-text tracking-wider">00000000</span></div>
            <div className="flex justify-between items-center"><span className="text-textDim text-[10px]">Length</span><span className="text-text tracking-wider">00000000</span></div>
            <div className="flex justify-between items-center"><span className="text-textDim text-[10px]">Repeat</span><span className="text-text tracking-wider">00000000</span></div>
            <div className="flex justify-between items-center"><span className="text-textDim text-[10px]">Replen.</span><span className="text-text tracking-wider">00000000</span></div>
          </div>

          {/* Quick Actions (Right edge) */}
          <div className="flex flex-col justify-around w-12 ml-2">
            <button className="modern-btn !py-1 !px-1">Clr S.</button>
            <button className="modern-btn !py-1 !px-1">Min.</button>
            <div className="flex gap-1 h-6">
               <button className="modern-btn flex-1 !p-0"><ArrowUp size={12}/></button>
               <button className="modern-btn flex-1 !p-0"><ArrowDown size={12}/></button>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
