import { useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { toggleFullscreen } from '../utils/fullscreen';

export function useHotkeys() {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't intercept shortcuts if the user is typing in a text box
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') {
        return;
      }

      // Alt + Enter: Toggle Fullscreen
      if (e.altKey && (e.code === 'Enter' || e.key === 'Enter')) {
        e.preventDefault();
        toggleFullscreen();
        return;
      }

      switch (e.code) {
        case 'F11':
          e.preventDefault();
          toggleFullscreen();
          break;

        case 'ControlRight':
          e.preventDefault();
          invoke('start_playback'); // Play Song
          break;

        case 'AltRight':
        case 'Escape': // Fallback for laptops that lack Right Alt
          e.preventDefault();
          invoke('start_playback'); // Play Pattern
          break;

        case 'Space':
        case 'F12':
          e.preventDefault();
          invoke('stop_playback'); // Stop / Toggle Edit
          break;

        case 'ShiftRight':
          e.preventDefault();
          console.log("Rec Pattern requested");
          break;

        case 'F9':
          e.preventDefault();
          console.log("Play from start of pattern");
          break;

        case 'F10':
          e.preventDefault();
          console.log("Play from current row");
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
}
