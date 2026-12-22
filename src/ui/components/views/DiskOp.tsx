import React, { useState, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { ModuleInfo } from '../../App';
import {
  Folder,
  FileMusic,
  FileAudio,
  File,
  ArrowUp,
  RefreshCw,
  Home,
  HardDrive,
  FolderPlus,
  Trash2,
  Edit3,
  CornerLeftUp,
  Check,
  X,
  Play,
  Save,
} from 'lucide-react';

interface Props {
  onModuleLoaded?: (info: ModuleInfo) => void;
  onVxmLoaded?: (tb808Json: string | null) => void;
  defaultSaveName?: string;
}

interface FileEntry {
  name: string;
  path: string;
  is_dir: boolean;
  size: number;
}

interface DirectoryResult {
  current_path: string;
  parent_path: string | null;
  entries: FileEntry[];
}

interface VxmSaveSummary {
  patterns: number;
  instruments: number;
  samples: number;
  bytes: number;
  tb808: boolean;
  vst: number;
}

interface VxmLoadSummary {
  info: ModuleInfo;
  tb808: string | null;
  patterns: number;
  instruments: number;
  samples: number;
  vst: string[] | null;
}

const isVxmName = (name: string) => name.toLowerCase().endsWith('.vxm');

/** Ask the TB-808 window (if open) for its current pattern JSON. Resolves null
 *  after a short timeout when no TB-808 window answers. */
const requestTb808State = (): Promise<string | null> =>
  new Promise((resolve) => {
    try {
      const bc = new BroadcastChannel('ft2-sync');
      const timer = window.setTimeout(() => {
        try { bc.close(); } catch { /* ignore */ }
        resolve(null);
      }, 400);
      bc.onmessage = (ev) => {
        const d = ev.data;
        if (d && d.type === 'vxm-tb808-state' && typeof d.json === 'string') {
          window.clearTimeout(timer);
          try { bc.close(); } catch { /* ignore */ }
          resolve(d.json);
        }
      };
      bc.postMessage({ type: 'vxm-request-tb808' });
    } catch {
      resolve(null);
    }
  });

export function DiskOp({ onModuleLoaded, onVxmLoaded, defaultSaveName }: Props) {
  const [currentPath, setCurrentPath] = useState<string>('');
  const [parentPath, setParentPath] = useState<string | null>(null);
  const [inputPath, setInputPath] = useState<string>('');
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [selectedFile, setSelectedFile] = useState<FileEntry | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>('Ready');

  // Modal states
  const [modal, setModal] = useState<'mkdir' | 'rename' | 'delete' | 'vxmsave' | null>(null);
  const [modalInput, setModalInput] = useState<string>('');

  const loadDir = async (path: string) => {
    try {
      setStatusMsg(`Loading directory...`);
      const res = await invoke<DirectoryResult>('list_directory', { dirPath: path });
      setFiles(res.entries);
      setCurrentPath(res.current_path);
      setInputPath(res.current_path);
      setParentPath(res.parent_path);
      setSelectedFile(null);
      setStatusMsg(`Loaded ${res.entries.length} items`);
    } catch (err: any) {
      setStatusMsg(`Error: ${err}`);
    }
  };

  useEffect(() => {
    loadDir('.');
  }, []);

  const handleGoUp = () => {
    if (parentPath) {
      loadDir(parentPath);
    }
  };

  const handleGoHome = async () => {
    try {
      const home = await invoke<string>('get_home_dir');
      loadDir(home);
    } catch (err: any) {
      setStatusMsg(`Error finding home: ${err}`);
    }
  };

  const handleGoRoot = () => {
    loadDir('/');
  };

  const handlePathSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputPath.trim()) {
      loadDir(inputPath.trim());
    }
  };

  const handleEntryClick = (entry: FileEntry) => {
    setSelectedFile(entry);
  };

  const handleLoadVxm = async (fileToLoad?: FileEntry) => {
    const target = fileToLoad || selectedFile;
    if (!target || target.is_dir) return;

    try {
      setStatusMsg(`Loading VXM: ${target.name}...`);
      const summary = await invoke<VxmLoadSummary>('load_vxm', { path: target.path });
      // The song file owns the VST FX chain: sync the startup auto-load list
      // (only when the file actually carried VST state — legacy files don't).
      if (Array.isArray(summary.vst)) {
        try { localStorage.setItem('vst.chain', JSON.stringify(summary.vst)); } catch { /* storage unavailable */ }
      }
      setStatusMsg(
        `Loaded VXM: ${summary.info.name || target.name} — ${summary.patterns} patterns, ` +
        `${summary.instruments} instruments, ${summary.samples} samples` +
        (summary.tb808 ? ' + TB-808 JSON' : '') +
        (Array.isArray(summary.vst) ? ` + ${summary.vst.length} VST effect${summary.vst.length === 1 ? '' : 's'}` : '')
      );
      if (onModuleLoaded) onModuleLoaded(summary.info);
      if (onVxmLoaded) onVxmLoaded(summary.tb808 ?? null);
    } catch (err: any) {
      console.error('[UI LOG] load_vxm failed:', err);
      setStatusMsg(`Failed to load VXM: ${err}`);
    }
  };

  const handleSaveVxm = async () => {
    let name = modalInput.trim();
    if (!name) {
      setStatusMsg('Enter a VXM file name');
      return;
    }
    if (!isVxmName(name)) name += '.vxm';
    const targetPath = `${currentPath}/${name}`;

    try {
      setStatusMsg(`Saving VXM: ${name}...`);
      // Grab the TB-808 pattern JSON when its window is open (400ms timeout).
      const tb808Json = await requestTb808State();
      const summary = await invoke<VxmSaveSummary>('save_vxm', { path: targetPath, tb808Json });
      setStatusMsg(
        `Saved VXM: ${summary.patterns} patterns, ${summary.instruments} instruments, ` +
        `${summary.samples} samples (${(summary.bytes / 1024).toFixed(1)} KB)` +
        (summary.tb808 ? ' + TB-808 JSON' : '') +
        (summary.vst > 0 ? ` + ${summary.vst} VST position${summary.vst === 1 ? '' : 's'}` : '')
      );
      setModal(null);
      setModalInput('');
      loadDir(currentPath);
    } catch (err: any) {
      console.error('[UI LOG] save_vxm failed:', err);
      setStatusMsg(`Failed to save VXM: ${err}`);
    }
  };

  const openSaveVxmModal = () => {
    const base = (defaultSaveName || 'untitled').replace(/[\\/:*?"<>|]/g, '_') || 'untitled';
    setModalInput(`${base}.vxm`);
    setModal('vxmsave');
  };

  const handleLoadSelectedModule = async (fileToLoad?: FileEntry) => {
    const target = fileToLoad || selectedFile;
    if (!target || target.is_dir) return;
    if (isVxmName(target.name)) {
      await handleLoadVxm(target);
      return;
    }

    try {
      setStatusMsg(`Loading module: ${target.name}...`);
      console.log(`[UI LOG] handleLoadSelectedModule: path=${target.path}`);
      const info = await invoke<ModuleInfo>('load_module_file', { path: target.path });
      setStatusMsg(`Loaded module: ${info.name || target.name}`);
      if (onModuleLoaded) onModuleLoaded(info);
    } catch (err: any) {
      console.error('[UI LOG] load_module_file failed:', err);
      setStatusMsg(`Failed to load module: ${err}`);
    }
  };

  const handleEntryDoubleClick = async (entry: FileEntry) => {
    if (entry.is_dir) {
      loadDir(entry.path);
    } else if (isVxmName(entry.name)) {
      await handleLoadVxm(entry);
    } else {
      await handleLoadSelectedModule(entry);
    }
  };

  const handleCreateDirectory = async () => {
    if (!modalInput.trim()) return;
    try {
      setStatusMsg(`Creating folder '${modalInput}'...`);
      await invoke('create_directory', { parentPath: currentPath, name: modalInput.trim() });
      setStatusMsg(`Created folder '${modalInput}'`);
      setModal(null);
      setModalInput('');
      loadDir(currentPath);
    } catch (err: any) {
      setStatusMsg(`Failed to create folder: ${err}`);
    }
  };

  const handleRenameEntry = async () => {
    if (!selectedFile || !modalInput.trim()) return;
    const parent = currentPath;
    const targetPath = `${parent}/${modalInput.trim()}`;
    try {
      setStatusMsg(`Renaming item...`);
      await invoke('rename_entry', { oldPath: selectedFile.path, newPath: targetPath });
      setStatusMsg(`Renamed successfully`);
      setModal(null);
      setModalInput('');
      loadDir(currentPath);
    } catch (err: any) {
      setStatusMsg(`Failed to rename: ${err}`);
    }
  };

  const handleDeleteEntry = async () => {
    if (!selectedFile) return;
    try {
      setStatusMsg(`Deleting '${selectedFile.name}'...`);
      await invoke('delete_entry', { path: selectedFile.path });
      setStatusMsg(`Deleted '${selectedFile.name}'`);
      setModal(null);
      setSelectedFile(null);
      loadDir(currentPath);
    } catch (err: any) {
      setStatusMsg(`Failed to delete: ${err}`);
    }
  };

  const openMkdirModal = () => {
    setModalInput('');
    setModal('mkdir');
  };

  const openRenameModal = () => {
    if (selectedFile) {
      setModalInput(selectedFile.name);
      setModal('rename');
    }
  };

  const openDeleteModal = () => {
    if (selectedFile) {
      setModal('delete');
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-bg p-3 gap-2 overflow-hidden select-none font-mono text-xs text-text">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 modern-panel p-2 bg-panel border border-border">
        {/* Navigation Quick Actions */}
        <div className="flex items-center gap-1">
          <button
            className="modern-btn !py-1 !px-2 flex items-center gap-1 disabled:opacity-40"
            onClick={handleGoUp}
            disabled={!parentPath}
            title="Go to Parent Directory"
          >
            <ArrowUp size={14} /> Up
          </button>
          <button
            className="modern-btn !py-1 !px-2 flex items-center gap-1"
            onClick={handleGoHome}
            title="Go to Home Directory"
          >
            <Home size={14} /> Home
          </button>
          <button
            className="modern-btn !py-1 !px-2 flex items-center gap-1"
            onClick={handleGoRoot}
            title="Go to System Root"
          >
            <HardDrive size={14} /> Root
          </button>
          <button
            className="modern-btn !py-1 !px-2 flex items-center gap-1"
            onClick={() => loadDir(currentPath)}
            title="Refresh Directory"
          >
            <RefreshCw size={14} /> Refresh
          </button>
        </div>

        {/* File Management Actions */}
        <div className="flex items-center gap-1">
          <button
            className="modern-btn !py-1 !px-3 flex items-center gap-1 text-white font-bold bg-accent/80 hover:bg-accent disabled:opacity-40 shadow-sm"
            onClick={() => handleLoadSelectedModule()}
            disabled={!selectedFile || selectedFile.is_dir}
            title="Load Selected Module File (or VXM project)"
          >
            <Play size={14} fill="currentColor" /> Load Module
          </button>
          <button
            className="modern-btn !py-1 !px-3 flex items-center gap-1 text-purple-300 font-bold"
            onClick={openSaveVxmModal}
            title="Save project as VXM (module + TB-808 patterns + VST FX chain)"
          >
            <Save size={14} /> Save VXM
          </button>
          <button
            className="modern-btn !py-1 !px-2 flex items-center gap-1 text-accent"
            onClick={openMkdirModal}
            title="Create New Folder"
          >
            <FolderPlus size={14} /> New Folder
          </button>
          <button
            className="modern-btn !py-1 !px-2 flex items-center gap-1 disabled:opacity-40"
            onClick={openRenameModal}
            disabled={!selectedFile}
            title="Rename Selected Item"
          >
            <Edit3 size={14} /> Rename
          </button>
          <button
            className="modern-btn !py-1 !px-2 flex items-center gap-1 text-red-400 hover:text-red-300 disabled:opacity-40"
            onClick={openDeleteModal}
            disabled={!selectedFile}
            title="Delete Selected Item"
          >
            <Trash2 size={14} /> Delete
          </button>
        </div>
      </div>

      {/* Path Breadcrumb & Editable Direct Jump Input */}
      <form onSubmit={handlePathSubmit} className="flex items-center gap-2 modern-panel p-1.5 bg-panel border border-border">
        <span className="text-textDim font-bold pl-1">Path:</span>
        <input
          type="text"
          className="flex-1 bg-black text-accent px-2 py-1 border border-border rounded focus:outline-none focus:border-accent font-mono text-xs"
          value={inputPath}
          onChange={(e) => setInputPath(e.target.value)}
        />
        <button type="submit" className="modern-btn !py-1 !px-3">
          Go
        </button>
      </form>

      {/* Main File Table */}
      <div className="flex-1 modern-panel bg-black overflow-y-auto p-1 border border-border flex flex-col gap-px">
        {/* Virtual parent directory entry */}
        {parentPath && (
          <div
            className="flex items-center justify-between px-2 py-1 rounded cursor-pointer transition-colors text-accent hover:bg-accent/20 font-bold"
            onClick={handleGoUp}
          >
            <div className="flex items-center gap-2 truncate">
              <CornerLeftUp size={14} className="text-accent" />
              <span>..</span>
            </div>
            <div className="text-[10px] text-textDim shrink-0">&lt;DIR&gt;</div>
          </div>
        )}

        {files.length === 0 && !parentPath && (
          <div className="p-4 text-center text-textDim italic">Empty directory</div>
        )}

        {files.map((file, idx) => {
          const lower = file.name.toLowerCase();
          const isVxm = !file.is_dir && isVxmName(file.name);
          const isModule = lower.endsWith('.xm') || lower.endsWith('.mod') || lower.endsWith('.s3m') || lower.endsWith('.it');
          const isAudio = lower.endsWith('.wav') || lower.endsWith('.mp3') || lower.endsWith('.flac') || lower.endsWith('.ogg');
          const isSelected = selectedFile?.path === file.path;

          let fileTypeLabel = 'FILE';
          if (file.is_dir) fileTypeLabel = '<DIR>';
          else if (isVxm) fileTypeLabel = 'VXM';
          else if (isModule) fileTypeLabel = 'MODULE';
          else if (isAudio) fileTypeLabel = 'AUDIO';

          return (
            <div
              key={idx}
              className={`flex items-center justify-between px-2 py-1 rounded cursor-pointer transition-colors ${
                isSelected
                  ? 'bg-accent/30 text-white font-bold border border-accent/50'
                  : file.is_dir
                  ? 'text-accent hover:bg-accent/20 font-bold'
                  : isVxm
                  ? 'text-purple-300 hover:bg-purple-400/20 font-bold'
                  : isModule
                  ? 'text-note hover:bg-note/20'
                  : isAudio
                  ? 'text-emerald-400 hover:bg-emerald-400/20'
                  : 'text-textDim hover:bg-border/40'
              }`}
              onClick={() => handleEntryClick(file)}
              onDoubleClick={() => handleEntryDoubleClick(file)}
            >
              <div className="flex items-center gap-2 truncate min-w-0 pr-4">
                {file.is_dir ? (
                  <Folder size={14} className="shrink-0" />
                ) : isVxm || isModule ? (
                  <FileMusic size={14} className="shrink-0" />
                ) : isAudio ? (
                  <FileAudio size={14} className="shrink-0" />
                ) : (
                  <File size={14} className="shrink-0" />
                )}
                <span className="truncate">{file.name}</span>
              </div>
              <div className="flex items-center gap-4 text-[10px] shrink-0 text-textDim">
                <span className="w-16 text-right font-semibold">{fileTypeLabel}</span>
                <span className="w-20 text-right">
                  {file.is_dir ? '' : `${(file.size / 1024).toFixed(1)} KB`}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Status Bar Footer */}
      <div className="flex items-center justify-between px-2 py-1 bg-panel border border-border rounded text-textDim">
        <div className="truncate">
          <span className="text-accent font-bold">Status:</span> {statusMsg}
        </div>
        {selectedFile && (
          <div className="text-text text-[11px] font-semibold shrink-0">
            Selected: <span className="text-accent">{selectedFile.name}</span>
          </div>
        )}
      </div>

      {/* --- Action Modals --- */}
      {modal === 'mkdir' && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="modern-panel bg-panel p-4 rounded border border-border w-full max-w-sm flex flex-col gap-3 shadow-xl">
            <div className="text-sm font-bold text-accent flex items-center gap-1.5">
              <FolderPlus size={16} /> Create New Directory
            </div>
            <div className="text-textDim text-xs">Enter folder name in <span className="text-text">{currentPath}</span>:</div>
            <input
              type="text"
              className="bg-black text-text px-3 py-1.5 border border-border rounded focus:outline-none focus:border-accent w-full"
              value={modalInput}
              onChange={(e) => setModalInput(e.target.value)}
              placeholder="Folder Name"
              autoFocus
              onKeyDown={(e) => e.key === 'Enter' && handleCreateDirectory()}
            />
            <div className="flex items-center justify-end gap-2 pt-2">
              <button className="modern-btn !py-1 !px-3" onClick={() => setModal(null)}>
                <X size={14} /> Cancel
              </button>
              <button className="modern-btn !py-1 !px-3 text-accent" onClick={handleCreateDirectory}>
                <Check size={14} /> Create
              </button>
            </div>
          </div>
        </div>
      )}

      {modal === 'rename' && selectedFile && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="modern-panel bg-panel p-4 rounded border border-border w-full max-w-sm flex flex-col gap-3 shadow-xl">
            <div className="text-sm font-bold text-accent flex items-center gap-1.5">
              <Edit3 size={16} /> Rename Item
            </div>
            <div className="text-textDim text-xs">Enter new name for <span className="text-text">{selectedFile.name}</span>:</div>
            <input
              type="text"
              className="bg-black text-text px-3 py-1.5 border border-border rounded focus:outline-none focus:border-accent w-full"
              value={modalInput}
              onChange={(e) => setModalInput(e.target.value)}
              autoFocus
              onKeyDown={(e) => e.key === 'Enter' && handleRenameEntry()}
            />
            <div className="flex items-center justify-end gap-2 pt-2">
              <button className="modern-btn !py-1 !px-3" onClick={() => setModal(null)}>
                <X size={14} /> Cancel
              </button>
              <button className="modern-btn !py-1 !px-3 text-accent" onClick={handleRenameEntry}>
                <Check size={14} /> Save
              </button>
            </div>
          </div>
        </div>
      )}

      {modal === 'delete' && selectedFile && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="modern-panel bg-panel p-4 rounded border border-border w-full max-w-sm flex flex-col gap-3 shadow-xl">
            <div className="text-sm font-bold text-red-400 flex items-center gap-1.5">
              <Trash2 size={16} /> Confirm Delete
            </div>
            <div className="text-text text-xs">
              Are you sure you want to delete <span className="text-accent font-bold">'{selectedFile.name}'</span>?
            </div>
            {selectedFile.is_dir && (
              <div className="text-red-400/80 text-[11px] italic">
                Warning: This will permanently delete the folder and all its contents!
              </div>
            )}
            <div className="flex items-center justify-end gap-2 pt-2">
              <button className="modern-btn !py-1 !px-3" onClick={() => setModal(null)}>
                <X size={14} /> Cancel
              </button>
              <button className="modern-btn !py-1 !px-3 text-red-400 hover:bg-red-400/20" onClick={handleDeleteEntry}>
                <Trash2 size={14} /> Delete
              </button>
            </div>
          </div>
        </div>
      )}
      {modal === 'vxmsave' && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="modern-panel bg-panel p-4 rounded border border-border w-full max-w-sm flex flex-col gap-3 shadow-xl">
            <div className="text-sm font-bold text-purple-300 flex items-center gap-1.5">
              <Save size={16} /> Save VXM Project
            </div>
            <div className="text-textDim text-xs">
              Saves the complete project (song, patterns, instruments, envelopes incl. resonance,
              samples) to <span className="text-text">{currentPath}</span>. If the TB-808 window is
              open, its current patterns are embedded too, and the VST FX chain (plugins + parameter
              positions) is saved with the song and restored when it loads.
            </div>
            <input
              type="text"
              className="bg-black text-text px-3 py-1.5 border border-border rounded focus:outline-none focus:border-accent w-full"
              value={modalInput}
              onChange={(e) => setModalInput(e.target.value)}
              placeholder="project.vxm"
              autoFocus
              onKeyDown={(e) => e.key === 'Enter' && handleSaveVxm()}
            />
            <div className="flex items-center justify-end gap-2 pt-2">
              <button className="modern-btn !py-1 !px-3" onClick={() => setModal(null)}>
                <X size={14} /> Cancel
              </button>
              <button className="modern-btn !py-1 !px-3 text-purple-300" onClick={handleSaveVxm}>
                <Check size={14} /> Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
