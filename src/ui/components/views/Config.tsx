import React, { useState } from 'react';
import { ArrowUp, ArrowDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { THEMES, applyTheme, getCurrentTheme } from '../../theme/themes';
import { useAppConfig } from '../../config/settings';

export function Config() {
  const [tab, setTab] = useState<'audio' | 'layout' | 'misc' | 'midi'>('audio');
  const [currentTheme, setCurrentTheme] = useState(() => getCurrentTheme());
  const [config, setAppConfig] = useAppConfig();

  const handleThemeChange = (themeName: string) => {
    setCurrentTheme(themeName);
    applyTheme(themeName);
  };

  const renderSidebar = () => (
    <div className="w-32 flex flex-col gap-1 p-2 bg-panel border-r border-border h-full">
      <h3 className="text-text font-bold mb-2">Configuration:</h3>

      <label className="flex items-center gap-2 cursor-pointer hover:text-white">
        <input type="radio" name="cfg-tab" className="accent-accent" checked={tab === 'audio'} onChange={() => setTab('audio')} /> Audio
      </label>
      <label className="flex items-center gap-2 cursor-pointer hover:text-white">
        <input type="radio" name="cfg-tab" className="accent-accent" checked={tab === 'layout'} onChange={() => setTab('layout')} /> Layout
      </label>
      <label className="flex items-center gap-2 cursor-pointer hover:text-white">
        <input type="radio" name="cfg-tab" className="accent-accent" checked={tab === 'misc'} onChange={() => setTab('misc')} /> Miscellaneous
      </label>
      <label className="flex items-center gap-2 cursor-pointer hover:text-white mb-4">
        <input type="radio" name="cfg-tab" className="accent-accent" checked={tab === 'midi'} onChange={() => setTab('midi')} /> MIDI input
      </label>

      <label className="flex items-center gap-2 cursor-pointer hover:text-white mb-2">
        <input type="checkbox" className="accent-accent" defaultChecked /> Auto save
      </label>

      <button className="modern-btn mb-1">Reset config</button>
      <button className="modern-btn mb-1">Load config</button>
      <button className="modern-btn mb-1">Save config</button>

      <button className="modern-btn mt-auto">Exit</button>
    </div>
  );

  const renderAudio = () => (
    <div className="flex-1 flex p-2 gap-2 h-full text-xs">
      <div className="flex-[3] flex flex-col gap-2">
        <div className="flex-1 modern-panel flex flex-col p-2">
          <h3 className="font-bold mb-1">Audio output devices:</h3>
          <div className="flex-1 bg-black border border-border flex">
            <div className="flex-1 flex flex-col text-textDim p-1 overflow-hidden">
               <div className="bg-textDim text-black px-1 font-bold">(Default Audio Device)</div>
               <div className="px-1 truncate">CABLE In 16ch (VB-Audio Virtual Cable)</div>
               <div className="px-1 truncate">2 - INSIGNIA-TV (AMD High Definition Audi...)</div>
            </div>
            <div className="w-6 bg-panel border-l border-border flex flex-col">
              <button className="hover:text-white py-1 flex justify-center"><ArrowUp size={12}/></button>
              <div className="flex-1 bg-bg border-y border-border mx-1"><div className="bg-accent/40 w-full h-8 mt-1 rounded-sm"></div></div>
              <button className="hover:text-white py-1 flex justify-center"><ArrowDown size={12}/></button>
            </div>
          </div>
        </div>
        <div className="flex-1 modern-panel flex flex-col p-2">
          <h3 className="font-bold mb-1">Audio input devices (sampling):</h3>
          <div className="flex-1 bg-black border border-border flex">
            <div className="flex-1 flex flex-col text-textDim p-1 overflow-hidden">
               <div className="bg-textDim text-black px-1 font-bold">(Default Audio Device)</div>
               <div className="px-1 truncate">Microphone (HD Pro Webcam C920)</div>
            </div>
            <div className="w-6 bg-panel border-l border-border flex flex-col">
              <button className="hover:text-white py-1 flex justify-center"><ArrowUp size={12}/></button>
              <div className="flex-1 bg-bg border-y border-border mx-1"><div className="bg-accent/40 w-full h-8 mt-1 rounded-sm"></div></div>
              <button className="hover:text-white py-1 flex justify-center"><ArrowDown size={12}/></button>
            </div>
          </div>
          <div className="flex gap-4 mt-2">
            <span className="font-bold">Input rate:</span>
            <label className="flex items-center gap-1"><input type="radio" name="in-rate" className="accent-accent" defaultChecked /> 44.1kHz</label>
            <label className="flex items-center gap-1"><input type="radio" name="in-rate" className="accent-accent" /> 48.0kHz</label>
            <label className="flex items-center gap-1"><input type="radio" name="in-rate" className="accent-accent" /> 96.0kHz</label>
          </div>
        </div>
      </div>

      <div className="flex-[2] flex flex-col gap-2">
        <div className="modern-panel p-2 flex flex-col gap-1">
          <label className="flex items-center gap-2"><input type="radio" name="latency" className="accent-accent" /> Smaller latency</label>
          <label className="flex items-center gap-2"><input type="radio" name="latency" className="accent-accent" defaultChecked /> Medium latency</label>
          <label className="flex items-center gap-2"><input type="radio" name="latency" className="accent-accent" /> Bigger latency</label>
        </div>
        <div className="modern-panel p-2">
          <h3 className="font-bold mb-1">Audio bit depth:</h3>
          <div className="flex gap-4">
            <label className="flex items-center gap-1"><input type="radio" name="depth" className="accent-accent" defaultChecked /> 16-bit</label>
            <label className="flex items-center gap-1"><input type="radio" name="depth" className="accent-accent" /> 32-bit</label>
          </div>
        </div>
        <div className="modern-panel p-2 flex-1 flex flex-col gap-1">
          <label className="flex items-center gap-2"><input type="radio" name="interp" className="accent-accent" /> No interpolation</label>
          <label className="flex items-center gap-2"><input type="radio" name="interp" className="accent-accent" /> Linear (FT2)</label>
          <label className="flex items-center gap-2"><input type="radio" name="interp" className="accent-accent" /> Quadratic spline</label>
          <label className="flex items-center gap-2"><input type="radio" name="interp" className="accent-accent" /> Cubic spline</label>
          <label className="flex items-center gap-2"><input type="radio" name="interp" className="accent-accent" defaultChecked /> Sinc (8 point)</label>
          <label className="flex items-center gap-2"><input type="radio" name="interp" className="accent-accent" /> Sinc (16 point)</label>
          <label className="flex items-center gap-2 mt-auto"><input type="checkbox" className="accent-accent" /> More precise BPM</label>
        </div>
      </div>

      <div className="flex-[2] flex flex-col gap-2">
        <div className="modern-panel p-2 flex flex-col gap-1">
          <h3 className="font-bold mb-1">Audio output rate:</h3>
          <label className="flex items-center gap-2"><input type="radio" name="out-rate" className="accent-accent" /> 44100Hz</label>
          <label className="flex items-center gap-2"><input type="radio" name="out-rate" className="accent-accent" defaultChecked /> 48000Hz</label>
          <label className="flex items-center gap-2"><input type="radio" name="out-rate" className="accent-accent" /> 96000Hz</label>
        </div>
        <div className="modern-panel p-2 flex flex-col gap-1">
          <h3 className="font-bold mb-1">Frequency slides:</h3>
          <label className="flex items-center gap-2"><input type="radio" name="freq-slide" className="accent-accent" /> Amiga</label>
          <label className="flex items-center gap-2"><input type="radio" name="freq-slide" className="accent-accent" defaultChecked /> Linear (default)</label>
        </div>
        <div className="modern-panel p-2 flex-1 flex flex-col gap-1">
          <div className="flex justify-between items-center mb-1">
            <span className="font-bold">Amplification:</span>
            <span>10x</span>
          </div>
          <div className="flex items-center gap-1 w-full">
             <button className="modern-btn !px-1 !py-0 h-4"><ChevronLeft size={10}/></button>
             <div className="flex-1 h-3 bg-black border border-border"><div className="h-full w-1/4 bg-accent/50"></div></div>
             <button className="modern-btn !px-1 !py-0 h-4"><ChevronRight size={10}/></button>
          </div>
          <div className="flex justify-between items-center mt-2 mb-1">
            <span className="font-bold">Master vol.:</span>
            <span>256</span>
          </div>
          <div className="flex items-center gap-1 w-full">
             <button className="modern-btn !px-1 !py-0 h-4"><ChevronLeft size={10}/></button>
             <div className="flex-1 h-3 bg-black border border-border"><div className="h-full w-full bg-accent/50"></div></div>
             <button className="modern-btn !px-1 !py-0 h-4"><ChevronRight size={10}/></button>
          </div>
          <label className="flex items-center gap-2 mt-auto"><input type="checkbox" className="accent-accent" defaultChecked /> Volume ramping</label>
        </div>
      </div>
    </div>
  );

  const renderLayout = () => (
    <div className="flex-1 flex p-2 gap-2 h-full text-xs">
      <div className="flex-[2] modern-panel p-2 flex flex-col gap-1">
         <h3 className="font-bold mb-2">Pattern layout:</h3>
         <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" /> Pattern stretch</label>
         <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" defaultChecked /> Hex line numbers</label>
         <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" defaultChecked /> Accidential</label>
         <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" /> Show zeroes</label>
         <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" defaultChecked /> Framework</label>
         <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" defaultChecked /> Line number colors</label>
         <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" defaultChecked /> Channel numbering</label>

         <div className="mt-auto border-t border-border pt-2 grid grid-cols-2 gap-2 relative">
            <input type="checkbox" className="accent-accent absolute right-0 top-2" defaultChecked />
            <div className="col-span-2 font-bold mb-1">Mouse shape:</div>
            <label className="flex items-center gap-1"><input type="radio" name="m-shape" className="accent-accent" defaultChecked /> Nice</label>
            <label className="flex items-center gap-1"><input type="radio" name="m-shape" className="accent-accent" /> Ugly</label>
            <label className="flex items-center gap-1"><input type="radio" name="m-shape" className="accent-accent" /> Awful</label>
            <label className="flex items-center gap-1"><input type="radio" name="m-shape" className="accent-accent" /> Usable</label>

            <div className="col-span-2 font-bold mt-1 mb-1">Mouse busy shape:</div>
            <label className="flex items-center gap-1"><input type="radio" name="m-busy" className="accent-accent" /> Vogue</label>
            <label className="flex items-center gap-1"><input type="radio" name="m-busy" className="accent-accent" defaultChecked /> Mr. H</label>
         </div>
      </div>

      <div className="flex-[2] flex flex-col gap-2">
         <div className="flex-1 modern-panel p-2 flex flex-col gap-1">
            <h3 className="font-bold mb-1">Pattern modes:</h3>
            <label className="flex items-center gap-2 mb-2 cursor-pointer hover:text-white">
              <input
                type="checkbox"
                className="accent-accent"
                checked={config.showVolumeColumn}
                onChange={(e) => setAppConfig({ showVolumeColumn: e.target.checked })}
              /> Show volume column
            </label>
            <h3 className="font-bold mb-1">Maximum visible chn.:</h3>
            {([4, 6, 8, 12] as const).map(ch => (
              <label key={ch} className="flex items-center gap-2 cursor-pointer hover:text-white">
                <input
                  type="radio"
                  name="max-ch"
                  className="accent-accent"
                  checked={config.maxChannels === ch}
                  onChange={() => setAppConfig({ maxChannels: ch })}
                /> {ch} channels
              </label>
            ))}
         </div>
         <div className="modern-panel p-2 flex flex-col gap-1">
            <h3 className="font-bold mb-1">Pattern font:</h3>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center gap-1"><input type="radio" name="p-font" className="accent-accent" defaultChecked /> Capitals</label>
              <label className="flex items-center gap-1"><input type="radio" name="p-font" className="accent-accent" /> Lower-c.</label>
              <label className="flex items-center gap-1"><input type="radio" name="p-font" className="accent-accent" /> Future</label>
              <label className="flex items-center gap-1"><input type="radio" name="p-font" className="accent-accent" /> Bold</label>
            </div>
         </div>
         <div className="modern-panel p-2 flex flex-col gap-1">
            <div className="flex gap-4 items-center">
              <h3 className="font-bold">Scopes:</h3>
              <label className="flex items-center gap-1"><input type="radio" name="p-scope" className="accent-accent" /> FT2</label>
              <label className="flex items-center gap-1"><input type="radio" name="p-scope" className="accent-accent" defaultChecked /> Lined</label>
            </div>
            <label className="flex items-center gap-2 mt-1"><input type="checkbox" className="accent-accent" /> Software mouse</label>
         </div>
      </div>

      <div className="flex-[3] flex flex-col gap-2">
        <div className="modern-panel p-2 flex gap-4">
           <div className="flex flex-col gap-1">
             <label className="flex items-center gap-2"><input type="radio" name="p-color" className="accent-accent" defaultChecked /> Pattern text</label>
             <label className="flex items-center gap-2"><input type="radio" name="p-color" className="accent-accent" /> Block mark</label>
             <label className="flex items-center gap-2"><input type="radio" name="p-color" className="accent-accent" /> Text on block</label>
             <label className="flex items-center gap-2"><input type="radio" name="p-color" className="accent-accent" /> Mouse</label>
             <label className="flex items-center gap-2"><input type="radio" name="p-color" className="accent-accent" /> Desktop</label>
             <label className="flex items-center gap-2"><input type="radio" name="p-color" className="accent-accent" /> Buttons</label>
           </div>
           <div className="flex-1 flex flex-col gap-1">
              <div className="flex justify-between items-center mb-1"><span className="font-bold">Palette:</span> <span>7D92AA</span></div>
              <div className="flex items-center gap-2 w-full"><span className="w-2 text-textDim">R</span><button className="modern-btn !px-1 !py-0 h-4"><ChevronLeft size={10}/></button><div className="flex-1 h-3 bg-black border border-border"><div className="h-full w-[49%] bg-accent/50"></div></div><button className="modern-btn !px-1 !py-0 h-4"><ChevronRight size={10}/></button></div>
              <div className="flex items-center gap-2 w-full"><span className="w-2 text-textDim">G</span><button className="modern-btn !px-1 !py-0 h-4"><ChevronLeft size={10}/></button><div className="flex-1 h-3 bg-black border border-border"><div className="h-full w-[57%] bg-accent/50"></div></div><button className="modern-btn !px-1 !py-0 h-4"><ChevronRight size={10}/></button></div>
              <div className="flex items-center gap-2 w-full"><span className="w-2 text-textDim">B</span><button className="modern-btn !px-1 !py-0 h-4"><ChevronLeft size={10}/></button><div className="flex-1 h-3 bg-black border border-border"><div className="h-full w-[66%] bg-accent/50"></div></div><button className="modern-btn !px-1 !py-0 h-4"><ChevronRight size={10}/></button></div>
              <div className="mt-2 text-textDim">Contrast:</div>
              <div className="flex items-center gap-1 w-full"><button className="modern-btn !px-1 !py-0 h-4"><ChevronLeft size={10}/></button><div className="flex-1 h-3 bg-black border border-border"><div className="h-full w-[15%] bg-accent/50"></div></div><button className="modern-btn !px-1 !py-0 h-4"><ChevronRight size={10}/></button></div>
           </div>
        </div>
        <div className="flex-1 modern-panel p-2 grid grid-cols-2 gap-x-2 gap-y-1 content-start overflow-y-auto">
           {Object.keys(THEMES).map(themeName => (
             <label key={themeName} className="flex items-center gap-2 cursor-pointer hover:text-white">
               <input
                 type="radio"
                 name="p-theme"
                 className="accent-accent"
                 checked={currentTheme === themeName}
                 onChange={() => handleThemeChange(themeName)}
               />
               {themeName}
             </label>
           ))}
        </div>
      </div>
    </div>
  );

  const renderMisc = () => (
    <div className="flex-1 flex p-2 gap-2 h-full text-xs">
      {/* Column 1: Sorting, Window Size, Video */}
      <div className="flex-[2] flex flex-col gap-2">
        <div className="modern-panel p-2 flex flex-col gap-1">
          <h3 className="font-bold mb-1">Dir. sorting pri.:</h3>
          <label className="flex items-center gap-2"><input type="radio" name="sort-pri" className="accent-accent" defaultChecked /> Extension</label>
          <label className="flex items-center gap-2"><input type="radio" name="sort-pri" className="accent-accent" /> Filename</label>
        </div>
        <div className="modern-panel p-2 flex flex-col gap-1">
          <h3 className="font-bold mb-1">Window size:</h3>
          <label className="flex items-center gap-2"><input type="radio" name="win-size" className="accent-accent" defaultChecked /> Auto fit</label>
          <div className="grid grid-cols-2 gap-1 mt-1">
            <label className="flex items-center gap-1"><input type="radio" name="win-size" className="accent-accent" /> 1x</label>
            <label className="flex items-center gap-1"><input type="radio" name="win-size" className="accent-accent" /> 3x</label>
            <label className="flex items-center gap-1"><input type="radio" name="win-size" className="accent-accent" /> 2x</label>
            <label className="flex items-center gap-1"><input type="radio" name="win-size" className="accent-accent" /> 4x</label>
          </div>
        </div>
        <div className="modern-panel p-2 flex-1 flex flex-col gap-1">
          <h3 className="font-bold mb-1">Video settings:</h3>
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" /> VSync off</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" /> Fullscreen</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" /> Stretched</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" /> Pixel filter</label>
        </div>
      </div>

      {/* Column 2: Buffer settings & Rec/Edit/Play */}
      <div className="flex-[3] flex flex-col gap-2">
        <div className="modern-panel p-2 flex flex-col gap-1">
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" defaultChecked /> Sample "cut to buffer"</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" defaultChecked /> Pattern "cut to buffer"</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" defaultChecked /> Kill voices at music stop</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" defaultChecked /> File-overwrite warning</label>
        </div>
        <div className="modern-panel p-2 flex-1 flex flex-col gap-1">
          <h3 className="font-bold mb-1">Rec./Edit/Play:</h3>
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" /> Multichannel record</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" defaultChecked /> Multichannel "key jazz"</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" /> Multichannel edit</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" defaultChecked /> Record key-off notes</label>

          <div className="flex items-center justify-between my-1">
            <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" defaultChecked /> Quantization</label>
            <div className="flex items-center gap-2 font-mono">
              <span>1/16</span>
              <div className="flex flex-col"><button className="hover:text-white"><ArrowUp size={10}/></button><button className="hover:text-white"><ArrowDown size={10}/></button></div>
            </div>
          </div>

          <label className="flex items-start gap-2 mt-1"><input type="checkbox" className="accent-accent mt-0.5" /> <span>Change pattern length when inserting/deleting line.</span></label>
          <label className="flex items-center gap-2 mt-auto"><input type="checkbox" className="accent-accent" /> Original FT2 pattern layout</label>
        </div>
      </div>

      {/* Column 3: Default Directories & MIDI */}
      <div className="flex-[3] flex flex-col gap-2">
        <div className="modern-panel p-2 flex flex-col gap-1">
          <h3 className="font-bold mb-1">Default directories:</h3>
          {['Modules', 'Instruments', 'Samples', 'Patterns', 'Tracks'].map(dir => (
            <div key={dir} className="flex items-center gap-2">
              <span className="w-20 text-textDim">{dir}</span>
              <input type="text" className="flex-1 bg-black border border-border px-1.5 py-0.5 rounded text-text font-mono text-xs focus:border-accent outline-none" />
            </div>
          ))}
        </div>
        <div className="modern-panel p-2 flex-1 flex flex-col gap-1">
          <label className="flex items-center gap-2 mb-1"><input type="checkbox" className="accent-accent" defaultChecked /> Enable MIDI</label>
          <div className="flex justify-between items-center">
            <span className="text-textDim">Record MIDI chn. (<label className="inline-flex items-center gap-1 cursor-pointer"><input type="checkbox" className="accent-accent" defaultChecked /> all</label>)</span>
            <div className="flex items-center gap-1 font-mono">
              <span>01</span>
              <div className="flex flex-col"><button className="hover:text-white"><ArrowUp size={10}/></button><button className="hover:text-white"><ArrowDown size={10}/></button></div>
            </div>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-textDim">Record transpose</span>
            <div className="flex items-center gap-1 font-mono">
              <span>0</span>
              <div className="flex flex-col"><button className="hover:text-white"><ArrowUp size={10}/></button><button className="hover:text-white"><ArrowDown size={10}/></button></div>
            </div>
          </div>
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" defaultChecked /> Record velocity</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" /> Record aftertouch</label>

          <div className="flex justify-between items-center mt-auto mb-1">
            <span className="text-textDim">Vel./A.t. senstvty.</span>
            <span className="font-mono">100%</span>
          </div>
          <div className="flex items-center gap-1 w-full">
             <button className="modern-btn !px-1 !py-0 h-4"><ChevronLeft size={10}/></button>
             <div className="flex-1 h-3 bg-black border border-border"><div className="h-full w-full bg-accent/50"></div></div>
             <button className="modern-btn !px-1 !py-0 h-4"><ChevronRight size={10}/></button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex-1 flex bg-bg overflow-hidden border-b border-border text-text select-none">
      {renderSidebar()}
      {tab === 'audio' && renderAudio()}
      {tab === 'layout' && renderLayout()}
      {tab === 'misc' && renderMisc()}
      {tab === 'midi' && (
         <div className="flex-1 flex items-center justify-center text-textDim font-mono">
            MIDI configuration not implemented in this demo.
         </div>
      )}
    </div>
  );
}
