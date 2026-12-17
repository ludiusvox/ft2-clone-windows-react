import { invoke } from '@tauri-apps/api/core';

export async function toggleFullscreen(): Promise<boolean> {
  try {
    const isFull = await invoke<boolean>('toggle_fullscreen');
    return isFull;
  } catch {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen().catch(() => {});
      return true;
    } else {
      await document.exitFullscreen().catch(() => {});
      return false;
    }
  }
}
