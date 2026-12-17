# FT2 Clone (Windows + React)

A modern reimagining of Fasttracker II, originally ported to C and SDL by 8bitbubsy, now wrapped in a modern React + Tauri v2 interface.

## Hotkeys (Original FT2 Bindings)

Fast Tracker 2 relies heavily on hotkeys to enable extremely fast module editing. The following are the classic mappings that this clone respects:

### Transport (Playback & Editing)
* **Space**: Toggle Edit mode / Stop playing
* **Right Ctrl**: Play Song
* **Right Alt** (or **AltGr** / **Mode**): Play Pattern
* **Right Shift**: Record Pattern
* **F9**: Play pattern from the beginning
* **F10**: Play pattern from current row
* **F11**: Play pattern from current row (keep loop)
* **F12**: Stop playback

### Navigation
* **Up / Down**: Move cursor one row
* **Left / Right**: Move cursor between columns (Note/Inst/Vol/FX)
* **Page Up / Page Down**: Jump exactly 16 rows up/down
* **Home / End**: Jump to top/bottom of pattern
* **Tab**: Next Channel
* **Shift + Tab**: Previous Channel

### Editing (Clipboard)
* **Ctrl + C**: Copy
* **Ctrl + X**: Cut
* **Ctrl + V**: Paste
* **Backspace**: Delete previous note (or navigate up a directory in the Disk Op)
* **Delete**: Delete current note
* **Insert**: Insert row / push notes down

### Global Edits
* **Shift + F1**: Track transpose all instruments down
* **Shift + F2**: Track transpose all instruments up
* **Shift + F3**: Cut Track
* **Shift + F4**: Copy Track
* **Shift + F5**: Paste Track
* **Shift + F7**: Track transpose current instrument down
* **Shift + F8**: Track transpose current instrument up

### Piano Keyboard (Note Entry)
The standard QWERTY keyboard acts as a piano keyboard when in Edit mode.
* **Z, X, C, V, B, N, M, ...**: Bottom octave
* **S, D, G, H, J, ...**: Black keys for bottom octave
* **Q, W, E, R, T, Y, U, ...**: Top octave
* **2, 3, 5, 6, 7, ...**: Black keys for top octave
* **F6**: Set current octave to 5 (middle octave)

## Architecture

This clone uses a dual-language architecture to guarantee 100% bit-exact audio reproduction while providing a modern, fast, styling-friendly UI.

* **Frontend**: React, Tailwind CSS, Lucide Icons, Vite
* **Backend**: Rust (Tauri v2)
* **Audio Engine**: C (original `8bitbubsy` FT2 replayer engine, compiled via `cc` crate in Rust)