import React, { useState, useEffect } from 'react';

export type MaxChannels = 4 | 6 | 8 | 12 | 16 | 24 | 32;
export type InterpolationType = 'none' | 'linear' | 'quadratic' | 'cubic' | 'sinc8' | 'sinc16';
export type LatencyType = 'low' | 'medium' | 'high';
export type BitDepthType = '16' | '32';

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
  midiDevices: string[];
  midiEnabled: boolean;
  recordVelocity: boolean;
  midiPolyphony: number;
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
      // Migrate the old single-device setting (midiDevice: string) into the
      // new multi-device list (up to 3 devices selected for polyphony).
      if (!Array.isArray(merged.midiDevices)) merged.midiDevices = [];
      if (
        merged.midiDevices.length === 0 &&
        typeof parsed.midiDevice === 'string' &&
        parsed.midiDevice !== '' &&
        parsed.midiDevice !== 'Default'
      ) {
        merged.midiDevices = [parsed.midiDevice];
      }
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
