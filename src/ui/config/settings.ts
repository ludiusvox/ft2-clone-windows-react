import React, { useState, useEffect } from 'react';

export type MaxChannels = 4 | 6 | 8 | 12 | 16 | 24 | 32;
export type InterpolationType = 'none' | 'linear' | 'quadratic' | 'cubic' | 'sinc8' | 'sinc16';
export type LatencyType = 'low' | 'medium' | 'high';
export type BitDepthType = '16' | '32';

// One selected MIDI input device with its own polyphony reserve (the number
// of engine channels it may occupy simultaneously).
export interface MidiDeviceEntry {
  name: string;
  polyphony: number;
}

// Coerce an arbitrary stored value into a valid polyphony count (1..32).
export function clampPolyphony(v: unknown): number {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < 1) return 8;
  return Math.min(32, n);
}

export interface AppConfig {
  maxChannels: MaxChannels;
  showVolumeColumn: boolean;
  audioDevice: string;
  sampleRate: number;
  latency: LatencyType;
  bitDepth: BitDepthType;
  interpolation: InterpolationType;
  hexLineNumbers: boolean;
  showZeroes: boolean;
  channelNumbering: boolean;
  autoSave: boolean;
  midiDevices: MidiDeviceEntry[];
  midiEnabled: boolean;
  recordVelocity: boolean;
  midiPolyphony: number; // default reserve for newly selected devices / fallback device
  preciseBpm: boolean;
  showNoteNames: boolean;
  autoAdvanceRow: boolean;
  scopeAnimations: boolean;
  ft2CompatibilityMode: boolean;
}

export const DEFAULT_CONFIG: AppConfig = {
  maxChannels: 32,
  showVolumeColumn: true,
  audioDevice: 'Default',
  sampleRate: 48000,
  latency: 'medium',
  bitDepth: '16',
  interpolation: 'sinc8',
  hexLineNumbers: true,
  showZeroes: true,
  channelNumbering: true,
  autoSave: true,
  midiDevices: [],
  midiEnabled: true,
  recordVelocity: true,
  midiPolyphony: 8,
  preciseBpm: true,
  showNoteNames: true,
  autoAdvanceRow: true,
  scopeAnimations: true,
  ft2CompatibilityMode: true,
};

export function loadConfigFromStorage(): AppConfig {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_CONFIG };
  try {
    const saved = localStorage.getItem('ft2_config');
    if (saved) {
      const parsed = JSON.parse(saved);
      const merged: AppConfig = {
        ...DEFAULT_CONFIG,
        ...parsed,
        maxChannels: [4, 6, 8, 12, 16, 24, 32].includes(parsed.maxChannels) ? parsed.maxChannels : 32,
      };
      // Migrate MIDI device settings into the per-device polyphony format:
      //  - oldest:  midiDevice: string (single device)
      //  - previous: midiDevices: string[] + one global midiPolyphony
      //  - current: midiDevices: { name, polyphony }[] — every selected
      //    device reserves its own engine channels
      const fallbackPoly = clampPolyphony(parsed.midiPolyphony);
      let devs: MidiDeviceEntry[] = [];
      if (Array.isArray(parsed.midiDevices)) {
        for (const d of parsed.midiDevices) {
          if (typeof d === 'string') {
            if (d && d !== 'Default') devs.push({ name: d, polyphony: fallbackPoly });
          } else if (
            d && typeof d === 'object' &&
            typeof (d as MidiDeviceEntry).name === 'string' &&
            (d as MidiDeviceEntry).name
          ) {
            devs.push({
              name: (d as MidiDeviceEntry).name,
              polyphony: clampPolyphony((d as MidiDeviceEntry).polyphony),
            });
          }
        }
      } else if (
        typeof parsed.midiDevice === 'string' &&
        parsed.midiDevice !== '' &&
        parsed.midiDevice !== 'Default'
      ) {
        devs = [{ name: parsed.midiDevice, polyphony: fallbackPoly }];
      }
      merged.midiDevices = devs.slice(0, 3);
      merged.midiPolyphony = fallbackPoly;
      return merged;
    }
  } catch (e) {
    // fallback
  }
  return { ...DEFAULT_CONFIG };
}

let currentConfig: AppConfig = loadConfigFromStorage();
type ConfigListener = (config: AppConfig) => void;
const listeners = new Set<ConfigListener>();

export function getConfig(): AppConfig {
  return currentConfig;
}

export function setConfig(partial: Partial<AppConfig>) {
  currentConfig = { ...currentConfig, ...partial };
  if (currentConfig.autoSave && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem('ft2_config', JSON.stringify(currentConfig));
    } catch (e) {
      // ignore
    }
  }
  listeners.forEach(fn => fn(currentConfig));
}

export function resetConfig(): AppConfig {
  currentConfig = { ...DEFAULT_CONFIG };
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem('ft2_config', JSON.stringify(currentConfig));
    } catch (e) {
      // ignore
    }
  }
  listeners.forEach(fn => fn(currentConfig));
  return currentConfig;
}

export function saveConfig(): boolean {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem('ft2_config', JSON.stringify(currentConfig));
      return true;
    } catch (e) {
      return false;
    }
  }
  return false;
}

export function useAppConfig(): [AppConfig, (partial: Partial<AppConfig>) => void] {
  const [config, setConfigState] = useState<AppConfig>(currentConfig);

  useEffect(() => {
    const listener = (newConfig: AppConfig) => setConfigState(newConfig);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return [config, setConfig];
}
