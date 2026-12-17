import React, { useState, useEffect } from 'react';

export type MaxChannels = 4 | 6 | 8 | 12;

export interface AppConfig {
  maxChannels: MaxChannels;
  showVolumeColumn: boolean;
}

const DEFAULT_CONFIG: AppConfig = {
  maxChannels: 12,
  showVolumeColumn: true,
};

function loadConfig(): AppConfig {
  if (typeof localStorage === 'undefined') return DEFAULT_CONFIG;
  try {
    const saved = localStorage.getItem('ft2_config');
    if (saved) {
      const parsed = JSON.parse(saved);
      return {
        maxChannels: [4, 6, 8, 12].includes(parsed.maxChannels) ? parsed.maxChannels : 12,
        showVolumeColumn: typeof parsed.showVolumeColumn === 'boolean' ? parsed.showVolumeColumn : true,
      };
    }
  } catch (e) {
    // fallback
  }
  return DEFAULT_CONFIG;
}

let currentConfig: AppConfig = loadConfig();
type ConfigListener = (config: AppConfig) => void;
const listeners = new Set<ConfigListener>();

export function getConfig(): AppConfig {
  return currentConfig;
}

export function setConfig(partial: Partial<AppConfig>) {
  currentConfig = { ...currentConfig, ...partial };
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem('ft2_config', JSON.stringify(currentConfig));
    } catch (e) {
      // ignore
    }
  }
  listeners.forEach(fn => fn(currentConfig));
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
