import React from 'react';
import { Activity, Square, TrendingDown, TrendingUp, X, ChevronLeft, ChevronRight, Plus, Minus } from 'lucide-react';

export function InstrumentEditor() {
  const renderEnvelope = (title: string, color: string) => (
    <div className="flex-1 modern-panel flex p-2 gap-2">
      {/* Graph Area */}
      <div className="flex-[3] flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <input type="checkbox" className="accent-accent" defaultChecked />
          <span className="font-bold text-textDim">{title} envelope:</span>
          <span className="ml-auto text-textDim">Predef.</span>
          <div className="flex gap-1">
            {[1, 2, 3, 4, 5, 6].map(n => (
              <button key={n} className="modern-btn !px-2 !py-0">{n}</button>
            ))}
          </div>
        </div>
        <div className="flex-1 bg-black border border-border relative rounded cursor-crosshair">
          {/* Fake envelope graph */}
          <div className="absolute top-1/2 left-0 w-full h-px bg-border/50"></div>
          <svg className="w-full h-full absolute inset-0" preserveAspectRatio="none">
            <polyline points="0,50 50,20 100,60 200,60" fill="none" stroke={color} strokeWidth="1.5" />
            <circle cx="0" cy="50" r="3" fill="white" />
            <circle cx="50" cy="20" r="3" fill="white" />
            <circle cx="100" cy="60" r="3" fill="white" />
            <circle cx="200" cy="60" r="3" fill="white" />
          </svg>
        </div>
      </div>

      {/* Controls Area */}
      <div className="flex-[1] flex flex-col gap-1 min-w-[120px]">
        <div className="flex gap-1">
          <button className="modern-btn flex-1 !px-1">Add</button>
          <button className="modern-btn flex-1 !px-1">Del</button>
        </div>
        <div className="flex-1 border border-border rounded p-1 flex flex-col justify-around bg-bg">
          <label className="flex items-center gap-1"><input type="checkbox" className="accent-accent"/> Sustain:</label>
          <div className="flex justify-between items-center px-1">
            <span>Point</span>
            <span className="text-white font-mono">00</span>
            <div className="flex flex-col"><button className="hover:text-white"><ChevronLeft size={10} className="rotate-90"/></button><button className="hover:text-white"><ChevronRight size={10} className="rotate-90"/></button></div>
          </div>
          <label className="flex items-center gap-1"><input type="checkbox" className="accent-accent"/> Env.loop:</label>
          <div className="flex justify-between items-center px-1">
            <span>Start</span>
            <span className="text-white font-mono">00</span>
            <div className="flex flex-col"><button className="hover:text-white"><ChevronLeft size={10} className="rotate-90"/></button><button className="hover:text-white"><ChevronRight size={10} className="rotate-90"/></button></div>
          </div>
          <div className="flex justify-between items-center px-1">
            <span>End</span>
            <span className="text-white font-mono">00</span>
            <div className="flex flex-col"><button className="hover:text-white"><ChevronLeft size={10} className="rotate-90"/></button><button className="hover:text-white"><ChevronRight size={10} className="rotate-90"/></button></div>
          </div>
        </div>
      </div>
    </div>
  );

  const renderSlider = (label: string, val: string, color: string) => (
    <div className="flex items-center gap-1">
      <span className="w-16 text-textDim">{label}</span>
      <span className={`w-8 font-mono ${color}`}>{val}</span>
      <button className="modern-btn !p-0"><ChevronLeft size={12}/></button>
      <div className="flex-1 h-3 bg-bg border border-border rounded overflow-hidden">
        <div className="h-full bg-accent/50 w-1/2"></div>
      </div>
      <button className="modern-btn !p-0"><ChevronRight size={12}/></button>
    </div>
  );

  // Generate piano keys for 8 octaves
  const numOctaves = 8;
  const whiteKeys = Array.from({ length: numOctaves * 7 });

  return (
    <div className="flex-1 flex flex-col bg-bg overflow-hidden p-2 gap-2 text-xs select-none">

      {/* Top half: Envelopes and Settings */}
      <div className="flex-1 flex gap-2 overflow-hidden">

        {/* Left: Envelopes */}
        <div className="flex-[5] flex flex-col gap-2">
          {renderEnvelope("Volume", "#F7768E")}
          {renderEnvelope("Panning", "#7DCFFF")}
        </div>

        {/* Right: Settings */}
        <div className="flex-[3] modern-panel flex flex-col p-3 gap-2">
          <div className="flex flex-col gap-1 border-b border-border pb-2">
            {renderSlider("Volume", "00", "text-note")}
            {renderSlider("Panning", "80", "text-inst")}
            {renderSlider("F.tune", "0", "text-text")}
          </div>

          <div className="flex flex-col gap-1 border-b border-border pb-2">
            {renderSlider("Fadeout", "000", "text-text")}
            {renderSlider("Vib.speed", "00", "text-text")}
            {renderSlider("Vib.depth", "0", "text-text")}
            {renderSlider("Vib.sweep", "00", "text-text")}
          </div>

          <div className="flex items-center justify-between py-1">
            <div className="flex gap-2 text-textDim">
              <button className="hover:text-white"><Activity size={16}/></button>
              <button className="hover:text-white"><Square size={16}/></button>
              <button className="hover:text-white"><TrendingDown size={16}/></button>
              <button className="hover:text-white"><TrendingUp size={16}/></button>
            </div>
            <button className="modern-btn !px-4"><X size={14}/> Exit</button>
          </div>

          <div className="flex items-center justify-between font-mono mt-1">
            <span className="text-textDim">C-4=0Hz</span>
            <div className="flex items-center gap-2">
              <span className="text-textDim">Rel. note</span>
              <div className="bg-black border border-border px-2 py-0.5 rounded text-note">C-4</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 mt-auto">
            <button className="modern-btn">Octave up</button>
            <button className="modern-btn">Halftone up</button>
            <button className="modern-btn">Octave down</button>
            <button className="modern-btn">Halftone down</button>
          </div>
        </div>
      </div>

      {/* Bottom half: Piano Roll */}
      <div className="h-24 modern-panel overflow-x-auto flex border-t border-border bg-black relative p-1 rounded-b-none">
        <div className="flex h-full min-w-max relative">
          {whiteKeys.map((_, i) => {
            const isBlackKeyAfter = [0, 1, 3, 4, 5].includes(i % 7); // C, D, F, G, A
            return (
              <div key={i} className="relative h-full flex" style={{ width: '28px' }}>
                {/* White Key */}
                <div className="w-full h-full border border-border bg-white rounded-b flex flex-col justify-end items-center pb-1 text-black font-bold text-[10px]">
                  00
                </div>

                {/* Black Key Overlay */}
                {isBlackKeyAfter && (
                  <div className="absolute top-0 right-[-10px] w-[20px] h-[60%] bg-panel border-x border-b border-black rounded-b z-10 flex flex-col justify-end items-center pb-1 text-white font-bold text-[9px] shadow-lg">
                    00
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
