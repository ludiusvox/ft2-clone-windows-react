<p align="center">
  <img src="./ai_studio_code.svg" alt="Vox Tracker based on FT2" width="800" />
</p>

# Vox Tracker based on FT2

A modern reimagining of the classic 1996 DOS music tracker **FastTracker II**, combining a bit-exact C replayer engine with a fast, modern React & Tauri v2 interface.

---

## 👥 Authors & Credits

* **Original FastTracker II Authors (1996 DOS Release)**
  * **Triton** — Fredrik "Mr. H" Huss & Magnus "Vogue" Högdahl
* **C Engine Port & Replayer**
  * **Olav "8bitbubsy" Sørensen** (Bit-exact C/SDL2 clone & replayer engine)
* **Frontend Engineering**
  * **Aaron Linder (LudiusVox)** — [aaronlinder@swift-tree.net](mailto:aaronlinder@swift-tree.net) | [swift-tree.dev](https://swift-tree.dev)

---

## 🏗️ Architecture & Features

This tracker uses a hybrid architecture to guarantee 100% bit-exact audio reproduction while providing a flexible, high-performance UI:

* **Frontend**: React, Tailwind CSS, Lucide Icons, Vite
* **Backend**: Rust (Tauri v2)
* **Audio Engine**: C (`8bitbubsy` FT2 replayer engine compiled via `cc` crate in Rust)
* **Module Support**: XM, MOD
* **Sample Support**: WAV, IFF, RAW
* **Song Structure**: Up to 32 channels per pattern, arranged via Order List. Each cell consists of:
  `Note` - `Instr` - `Vol` - `Effect`

---

## ⌨️ Keyboard Shortcuts & Hotkeys

### Transport & Editing
* **Space**: Toggle Edit mode / Stop playing
* **Right Ctrl**: Play Song
* **Right Alt** (or **AltGr**): Play Pattern
* **Right Shift**: Record Pattern
* **F9**: Play pattern from beginning
* **F10**: Play pattern from current row
* **F11**: Play pattern from current row (keep loop)
* **F12**: Stop playback
* **Alt + Enter / F11**: Toggle Fullscreen

### Navigation
* **Up / Down**: Move cursor one row
* **Left / Right**: Move cursor between columns (Note/Inst/Vol/FX)
* **Page Up / Page Down**: Jump 16 rows up/down
* **Home / End**: Jump to top/bottom of pattern
* **Tab**: Next Channel
* **Shift + Tab**: Previous Channel

### Editing & Clipboard
* **Ctrl + C**: Copy
* **Ctrl + X**: Cut
* **Ctrl + V**: Paste
* **Backspace**: Delete previous note
* **Delete**: Delete current note/data
* **Insert**: Insert row / push notes down
* **Caps Lock / ~**: Key Off (`===`)

### Track & Global Operations
* **Shift + F1**: Track transpose all instruments down
* **Shift + F2**: Track transpose all instruments up
* **Shift + F3**: Cut Track
* **Shift + F4**: Copy Track
* **Shift + F5**: Paste Track
* **Shift + F7**: Track transpose current instrument down
* **Shift + F8**: Track transpose current instrument up
* **Numpad / ***: Octave Up/Down
* **Numpad + -**: Instrument Up/Down

### Piano Keyboard (QWERTY)
In Edit mode, the computer keyboard acts as a piano keyboard:
* **Z, X, C, V, B, N, M, ...**: Lower Octave (White Keys)
* **S, D, G, H, J, ...**: Lower Octave (Black Keys)
* **Q, W, E, R, T, Y, U, I, ...**: Upper Octave (White Keys)
* **2, 3, 5, 6, 7, ...**: Upper Octave (Black Keys)

---

## 🎛️ Effect Commands Reference

| Command | Name | Description |
| :--- | :--- | :--- |
| **0xy** | Arpeggio | Rapidly cycles between base note, base+x, and base+y semitones. |
| **1xx** | Portamento Up | Slides pitch up by `xx`. |
| **2xx** | Portamento Down | Slides pitch down by `xx`. |
| **3xx** | Tone Portamento | Slides pitch towards target note at speed `xx`. |
| **4xy** | Vibrato | Oscillates pitch. `x` = speed, `y` = depth. |
| **5xy** | Tone Porta + Vol Slide | Continues Tone Portamento (`3xx`) while sliding volume by `xy`. |
| **6xy** | Vibrato + Vol Slide | Continues Vibrato (`4xy`) while sliding volume by `xy`. |
| **7xy** | Tremolo | Oscillates volume. `x` = speed, `y` = depth. |
| **8xx** | Set Panning | Sets channel panning (`00`=Left, `80`=Center, `FF`=Right). |
| **9xx** | Sample Offset | Starts sample playback at offset `xx * 256`. |
| **Axy** | Volume Slide | Slides volume up by `x` or down by `y`. |
| **Bxx** | Position Jump | Jumps to order index `xx`. |
| **Cxx** | Set Volume | Sets channel volume from `00` to `40` (64 dec). |
| **Dxx** | Pattern Break | Jumps to row `xx` of next pattern. |
| **Exx** | Extended Commands | Fine control commands (`E1`, `E2`, `ED`, etc). |
| **Fxx** | Set Speed/Tempo | `xx < 32`: Sets ticks/row (Speed). `xx >= 32`: Sets BPM (Tempo). |
| **Gxx** | Set Global Volume | Sets global volume from `00` to `40`. |
| **Hxy** | Global Vol Slide | Slides global volume up by `x` or down by `y`. |
| **Kxx** | Key Off | Triggers Key Off on tick `xx`. |
| **Lxx** | Set Envelope Pos | Sets volume/panning envelope tick position to `xx`. |
| **Pxy** | Panning Slide | Slides panning right by `x` or left by `y`. |
| **Rxy** | Multi Retrig | Retriggers note every `y` ticks with volume modifier `x`. |
| **X1x** | Extra Fine Porta Up | Slides pitch up extremely fine by `x`. |
| **X2x** | Extra Fine Porta Down | Slides pitch down extremely fine by `x`. |

---

## 🖱️ Mouse Controls

* **Pattern Grid**:
  * **Left Click**: Position cursor
  * **Left Drag**: Select pattern area
  * **Right Click**: Open context menu (Cut / Copy / Paste)
  * **Scroll Wheel**: Vertical pattern scrolling
* **Dashboard Values (BPM, Speed, etc)**:
  * **Left Click**: Edit value directly
  * **Scroll Wheel / Right Click**: Increment / Decrement value
* **Instruments & Samples**:
  * **Left Click**: Select instrument / sample
  * **Double Click**: Rename instrument or sample
  * **Keyboard Keys (Instrument Menu)**: Left-click advances sample index (`0`–`15`), Right-click decrements.

---

## 🚀 Building & Running

### Prerequisites
* [Node.js](https://nodejs.org/) (v18+)
* [Rust](https://www.rust-lang.org/) (1.70+)
* [Tauri CLI](https://tauri.app/)

### Development
```bash
npm install
npm run tauri dev
```

### Production Build
```bash
npm run tauri build
```
