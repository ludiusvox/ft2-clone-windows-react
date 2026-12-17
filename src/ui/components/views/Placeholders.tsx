import React from 'react';

export function DiskOp() {
  return <div className="flex-1 ft2-panel flex items-center justify-center text-ft2LightGray">Disk Op / File Browser Placeholder</div>;
}

export function InstrEd() {
  return <div className="flex-1 ft2-panel flex items-center justify-center text-ft2LightGray">Instrument Editor Placeholder</div>;
}

export function Config() {
  return <div className="flex-1 ft2-panel flex items-center justify-center text-ft2LightGray">Configuration Placeholder</div>;
}

export function Help() {
  return <div className="flex-1 ft2-panel flex items-center justify-center text-ft2LightGray">Help / Documentation Placeholder</div>;
}

export function About() {
  return (
    <div className="flex-1 ft2-panel flex flex-col items-center justify-center text-text gap-4">
      <h2 className="text-2xl font-bold text-accent">Fasttracker II Clone (React/Tauri)</h2>
      <div className="text-center text-sm text-textDim max-w-md">
        <p className="mb-4">
          A modern reimagining of the classic 1996 DOS tracker, powered by a bit-exact C audio engine and a sleek React interface.
        </p>
        <p className="mb-2">
          Engine ported by <strong>8bitbubsy</strong>
        </p>
        <div className="p-4 bg-bg border border-border rounded-lg shadow-lg">
          <p className="font-bold text-text mb-1">Frontend Engineering</p>
          <p className="text-inst mb-1">Aaron Linder (LudiusVox)</p>
          <a href="mailto:aaronlinder@swift-tree.net" className="block text-accent hover:text-white transition-colors">aaronlinder@swift-tree.net</a>
          <a href="https://swift-tree.dev" target="_blank" rel="noreferrer" className="block text-accent hover:text-white transition-colors">https://swift-tree.dev</a>
        </div>
      </div>
    </div>
  );
}

export function Nibbles() {
  return <div className="flex-1 ft2-panel flex items-center justify-center text-ft2LightGray">Nibbles Game Placeholder</div>;
}
