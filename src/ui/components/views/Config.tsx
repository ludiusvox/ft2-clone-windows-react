import React, { useState, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { THEMES, applyTheme, getCurrentTheme } from '../../theme/themes';
import { toggleFullscreen } from '../../utils/fullscreen';
import {
  useAppConfig,
  resetConfig,
  saveConfig,
  loadConfigFromStorage,
  clampPolyphony,
  MidiDeviceEntry,
  InterpolationType,
  LatencyType,
  BitDepthType
} from '../../config/settings';

const INTERPOLATION_MAP: Record<InterpolationType, number> = {
  none: 0,
  sinc8: 1,
  linear: 2,
  sinc16: 3,
  cubic: 4,
  quadratic: 5,
};

export function Config() {
  const [tab, setTab] = useState<'audio' | 'layout' | 'misc' | 'midi'>('audio');
  const [currentTheme, setCurrentTheme] = useState(() => getCurrentTheme());
  const [config, setAppConfig] = useAppConfig();
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [audioDevices, setAudioDevices] = useState<string[]>([]);
  const [midiDevices, setMidiDevices] = useState<string[]>([]);

  useEffect(() => {
    invoke<string[]>('get_audio_devices')
      .then(devs => setAudioDevices(devs))
      .catch(() => setAudioDevices(['Default System Audio']));
  }, []);

  // Poll the MIDI input device list while Config is open: a device powered on
  // after app start (hot-plug) shows up here within a couple of seconds, and
  // its name appears next to the polyphony control once selected.
  useEffect(() => {
    let alive = true;
    const poll = () => {
      invoke<string[]>('get_midi_input_devices')
        .then(devs => {
          if (!alive) return;
          setMidiDevices(prev =>
            prev.length === devs.length && prev.every((d, i) => d === devs[i]) ? prev : devs
          );
        })
        .catch(() => {});
    };
    poll();
    const id = setInterval(poll, 2000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  const showStatus = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 3000);
  };

  const handleThemeChange = (themeName: string) => {
    setCurrentTheme(themeName);
    applyTheme(themeName);
  };

  const handleInterpolationChange = (interp: InterpolationType) => {
    setAppConfig({ interpolation: interp });
    invoke('set_interpolation', { interpolationType: INTERPOLATION_MAP[interp] }).catch(err => {
      console.warn('Failed to set interpolation:', err);
    });
  };

  const handleReset = () => {
    resetConfig();
    showStatus('Config reset to factory defaults.');
  };

  const handleLoad = () => {
    const loaded = loadConfigFromStorage();
    setAppConfig(loaded);
    showStatus('Config reloaded from storage.');
  };

  const handleSave = () => {
    if (saveConfig()) {
      showStatus('Config saved successfully.');
    } else {
      showStatus('Failed to save config.');
    }
  };

  // Up to three MIDI devices can be selected; each selected device reserves
  // its own engine channels (its own polyphony). Clicking a selected device
  // removes it again.
  const midiEntries: MidiDeviceEntry[] = Array.isArray(config.midiDevices) ? config.midiDevices : [];

  const toggleMidiDevice = (dev: string) => {
    if (midiEntries.some(e => e.name === dev)) {
      setAppConfig({ midiDevices: midiEntries.filter(e => e.name !== dev) });
    } else if (midiEntries.length >= 3) {
      showStatus('Maximum of 3 MIDI devices — deselect one first.');
    } else {
      // Newly selected devices start with the default polyphony count
      setAppConfig({ midiDevices: [...midiEntries, { name: dev, polyphony: clampPolyphony(config.midiPolyphony) }] });
    }
  };

  const setDevicePolyphony = (dev: string, poly: number) => {
    setAppConfig({
      midiDevices: midiEntries.map(e => (e.name === dev ? { ...e, polyphony: clampPolyphony(poly) } : e)),
    });
  };

  const renderSidebar = () => (
    <div className="w-36 flex flex-col gap-1 p-2 bg-panel border-r border-border h-full text-xs select-none shrink-0">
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

      <label className="flex items-center gap-2 cursor-pointer hover:text-white mb-3">
        <input
          type="checkbox"
          className="accent-accent"
          checked={config.autoSave}
          onChange={(e) => setAppConfig({ autoSave: e.target.checked })}
        /> Auto save
      </label>

      <button className="modern-btn mb-1" onClick={handleReset}>Reset config</button>
      <button className="modern-btn mb-1" onClick={handleLoad}>Load config</button>
      <button className="modern-btn mb-1" onClick={handleSave}>Save config</button>

      {statusMsg && (
        <div className="mt-2 p-1.5 bg-accent/20 border border-accent rounded text-[10px] text-accent font-medium leading-tight text-center">
          {statusMsg}
        </div>
      )}
    </div>
  );

  const renderAudio = () => (
    <div className="flex-1 flex p-2 gap-2 h-full text-xs overflow-y-auto">
      <div className="flex-[3] flex flex-col gap-2">
        <div className="flex-1 modern-panel flex flex-col p-2 min-h-[140px]">
          <h3 className="font-bold mb-1">Audio output devices:</h3>
          <div className="flex-1 bg-black border border-border flex flex-col overflow-y-auto p-1 font-mono">
            <div
              className={`px-1 py-0.5 cursor-pointer rounded ${config.audioDevice === 'Default' ? 'bg-accent/40 text-text font-bold' : 'text-textDim hover:text-white'}`}
              onClick={() => setAppConfig({ audioDevice: 'Default' })}
            >
              (Default Audio Device)
            </div>
            {audioDevices.map((dev, i) => (
              <div
                key={i}
                className={`px-1 py-0.5 cursor-pointer rounded truncate ${config.audioDevice === dev ? 'bg-accent/40 text-text font-bold' : 'text-textDim hover:text-white'}`}
                onClick={() => setAppConfig({ audioDevice: dev })}
              >
                {dev}
              </div>
            ))}
          </div>
        </div>

        <div className="modern-panel flex flex-col p-2">
          <h3 className="font-bold mb-1">Audio output rate:</h3>
          <div className="flex gap-4">
            {([44100, 48000, 96000] as const).map(rate => (
              <label key={rate} className="flex items-center gap-1 cursor-pointer hover:text-white">
                <input
                  type="radio"
                  name="out-rate"
                  className="accent-accent"
                  checked={config.sampleRate === rate}
                  onChange={() => setAppConfig({ sampleRate: rate })}
                /> {rate}Hz
              </label>
            ))}
          </div>
        </div>
      </div>

      <div className="flex-[2] flex flex-col gap-2">
        <div className="modern-panel p-2 flex flex-col gap-1">
          <h3 className="font-bold mb-1">Audio latency:</h3>
          {(['low', 'medium', 'high'] as LatencyType[]).map(l => (
            <label key={l} className="flex items-center gap-2 cursor-pointer capitalize hover:text-white">
              <input
                type="radio"
                name="latency"
                className="accent-accent"
                checked={config.latency === l}
                onChange={() => setAppConfig({ latency: l })}
              />
              {l === 'low' ? 'Low (256 samples)' : l === 'medium' ? 'Medium (512 samples)' : 'High (1024 samples)'}
            </label>
          ))}
        </div>

        <div className="modern-panel p-2">
          <h3 className="font-bold mb-1">Audio bit depth:</h3>
          <div className="flex gap-4">
            {(['16', '32'] as BitDepthType[]).map(d => (
              <label key={d} className="flex items-center gap-1 cursor-pointer hover:text-white">
                <input
                  type="radio"
                  name="depth"
                  className="accent-accent"
                  checked={config.bitDepth === d}
                  onChange={() => setAppConfig({ bitDepth: d })}
                />
                {d === '16' ? '16-bit integer' : '32-bit float'}
              </label>
            ))}
          </div>
        </div>

        <div className="modern-panel p-2 flex-1 flex flex-col gap-1">
          <h3 className="font-bold mb-1">Interpolation algorithm:</h3>
          {[
            { id: 'none', label: 'No interpolation' },
            { id: 'linear', label: 'Linear (FT2)' },
            { id: 'quadratic', label: 'Quadratic spline' },
            { id: 'cubic', label: 'Cubic spline' },
            { id: 'sinc8', label: 'Sinc (8 point)' },
            { id: 'sinc16', label: 'Sinc (16 point)' },
          ].map(item => (
            <label key={item.id} className="flex items-center gap-2 cursor-pointer hover:text-white">
              <input
                type="radio"
                name="interp"
                className="accent-accent"
                checked={config.interpolation === item.id}
                onChange={() => handleInterpolationChange(item.id as InterpolationType)}
              />
              {item.label}
            </label>
          ))}
        </div>
      </div>
    </div>
  );

  const renderLayout = () => (
    <div className="flex-1 flex p-2 gap-2 h-full text-xs overflow-y-auto">
      <div className="flex-[2] modern-panel p-2 flex flex-col gap-1">
        <h3 className="font-bold mb-2">Pattern layout:</h3>
        <label className="flex items-center gap-2 cursor-pointer hover:text-white">
          <input
            type="checkbox"
            className="accent-accent"
            checked={config.hexLineNumbers}
            onChange={(e) => setAppConfig({ hexLineNumbers: e.target.checked })}
          /> Hex line numbers
        </label>
        <label className="flex items-center gap-2 cursor-pointer hover:text-white">
          <input
            type="checkbox"
            className="accent-accent"
            checked={config.showZeroes}
            onChange={(e) => setAppConfig({ showZeroes: e.target.checked })}
          /> Show zeroes
        </label>
        <label className="flex items-center gap-2 cursor-pointer hover:text-white">
          <input
            type="checkbox"
            className="accent-accent"
            checked={config.channelNumbering}
            onChange={(e) => setAppConfig({ channelNumbering: e.target.checked })}
          /> Channel numbering
        </label>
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
          {([4, 6, 8, 12, 16, 24, 32] as const).map(ch => (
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
      </div>

      <div className="flex-[3] flex flex-col gap-2">
        <div className="flex-1 modern-panel p-2 grid grid-cols-2 gap-x-2 gap-y-1 content-start overflow-y-auto">
          <h3 className="col-span-2 font-bold mb-1">Color Theme:</h3>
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
    <div className="flex-1 flex p-2 gap-2 h-full text-xs overflow-y-auto">
      <div className="flex-1 modern-panel p-3 flex flex-col gap-2">
        <h3 className="font-bold mb-1">Replayer & Engine Options:</h3>
        <label className="flex items-center gap-2 cursor-pointer hover:text-white">
          <input
            type="checkbox"
            className="accent-accent"
            checked={config.preciseBpm}
            onChange={(e) => setAppConfig({ preciseBpm: e.target.checked })}
          /> Precise BPM calculations (FT2 timing accuracy)
        </label>
        <label className="flex items-center gap-2 cursor-pointer hover:text-white">
          <input
            type="checkbox"
            className="accent-accent"
            checked={config.ft2CompatibilityMode}
            onChange={(e) => setAppConfig({ ft2CompatibilityMode: e.target.checked })}
          /> FT2 replayer compatibility mode
        </label>
        <label className="flex items-center gap-2 cursor-pointer hover:text-white">
          <input
            type="checkbox"
            className="accent-accent"
            checked={config.autoAdvanceRow}
            onChange={(e) => setAppConfig({ autoAdvanceRow: e.target.checked })}
          /> Auto advance row on note entry
        </label>
      </div>

      <div className="flex-1 modern-panel p-3 flex flex-col gap-2">
        <h3 className="font-bold mb-1">Visuals & Keyboard:</h3>
        <label className="flex items-center gap-2 cursor-pointer hover:text-white">
          <input
            type="checkbox"
            className="accent-accent"
            checked={config.showNoteNames}
            onChange={(e) => setAppConfig({ showNoteNames: e.target.checked })}
          /> Show note names on virtual piano
        </label>
        <label className="flex items-center gap-2 cursor-pointer hover:text-white">
          <input
            type="checkbox"
            className="accent-accent"
            checked={config.scopeAnimations}
            onChange={(e) => setAppConfig({ scopeAnimations: e.target.checked })}
          /> Render animated oscilloscope scopes
        </label>
        <button
          className="modern-btn mt-2 py-1 flex items-center justify-center gap-2"
          onClick={() => toggleFullscreen()}
        >
          Toggle Fullscreen Mode (Alt+Enter)
        </button>
      </div>
    </div>
  );

  const renderMidi = () => (
    <div className="flex-1 flex p-2 gap-2 h-full text-xs overflow-y-auto">
      <div className="flex-1 modern-panel p-3 flex flex-col gap-2">
        <h3 className="font-bold mb-1">
          MIDI Input Devices: <span className="text-textDim font-normal">(select up to 3 — each device reserves its own channels)</span>
        </h3>
        <div className="flex-1 bg-black border border-border flex flex-col overflow-y-auto p-1 font-mono min-h-[100px]">
          {midiDevices.length === 0 && (
            <div className="px-1 py-0.5 text-textDim">(no MIDI input devices detected)</div>
          )}
          {midiDevices.map(dev => {
            const entry = midiEntries.find(e => e.name === dev);
            const selected = entry !== undefined;
            const slot = midiEntries.findIndex(e => e.name === dev);
            return (
              <div
                key={dev}
                className={`px-1 py-0.5 cursor-pointer rounded truncate flex items-center gap-1.5 ${selected ? 'bg-accent/40 text-text font-bold' : 'text-textDim hover:text-white'}`}
                onClick={() => toggleMidiDevice(dev)}
                title={selected ? 'Click to remove from polyphony pools' : 'Click to add a polyphony pool for this device'}
              >
                <span className="w-3 text-center shrink-0">{selected ? slot + 1 : ''}</span>
                <span className="truncate flex-1">{dev}</span>
                {selected && (
                  <span className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button
                      className="modern-btn !px-1.5 !py-0 text-[10px]"
                      onClick={() => setDevicePolyphony(dev, entry.polyphony - 1)}
                      title="Fewer reserved engine channels for this device"
                    >-</button>
                    <span
                      className="font-mono w-6 text-center"
                      title="Polyphony reserve: simultaneous engine channels this device may occupy"
                    >{entry.polyphony}</span>
                    <button
                      className="modern-btn !px-1.5 !py-0 text-[10px]"
                      onClick={() => setDevicePolyphony(dev, entry.polyphony + 1)}
                      title="More reserved engine channels for this device"
                    >+</button>
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <div className="flex items-center gap-1.5 mt-1 flex-wrap">
          <span className="text-textDim shrink-0">Polyphony devices:</span>
          {midiEntries.length === 0 && (
            <span className="text-textDim italic">(none selected — first available device is used)</span>
          )}
          {midiEntries.map(entry => {
            const live = midiDevices.includes(entry.name);
            return (
              <span
                key={entry.name}
                className={`px-1.5 py-0.5 rounded border text-[10px] font-mono ${live ? 'border-accent text-accent' : 'border-border text-textDim line-through'}`}
                title={live ? 'Device detected' : 'Device not detected — power it on and its name appears here'}
              >
                {entry.name}
              </span>
            );
          })}
        </div>
        <div className="flex flex-col gap-1 mt-2">
          <label className="flex items-center gap-2 cursor-pointer hover:text-white">
            <input
              type="checkbox"
              className="accent-accent"
              checked={config.midiEnabled}
              onChange={(e) => setAppConfig({ midiEnabled: e.target.checked })}
            /> Enable MIDI Recording
          </label>
          <label className="flex items-center gap-2 cursor-pointer hover:text-white">
            <input
              type="checkbox"
              className="accent-accent"
              checked={config.recordVelocity}
              onChange={(e) => setAppConfig({ recordVelocity: e.target.checked })}
            /> Record Key Velocity
          </label>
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
      {tab === 'midi' && renderMidi()}
    </div>
  );
}
