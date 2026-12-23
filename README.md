<p align="center">
  <img src="./ai_studio_code.svg" alt="Vox Tracker based on FT2" width="800" />
</p>

# Vox Tracker based on FT2

A modern reimagining of the classic 1996 DOS music tracker **FastTracker II**, combining a bit-exact C replayer engine with a fast, modern React & Tauri v2 interface.

## 📸 Screenshot

<p align="center">
  <img src="./screenshot.png" alt="Vox Tracker on FT2 — main dashboard" width="900" />
</p>

## 🎬 Watch

<iframe width="560" height="315" src="https://www.youtube.com/embed/eCTryvEpx34" title="VoxTracker test release" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>

*Video: [VoxTracker test release](https://www.youtube.com/watch?v=eCTryvEpx34) — Aaron Linder*

## ⬇️ Download (Windows)

* **Installer**: grab the latest `VoxTrackerOnFT2-Setup-*.exe` from [GitHub Releases](https://github.com/ludiusvox/ft2-clone-windows-react/releases/latest) — installs the app together with its SDL2 runtime DLL (per-user, no admin required), with Start-menu/Desktop shortcuts and an option to launch immediately.
* **Website**: <https://ludiusvox.github.io/ft2-clone-windows-react/>
* **Requirements**: Windows 10/11 x64 · WebView2 runtime (preinstalled on Windows 11 / Edge).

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
  `Note` - `Instr` - `Vol` - `FX`
* **Sheet Music View**: pattern cells rendered as standard notation (treble/bass clef), editable by clicking staves
* **Resonance Filter**: per-instrument resonance envelope driving a per-voice biquad lowpass (cutoff + Q)
* **VST2 FX Chain**: host user VST2 plugins as master post-processing effects (e.g. Valhalla reverbs)
* **MIDI Pitch Bend**: per-controller bend wheel bends all sounding notes of that device in real time (±2 semitones full deflection)
* **Release Update Alert**: corner popup when a newer GitHub release than the running app is published (checked at startup and every 30 min)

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

### Note Input (MIDI Controller)
Notes are entered with a hardware MIDI controller — the computer keyboard is not used for note entry:
* Select up to 3 MIDI input devices in **Config → MIDI input**; each selected device reserves its own channel range (per-device polyphony).
* Note mapping follows FT2 convention: FT2 note = MIDI note − 11 (middle C, MIDI 60 → C-4). Velocity sets volume; sustain pedal (CC64) holds notes.
* **Right Shift** toggles MIDI recording — played notes are written into the pattern at the current position.
* Notes can also be entered by clicking staves in the **Sheet Music** view.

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

## 🎼 Sheet Music View

Toggle the **Sheet** switch in the top dashboard (next to TB-808) to render the current pattern as standard musical notation:

* One staff per channel, with **auto treble/bass clef** chosen from each channel's average pitch around middle C. The clef can be overridden per staff.
* **Click a staff** to enter a note at that position (existing instrument/volume/effect data on the cell is preserved); **right-click** clears it.
* An in-view **Ch / Inst** switch regroups the staves: *Ch* mode shows one staff per channel (fully editable); *Inst* mode groups staves by instrument and labels them with instrument names (view-only).
* Staff heights grow automatically with ledger-line headroom, so notes far above or below the staff are never clipped. Notation uses the system font (Segoe UI Symbol on Windows) — no font installation required.
* While a MIDI recording is running, the view polls pattern data continuously, so notation follows the performance live (same as the pattern grid).

## 🎚️ Resonance Filter & Envelope

Instruments gain a third envelope type alongside Volume and Panning: **Resonance** (Instrument Editor → envelope tabs: Volume / Panning / Resonance).

* Each playing voice runs a per-voice **RBJ biquad lowpass filter**. The instrument's resonance envelope value (0–64) drives both the **cutoff** (log-mapped from 40 Hz up to 0.45 × sample rate) and the **resonance/Q** (0.5–6.0), giving classic swept-filter sounds tracked to the envelope.
* The filter is bypassed entirely when an instrument's resonance envelope is disabled, so legacy modules render bit-identically to the original engine.
* Filter state resets on every note trigger, and the envelope is clamped on key-off exactly like the volume envelope.
* Resonance envelopes are preserved in the **.vxm project format** (envelope type 2) and in the engine's per-instrument storage.
* **Envelope shape presets**: three one-click buttons in the instrument editor apply classic shapes to whichever envelope tab is selected (Volume / Panning / Resonance) — a **square** (square-wave) shape, a **zigzag down** and a **zigzag up** (staircase ramps). Applying a preset also switches the envelope on; the points stay fully editable afterwards.

## 🎛️ VST2 FX Chain (Post-Processing Plugins)

The **FX** button in the top dashboard opens the VST2 host: user-supplied **VST 2.4 plugins** are loaded as a master post-processing chain *after* the tracker engine renders, so every channel passes through them.

* **Scan** finds installed VST2 plugins in the standard Windows locations (`Common Files\VST2`, `Steinberg\VSTPlugins`, `VSTPlugins`). 32-bit DLLs are flagged as incompatible with the 64-bit host.
* Loaded effects appear in the chain with their input/output counts and **live parameter sliders**; each effect can be bypassed individually.
* The loaded chain is remembered across restarts (paths are persisted locally) and auto-loaded at startup.
* **Saved with the song**: the `.vxm` project file embeds the whole chain — plugin paths, bypass states and every parameter position — and restores it automatically when the project loads.
* Works with any VST2 plugin — e.g. Valhalla reverbs, delays, and other third-party effects.

> **Valhalla licensing note:** Valhalla VST2 plugins output a dry passthrough signal until they are authorized with your personal `.vkeyfile` license. Authorization happens through the plugin's own dialog the first time it runs in a host (browse to the keyfile). License files are personal material and are deliberately **not** committed to this repository — keep your `.vkeyfile` out of any public repo.

---

## 🥁 TB-808 Rhythm Composer

A standalone TR-808 emulation (WebAudio) running in its own window — toggle **TB-808** in the top dashboard to open/close it. It follows the main tracker's BPM and transport automatically.

* **Two sound engines**: synthesized analog 808 voices, or an open-source sample bank (Dirt Samples) — switch in the top bar.
* **12 channel strips**: ACcent, BassDrum, SnareDrum, Low/Mid/Hi Toms (each with a conga toggle), RimShot (with CLaves toggle), handClaP (with MAracas toggle), CowBell, CYmbal, OpenHihat, CLsd Hihat — each strip has LEVEL plus voice-specific controls (TONE / TUNING, DECAY, SNAPPY).
* **Sequencer deck**: 16 step pads, BASIC VARIATION switch (A / AB / B), I/F-VARIATION switch (A / B), PRE-SCALE (1 = 8th triplet, 2 = 16th triplet, 3 = 16th note, 4 = 32nd note) with notation graphics, AUTO FILL IN (measures), INTRO SET / FILL IN TRIGGER, TAP tempo, START/STOP, and STEP NO / 1st PART / 2nd PART LEDs.
* **PATTERN WRITE modes**: 1st / 2nd / MAN / PLAY / COMP / CLR knob; the PATTERN CLEAR button clears on click, or drag it onto a step button to set the pattern length.
* **Top bar utilities**: Reset, engine switch, **REC** (records the TB-808 master output to a 16-bit stereo WAV), **MIX** (live per-channel level meters), three presets (Electro, Boom Bap, Classic House), Export Pattern JSON, and a live status readout (BPM, bank, mode, instrument, scale).
* **Project files**: the TB-808 state is embedded in `.vxm` song files — saving a project grabs the drum patterns (when the window is open) and loading restores them.

## 💾 VXM Project Format

The `.vxm` file is a JSON project container (schema v1) holding the complete session:

* **Song**: module name, BPM, speed, channels, global volume, order list, every pattern (note/instr/vol/effect cells) and every instrument — including the volume, panning and **resonance** envelopes — plus all sample audio (base64).
* **TB-808**: the drum machine's full state (patterns, banks, tempo, engine parameters) when its window is open.
* **VST FX chain**: every loaded VST2 plugin with its path, bypass state and **all parameter positions**, restored automatically on load (and kept in sync with the startup auto-load list).

Save from the Disk view (**Save VXM** button); `.vxm` files are detected case-insensitively — double-click or use Load Module to open one.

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
