import React from 'react';

interface Props {
  status: string;
  onPlay: () => void;
  onStop: () => void;
}

export function TransportControls({ status, onPlay, onStop }: Props) {
  return (
    <div className="flex gap-2 p-2 ft2-panel">
      <div className="flex flex-col gap-1 w-24">
        <button className="ft2-button" onClick={onPlay}>Play sng.</button>
        <button className="ft2-button" onClick={onPlay}>Play ptn.</button>
        <button className="ft2-button" onClick={onStop}>Stop</button>
      </div>
      <div className="flex flex-col gap-1 w-24">
        <button className="ft2-button text-red-500">Rec. sng.</button>
        <button className="ft2-button text-red-500">Rec. ptn.</button>
        <div className="text-xs text-center mt-1">Status: {status}</div>
      </div>
      <div className="flex flex-col gap-1 pl-4 border-l border-ft2LightGray">
        <div className="flex justify-between w-32">
          <span>BPM</span>
          <span className="text-ft2Blue">125</span>
        </div>
        <div className="flex justify-between w-32">
          <span>Spd</span>
          <span className="text-ft2Blue">6</span>
        </div>
      </div>
    </div>
  );
}
