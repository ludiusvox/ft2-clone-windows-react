import React, { useState, useEffect, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';

interface VstParam {
  index: number;
  name: string;
  label: string;
  display: string;
  value: number;
}

interface VstEffect {
  index: number;
  name: string;
  vendor: string;
  product: string;
  version: number;
  path: string;
  num_params: number;
  num_inputs: number;
  num_outputs: number;
  enabled: boolean;
  params: VstParam[];
}

interface VstScanEntry {
  path: string;
  name: string;
  size: number;
  x64: boolean;
}

const CHAIN_KEY = 'vst.chain';

function loadSavedChain(): string[] {
  try {
    const raw = localStorage.getItem(CHAIN_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveSavedChain(paths: string[]) {
  try {
    localStorage.setItem(CHAIN_KEY, JSON.stringify(paths));
  } catch { /* ignore */ }
}

function fmtSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function VstFx() {
  const [scanned, setScanned] = useState<VstScanEntry[]>([]);
  const [chain, setChain] = useState<VstEffect[]>([]);
  const [customPath, setCustomPath] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setChain(await invoke<VstEffect[]>('vst_list'));
    } catch (e) {
      console.error('vst_list failed:', e);
    }
  }, []);

  // Poll the chain while this view is open so parameter values stay live.
  useEffect(() => {
    let alive = true;
    const poll = async () => {
      if (!alive) return;
      await refresh();
    };
    poll();
    const id = setInterval(poll, 500);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [refresh]);

  const doScan = useCallback(async () => {
    setBusy(true);
    setStatus(null);
    try {
      const entries = await invoke<VstScanEntry[]>('vst_scan');
      setScanned(entries);
      if (entries.length === 0) setStatus('No VST2 plugins found in the standard folders.');
    } catch (e) {
      setStatus(String(e));
    }
    setBusy(false);
  }, []);

  const doLoad = useCallback(async (path: string) => {
    setStatus(null);
    setBusy(true);
    try {
      await invoke('vst_load', { path });
      const saved = loadSavedChain();
      if (!saved.includes(path)) {
        saved.push(path);
        saveSavedChain(saved);
      }
      setCustomPath('');
      await refresh();
    } catch (e) {
      setStatus(String(e));
    }
    setBusy(false);
  }, [refresh]);

  const doUnload = useCallback(async (index: number) => {
    try {
      const eff = chain.find((c) => c.index === index);
      await invoke('vst_unload', { index });
      if (eff) saveSavedChain(loadSavedChain().filter((p) => p !== eff.path));
      await refresh();
    } catch (e) {
      setStatus(String(e));
    }
  }, [chain, refresh]);

  const doSetParam = useCallback(async (effectIndex: number, paramIndex: number, value: number) => {
    try {
      await invoke('vst_set_param', { effectIndex, paramIndex, value });
    } catch (e) {
      console.error('vst_set_param failed:', e);
    }
  }, []);

  const doSetEnabled = useCallback(async (effectIndex: number, enabled: boolean) => {
    try {
      await invoke('vst_set_enabled', { effectIndex, enabled });
      await refresh();
    } catch (e) {
      console.error('vst_set_enabled failed:', e);
    }
  }, [refresh]);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-2 bg-bg text-xs select-none">
      <div className="flex items-center gap-2 mb-2">
        <h2 className="text-text font-bold">VST FX</h2>
        <button className="modern-btn !px-2 !py-0.5" onClick={doScan} disabled={busy}>
          {busy ? 'Scanning…' : 'Scan for VST2'}
        </button>
        {status && <span className="text-fx">{status}</span>}
      </div>

      {/* Scanned plugins */}
      {scanned.length > 0 && (
        <div className="mb-3">
          <h3 className="text-[10px] text-textDim font-bold uppercase tracking-wider mb-1">Found plugins</h3>
          <div className="flex flex-col gap-1">
            {scanned.map((s) => (
              <div key={s.path} className="flex items-center gap-2 p-1 bg-panel border border-border rounded">
                <span className="font-bold text-text truncate" title={s.path}>{s.name}</span>
                <span className="text-textDim">{fmtSize(s.size)}</span>
                {!s.x64 && <span className="text-fx font-bold">32-bit — incompatible with this 64-bit host</span>}
                <span className="flex-1" />
                <button className="modern-btn !px-2 !py-0.5" disabled={!s.x64 || busy} onClick={() => doLoad(s.path)}>Load</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Custom path */}
      <div className="flex items-center gap-2 mb-3">
        <input
          className="flex-1 bg-black border border-border px-1 py-0.5 text-text placeholder:text-textDim"
          placeholder="Full path to a VST2 .dll (e.g. C:\Program Files\Common Files\VST2\ValhallaPlate_x64.dll)"
          value={customPath}
          onChange={(e) => setCustomPath(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && customPath.trim()) doLoad(customPath.trim()); }}
        />
        <button className="modern-btn !px-2 !py-0.5" disabled={!customPath.trim() || busy} onClick={() => doLoad(customPath.trim())}>Load path…</button>
      </div>

      {/* Loaded chain */}
      <h3 className="text-[10px] text-textDim font-bold uppercase tracking-wider mb-1">
        Master chain{chain.length > 0 ? ` (${chain.length})` : ''}
      </h3>
      {chain.length === 0 && (
        <div className="text-textDim mb-2">No plugins loaded. Loaded plugins process the master output and are remembered across restarts.</div>
      )}
      <div className="flex flex-col gap-2">
        {chain.map((eff) => (
          <div key={eff.index} className="p-1.5 bg-panel border border-border rounded">
            <div className="flex items-center gap-2 mb-1">
              <span className="font-bold text-accent">{eff.name}</span>
              <span className="text-textDim">
                {eff.vendor}{eff.product && eff.product !== eff.name ? ` / ${eff.product}` : ''}{eff.version ? ` v${eff.version}` : ''}
              </span>
              <span className="text-textDim">({eff.num_inputs}in/{eff.num_outputs}out, {eff.num_params} params)</span>
              <span className="flex-1" />
              <button
                className={`modern-btn !px-2 !py-0.5 ${eff.enabled ? '' : 'opacity-50'}`}
                onClick={() => doSetEnabled(eff.index, !eff.enabled)}
                title={eff.enabled ? 'Bypass this plugin' : 'Enable this plugin'}
              >
                {eff.enabled ? 'On' : 'Off'}
              </button>
              <button className="modern-btn !px-2 !py-0.5" onClick={() => doUnload(eff.index)}>Unload</button>
            </div>
            {eff.params.length === 0 && <div className="text-textDim">This plugin exposes no parameters.</div>}
            <div className="grid grid-cols-1 gap-0.5">
              {eff.params.map((p) => (
                <div key={p.index} className="flex items-center gap-2">
                  <span className="w-20 truncate text-textDim" title={p.name || p.label}>{p.name || p.label || `P${p.index}`}</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.001}
                    value={p.value}
                    onChange={(e) => doSetParam(eff.index, p.index, parseFloat(e.target.value))}
                    className="flex-1 accent-[var(--color-accent)]"
                  />
                  <span className="w-20 text-right font-mono text-textDim truncate" title={p.display}>{p.display || p.value.toFixed(3)}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3 text-[10px] text-textDim leading-tight">
        Note: some plugins (e.g. Valhalla) run in dry-passthrough mode until they are authorized with their
        license keyfile — the authorization dialog appears when the plugin first runs in a host.
      </div>
    </div>
  );
}