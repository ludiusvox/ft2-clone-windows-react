import React, { useState } from 'react';
import logoUrl from '../../../../ai_studio_code.svg';

const TABS = ['Information', 'Keyboard', 'Effects', 'Mouse'];

export function Help() {
  const [activeTab, setActiveTab] = useState(0);

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-bg text-text font-mono text-xs border-t border-border select-none">
      {/* Help Logo Banner */}
      <div className="w-full bg-black border-b border-border p-3 flex items-center justify-center shrink-0">
        <img
          src={logoUrl}
          alt="Vox Tracker based on FT2"
          className="max-h-20 object-contain"
        />
      </div>

      {/* Help Tabs */}
      <div className="flex bg-panel border-b border-border h-8 shrink-0">
        {TABS.map((tab, idx) => (
          <button
            key={tab}
            className={`px-4 flex items-center justify-center font-bold tracking-widest uppercase border-r border-border transition-colors ${
              activeTab === idx ? 'bg-accent text-white' : 'text-textDim hover:bg-border/30 hover:text-white'
            }`}
            onClick={() => setActiveTab(idx)}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Help Content */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 bg-black">
        <div className="max-w-4xl mx-auto w-full pb-8">
          {activeTab === 0 && <InformationTab />}
          {activeTab === 1 && <KeyboardTab />}
          {activeTab === 2 && <EffectsTab />}
          {activeTab === 3 && <MouseTab />}
        </div>
      </div>
    </div>
  );
}

function InformationTab() {
  return (
    <>
      <h2 className="text-xl font-bold text-accent mb-2">Vox Tracker based on FT2</h2>
      <p className="mb-4 text-textDim leading-relaxed">
        FastTracker II is a legendary music tracker created by Triton in 1996 for DOS.
        This clone preserves the classic look and feel while utilizing a highly accurate C-based audio engine.
        Tracks are composed of patterns, where each cell triggers an instrument at a specific note, volume, and effect.
      </p>

      <h3 className="text-lg font-bold text-inst mb-1">Architecture</h3>
      <p className="mb-4 text-textDim leading-relaxed">
        A song is composed of Patterns which are arranged in the Order List.
        Each pattern has up to 32 Channels.
        A cell consists of: <br/>
        <strong className="text-note">Note</strong> - <strong className="text-inst">Instr</strong> - <strong className="text-vol">Vol</strong> - <strong className="text-textDim">Effect</strong>
      </p>

      <h3 className="text-lg font-bold text-vol mb-1">Support</h3>
      <p className="text-textDim leading-relaxed">
        Module formats supported: XM, MOD. <br/>
        Sample formats: WAV, IFF, RAW.
      </p>
    </>
  );
}

function KeyboardTab() {
  return (
    <>
      <h2 className="text-xl font-bold text-accent mb-4">Keyboard Shortcuts</h2>
      <div className="grid grid-cols-2 gap-x-8 gap-y-2">
        <div className="flex justify-between border-b border-border/50 pb-1">
          <span className="text-textDim">Play Song</span>
          <span className="text-white font-bold">Right Ctrl</span>
        </div>
        <div className="flex justify-between border-b border-border/50 pb-1">
          <span className="text-textDim">Play Pattern</span>
          <span className="text-white font-bold">Right Alt</span>
        </div>
        <div className="flex justify-between border-b border-border/50 pb-1">
          <span className="text-textDim">Stop</span>
          <span className="text-white font-bold">Space</span>
        </div>
        <div className="flex justify-between border-b border-border/50 pb-1">
          <span className="text-textDim">Edit Mode On/Off</span>
          <span className="text-white font-bold">Space</span>
        </div>

        <div className="col-span-2 flex justify-between border-b border-border/50 pb-1">
          <span className="text-textDim">Note Input</span>
          <span className="text-white font-bold">Hardware MIDI controller (select devices in Config → MIDI input)</span>
        </div>

        <div className="flex justify-between border-b border-border/50 pb-1">
          <span className="text-textDim">Delete Note/Data</span>
          <span className="text-white font-bold">Delete</span>
        </div>
        <div className="flex justify-between border-b border-border/50 pb-1">
          <span className="text-textDim">Key Off (===)</span>
          <span className="text-white font-bold">Caps Lock / ~</span>
        </div>

        <div className="flex justify-between border-b border-border/50 pb-1">
          <span className="text-textDim">Octave Up/Down</span>
          <span className="text-white font-bold">Numpad / *</span>
        </div>
        <div className="flex justify-between border-b border-border/50 pb-1">
          <span className="text-textDim">Instrument Up/Down</span>
          <span className="text-white font-bold">Numpad + -</span>
        </div>

        <div className="flex justify-between border-b border-border/50 pb-1">
          <span className="text-textDim">Toggle Fullscreen</span>
          <span className="text-white font-bold">Alt + Enter / F11</span>
        </div>
      </div>
    </>
  );
}

function EffectsTab() {
  const effects = [
    { cmd: "0xy", name: "Arpeggio", desc: "Rapidly cycles between base note, base+x semitones, and base+y semitones." },
    { cmd: "1xx", name: "Portamento Up", desc: "Slides pitch up by xx." },
    { cmd: "2xx", name: "Portamento Down", desc: "Slides pitch down by xx." },
    { cmd: "3xx", name: "Tone Portamento", desc: "Slides pitch towards target note at speed xx." },
    { cmd: "4xy", name: "Vibrato", desc: "Oscillates pitch. x = speed, y = depth." },
    { cmd: "5xy", name: "Tone Portamento + Vol Slide", desc: "Continues tone portamento (3xx) while sliding volume by xy." },
    { cmd: "6xy", name: "Vibrato + Vol Slide", desc: "Continues vibrato (4xy) while sliding volume by xy." },
    { cmd: "7xy", name: "Tremolo", desc: "Oscillates volume. x = speed, y = depth." },
    { cmd: "8xx", name: "Set Panning", desc: "Sets channel panning (00=Left, 80=Center, FF=Right)." },
    { cmd: "9xx", name: "Sample Offset", desc: "Starts sample playback at offset xx * 256." },
    { cmd: "Axy", name: "Volume Slide", desc: "Slides volume up by x or down by y." },
    { cmd: "Bxx", name: "Position Jump", desc: "Jumps to order index xx." },
    { cmd: "Cxx", name: "Set Volume", desc: "Sets channel volume from 00 to 40." },
    { cmd: "Dxx", name: "Pattern Break", desc: "Jumps to row xx of the next pattern." },
    { cmd: "Exx", name: "Extended Commands", desc: "Various fine control effects (E1, E2, ED, etc)." },
    { cmd: "Fxx", name: "Set Speed/Tempo", desc: "If xx < 32 sets ticks/row (Speed). If xx >= 32 sets BPM (Tempo)." },
    { cmd: "Gxx", name: "Set Global Volume", desc: "Sets global volume from 00 to 40." },
    { cmd: "Hxy", name: "Global Volume Slide", desc: "Slides global volume up by x or down by y." },
    { cmd: "Kxx", name: "Key Off", desc: "Triggers a Key Off on tick xx." },
    { cmd: "Lxx", name: "Set Envelope Position", desc: "Sets the volume/panning envelope tick position to xx." },
    { cmd: "Pxy", name: "Panning Slide", desc: "Slides panning right by x or left by y." },
    { cmd: "Rxy", name: "Multi Retrig", desc: "Retriggers note every y ticks with volume modifier x." },
    { cmd: "X1x", name: "Extra Fine Porta Up", desc: "Slides pitch up extremely fine by x." },
    { cmd: "X2x", name: "Extra Fine Porta Down", desc: "Slides pitch down extremely fine by x." }
  ];

  return (
    <>
      <h2 className="text-xl font-bold text-accent mb-4 shrink-0">Effect Commands</h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {effects.map(e => (
          <div key={e.cmd} className="bg-bg border border-border/50 p-2 rounded">
            <div className="flex gap-2 items-baseline mb-1">
              <span className="text-inst font-bold text-sm w-8">{e.cmd}</span>
              <span className="text-white font-bold">{e.name}</span>
            </div>
            <p className="text-textDim text-[11px] leading-relaxed ml-10">
              {e.desc}
            </p>
          </div>
        ))}
      </div>
    </>
  );
}

function MouseTab() {
  return (
    <>
      <h2 className="text-xl font-bold text-accent mb-4">Mouse Controls</h2>
      <div className="flex flex-col gap-4">
        <div className="bg-bg border border-border/50 p-3 rounded">
          <h3 className="text-white font-bold mb-2">Pattern Editor</h3>
          <ul className="list-disc list-inside text-textDim flex flex-col gap-1">
            <li><strong className="text-accent">Left Click:</strong> Position cursor</li>
            <li><strong className="text-accent">Left Drag:</strong> Select an area</li>
            <li><strong className="text-accent">Right Click:</strong> Open context menu (Cut/Copy/Paste)</li>
            <li><strong className="text-accent">Scroll Wheel:</strong> Scroll pattern vertically</li>
          </ul>
        </div>

        <div className="bg-bg border border-border/50 p-3 rounded">
          <h3 className="text-white font-bold mb-2">Dashboard Values (BPM, Speed, etc)</h3>
          <ul className="list-disc list-inside text-textDim flex flex-col gap-1">
            <li><strong className="text-accent">Left Click:</strong> Input value via prompt</li>
            <li><strong className="text-accent">Scroll Wheel:</strong> Increase/Decrease value</li>
          </ul>
        </div>

        <div className="bg-bg border border-border/50 p-3 rounded">
          <h3 className="text-white font-bold mb-2">Instruments/Samples List</h3>
          <ul className="list-disc list-inside text-textDim flex flex-col gap-1">
            <li><strong className="text-accent">Left Click:</strong> Select instrument/sample</li>
            <li><strong className="text-accent">Double Click:</strong> Rename</li>
          </ul>
        </div>

        <div className="bg-bg border border-border/50 p-3 rounded">
          <h3 className="text-white font-bold mb-2">Instrument Editor — Envelopes</h3>
          <ul className="list-disc list-inside text-textDim flex flex-col gap-1">
            <li><strong className="text-accent">Envelope tabs:</strong> Volume / Panning / Resonance — pick which envelope to edit</li>
            <li><strong className="text-accent">Shape presets:</strong> Square (square wave), Zigzag Down and Zigzag Up (staircase ramps) apply the shape to the selected envelope and turn it on</li>
            <li><strong className="text-accent">Graph click:</strong> adds a point at the clicked position (up to 12 points); Add/Del manage points</li>
            <li><strong className="text-accent">On checkbox:</strong> enables/disables the envelope; Sustain and Env.loop set sustain point and loop range</li>
          </ul>
        </div>
      </div>
    </>
  );
}
