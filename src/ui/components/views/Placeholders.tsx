import React from 'react';
import logoUrl from '../../../../ai_studio_code.svg';
export { DiskOp } from './DiskOp';

export function InstrEd() {
  return <div className="flex-1 ft2-panel flex items-center justify-center text-ft2LightGray">Instrument Editor Placeholder</div>;
}

export function About() {
  return (
    <div className="flex-1 ft2-panel flex flex-col items-center justify-center text-text gap-4 p-4 overflow-y-auto">
      <img src={logoUrl} alt="Vox Tracker based on FT2" className="max-h-24 object-contain" />
      <h2 className="text-2xl font-bold text-accent">Vox Tracker based on FT2</h2>

      <div className="text-center text-sm text-textDim max-w-2xl space-y-4">
        <p className="leading-relaxed max-w-md mx-auto">
          A modern reimagining of the classic tracker experience, combining a bit-exact C replayer engine with a modern React &amp; Tauri user interface.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-left">
          <div className="p-3 bg-bg border border-border rounded-lg shadow">
            <p className="font-bold text-accent text-xs uppercase tracking-wider mb-1">Original FT2 Authors</p>
            <p className="font-semibold text-text text-sm mb-1">Triton</p>
            <p className="text-xs text-textDim">Fredrik "Mr. H" Huss</p>
            <p className="text-xs text-textDim">Magnus "Vogue" Högdahl</p>
            <p className="text-[10px] text-textDim/70 mt-1">(1996 DOS Release)</p>
          </div>

          <div className="p-3 bg-bg border border-border rounded-lg shadow">
            <p className="font-bold text-accent text-xs uppercase tracking-wider mb-1">C Engine Port</p>
            <p className="font-semibold text-text text-sm mb-1">Olav "8bitbubsy" Sørensen</p>
            <p className="text-xs text-textDim">Exact C/SDL2 Clone &amp; Replayer Engine</p>
          </div>

          <div className="p-3 bg-bg border border-border rounded-lg shadow">
            <p className="font-bold text-accent text-xs uppercase tracking-wider mb-1">Frontend Engineering</p>
            <p className="font-semibold text-text text-sm mb-1">Aaron Linder (LudiusVox)</p>
            <a href="mailto:aaronlinder@swift-tree.net" className="block text-xs text-accent hover:text-white transition-colors truncate">aaronlinder@swift-tree.net</a>
            <a href="https://swift-tree.dev" target="_blank" rel="noreferrer" className="block text-xs text-accent hover:text-white transition-colors truncate">https://swift-tree.dev</a>
          </div>
        </div>
      </div>
    </div>
  );
}

export function Nibbles() {
  return <div className="flex-1 ft2-panel flex items-center justify-center text-ft2LightGray">Nibbles Game Placeholder</div>;
}
