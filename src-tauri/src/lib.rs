use std::ffi::{c_char, c_int};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::{Emitter, Manager};
use serde::{Deserialize, Serialize};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use midir::{MidiInput, MidiInputConnection};

mod vxm;
mod vst2;

static HAS_AUDIO: AtomicBool = AtomicBool::new(false);
static RENDER_COUNTER: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
static LAST_AUDIO_TIME: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

fn current_time_millis() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

#[repr(C)]
#[derive(Clone, Copy, Debug, Default)]
pub struct Ft2CState {
    pub song_pos: i32,
    pub pattern_row: i32,
    pub tick: i32,
    pub speed: i32,
    pub bpm: i32,
    pub num_channels: i32,
    pub num_orders: i32,
    pub num_patterns: i32,
    pub num_instruments: i32,
    pub is_playing: i32,
    pub current_pattern: i32,
    pub global_volume: i32,
    pub repeat_start: i32,
    pub padding: i32,
    pub playback_time_seconds: f64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Ft2SyncState {
    pub song_pos: i32,
    pub pattern_row: i32,
    pub tick: i32,
    pub speed: i32,
    pub bpm: i32,
    pub num_channels: i32,
    pub num_orders: i32,
    pub num_patterns: i32,
    pub num_instruments: i32,
    pub is_playing: bool,
    pub current_pattern: i32,
    pub global_volume: i32,
    pub repeat_start: i32,
    pub playback_time_seconds: f64,
    pub orders: Vec<u8>,
}

fn fetch_full_sync_state() -> Ft2SyncState {
    let mut c_state = Ft2CState::default();
    unsafe { ft2_api_get_sync_state(&mut c_state as *mut _ as *mut _); }
    let mut orders_buf = [0u8; 256];
    unsafe { ft2_api_get_orders(orders_buf.as_mut_ptr(), 256); }

    Ft2SyncState {
        song_pos: c_state.song_pos,
        pattern_row: c_state.pattern_row,
        tick: c_state.tick,
        speed: c_state.speed,
        bpm: c_state.bpm,
        num_channels: c_state.num_channels,
        num_orders: c_state.num_orders,
        num_patterns: c_state.num_patterns,
        num_instruments: c_state.num_instruments,
        is_playing: c_state.is_playing != 0,
        current_pattern: c_state.current_pattern,
        global_volume: c_state.global_volume,
        repeat_start: c_state.repeat_start,
        playback_time_seconds: c_state.playback_time_seconds,
        orders: orders_buf.to_vec(),
    }
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct ModuleInfo {
    pub name: String,
    pub song_length: i32,
    pub num_channels: i32,
    pub num_patterns: i32,
    pub num_instruments: i32,
    pub orders: Vec<u8>,
    pub instrument_names: Vec<String>,
}

#[repr(C)]
#[derive(Clone, Copy, Debug, Serialize, Deserialize, Default)]
pub struct Ft2PatternCell {
    pub note: u8,
    pub instr: u8,
    pub vol: u8,
    pub efx: u8,
    pub efx_param: u8,
}

#[derive(Serialize, Deserialize)]
pub struct FileEntryInfo {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size: u64,
}

#[derive(Serialize, Deserialize)]
pub struct DirectoryResult {
    pub current_path: String,
    pub parent_path: Option<String>,
    pub entries: Vec<FileEntryInfo>,
}

extern "C" {
    fn ft2_api_init(sample_rate: c_int) -> c_int;
    fn ft2_api_load_module(data: *const u8, length: usize) -> c_int;
    fn ft2_api_play();
    fn ft2_api_play_pattern();
    fn ft2_api_pause();
    fn ft2_api_stop();
    fn ft2_api_set_position(song_pos: c_int, row: c_int);
    fn ft2_api_render_interleaved(buffer: *mut f32, num_frames: c_int);
    fn ft2_api_set_interpolation(interpolation_type: c_int);
    #[allow(dead_code)]
    fn ft2_api_tick();
    fn ft2_api_get_sync_state(out_state: *mut Ft2CState);
    fn ft2_api_get_module_name(out_name: *mut c_char, max_len: usize);
    fn ft2_api_get_instrument_name(inst_num: c_int, out_name: *mut c_char, max_len: usize);
    fn ft2_api_get_sample_name(inst_num: c_int, smp_num: c_int, out_name: *mut c_char, max_len: usize);
    fn ft2_api_get_sample_length(inst_num: c_int, smp_num: c_int) -> c_int;
    fn ft2_api_get_sample_data(inst_num: c_int, smp_num: c_int, out_buffer: *mut i8, max_samples: c_int) -> c_int;
    fn ft2_api_get_orders(out_orders: *mut u8, max_orders: c_int);
    fn ft2_api_get_pattern_cell(patt: c_int, row: c_int, ch: c_int, cell: *mut Ft2PatternCell) -> c_int;
    fn ft2_api_set_pattern_cell(patt: c_int, row: c_int, ch: c_int, note: u8, instr: u8, vol: u8, efx: u8, efx_param: u8) -> c_int;
    fn ft2_api_get_pattern_num_rows(patt: c_int) -> c_int;
    fn ft2_api_set_pattern_num_rows(patt: c_int, num_rows: c_int);
    fn ft2_api_expand_pattern(patt: c_int);
    fn ft2_api_shrink_pattern(patt: c_int);
    fn ft2_api_set_bpm(bpm: c_int);
    fn ft2_api_set_speed(speed: c_int);
    fn ft2_api_set_song_length(len: c_int);
    fn ft2_api_set_repeat_start(repstart: c_int);
    fn ft2_api_get_repeat_start() -> c_int;
    fn ft2_api_set_global_volume(vol: c_int);
    fn ft2_api_get_global_volume() -> c_int;
    fn ft2_api_insert_order(pos: c_int);
    fn ft2_api_delete_order(pos: c_int);
    fn ft2_api_set_order_pattern(pos: c_int, patt: u8);
    fn ft2_api_set_sample_loop(inst_num: c_int, smp_num: c_int, loop_type: u8, loop_start: i32, loop_length: i32) -> c_int;
    fn ft2_api_get_sample_info(inst_num: c_int, smp_num: c_int, out_info: *mut Ft2SampleInfo) -> c_int;
    fn ft2_api_trim_sample(inst_num: c_int, smp_num: c_int, start_sample: i32, end_sample: i32) -> c_int;
    fn ft2_api_normalize_sample(inst_num: c_int, smp_num: c_int) -> c_int;
    fn ft2_api_trigger_note(ch: c_int, note: u8, inst_num: u8, vol: u8);
    fn ft2_api_note_off(ch: c_int);
    fn ft2_api_get_sample_position(ch: c_int) -> c_int;
    fn ft2_api_set_channel_mute(ch: c_int, mute: bool);
    fn ft2_api_get_channel_mute(ch: c_int) -> bool;
    fn ft2_api_toggle_channel_mute(ch: c_int);
    fn ft2_api_get_channel_mutes(out_mutes: *mut bool, max_ch: c_int);
    fn ft2_api_get_envelope(inst_num: c_int, env_type: c_int, out_env: *mut Ft2Envelope) -> c_int;
    fn ft2_api_set_envelope(inst_num: c_int, env_type: c_int, in_env: *const Ft2Envelope) -> c_int;
    fn ft2_api_get_instrument_params(inst_num: c_int, out_params: *mut Ft2InstrumentParams) -> c_int;
    fn ft2_api_set_instrument_params(inst_num: c_int, in_params: *const Ft2InstrumentParams) -> c_int;
    fn ft2_api_get_scopes(out_scopes: *mut Ft2ScopeChannel, max_channels: c_int);
    fn ft2_api_set_visible_channels(count: c_int);
    fn ft2_api_get_visible_channels() -> c_int;
    fn ft2_api_get_sample_map(inst_num: c_int, out_map: *mut u8, max_notes: c_int) -> c_int;
    fn ft2_api_set_sample_map(inst_num: c_int, in_map: *const u8, max_notes: c_int) -> c_int;
    fn ft2_api_get_sample_raw(inst_num: c_int, smp_num: c_int, out_buf: *mut u8, max_bytes: c_int) -> c_int;
    fn ft2_api_instr_exists(inst_num: c_int) -> c_int;
    fn ft2_api_set_note_sample(inst_num: c_int, note: c_int, smp_num: u8) -> c_int;
    fn ft2_api_get_channel_period(ch: c_int) -> c_int;
    fn ft2_api_ensure_instrument(inst_num: c_int) -> c_int;
    fn ft2_api_set_sample_data(inst_num: c_int, smp_num: c_int, hdr: *const Ft2SampleInfo, data: *const u8, byte_len: c_int) -> c_int;

    // MIDI input layer (ft2_midi.c)
    fn ft2_midi_set_enabled(enabled: bool);
    fn ft2_midi_note_on(midi_ch: u8, note: u8, vel: u8, dev: c_int);
    fn ft2_midi_note_off(midi_ch: u8, note: u8, dev: c_int);
    fn ft2_midi_sustain(down: bool, dev: c_int);
    fn ft2_midi_pitch_bend(midi_ch: u8, value14: c_int, dev: c_int);
    fn ft2_midi_all_off(dev: c_int);
    fn ft2_midi_set_instrument(inst: u8);
    fn ft2_midi_set_record_velocity(on: bool);
    fn ft2_midi_set_record(on: bool);
    fn ft2_midi_set_polyphony_table(polyphonies: *const c_int, count: c_int);
}

#[repr(C)]
#[derive(Clone, Copy, Debug, Serialize, Deserialize, Default)]
pub struct Ft2SampleInfo {
    pub length: i32,
    pub loop_type: u8,
    pub loop_start: i32,
    pub loop_length: i32,
    pub volume: u8,
    pub fine_tune: i8,
    pub relative_note: i8,
    pub is_16bit: u8,
    pub panning: u8, // added for VXM save/load (mirrors C ft2_sample_info_t)
    pub flags: u8,   // raw sample flags byte, added for VXM save/load
}

#[repr(C)]
#[derive(Clone, Copy, Debug, Serialize, Deserialize, Default)]
pub struct Ft2Envelope {
    pub flags: u8,
    pub num_points: u8,
    pub sustain_point: u8,
    pub loop_start: u8,
    pub loop_end: u8,
    pub points: [[i16; 2]; 12],
}

#[repr(C)]
#[derive(Clone, Copy, Debug, Serialize, Deserialize, Default)]
pub struct Ft2InstrumentParams {
    pub volume: i32,
    pub panning: i32,
    pub finetune: i32,
    pub relative_note: i32,
    pub fadeout: i32,
}

#[repr(C)]
#[derive(Clone, Copy, Debug, Serialize, Deserialize, Default)]
pub struct Ft2ScopeChannel {
    pub active: u8,
    pub volume: u8,
    pub waveform: [i8; 32],
}

struct AudioState {
    _stream: Option<cpal::Stream>,
}

// --- MIDI input (hardware controllers) ---
// Up to three midir connections live here for the process lifetime; the
// set_midi_input command connects/disconnects them. The winmm backend
// delivers one complete message per callback invocation. Each connection
// owns its own midiInOpen handle, so three devices can feed the engine
// simultaneously. Every device carries its own polyphony reserve: the
// callback data is the device index into the engine's polyphony table
// (ft2_midi_set_polyphony_table), so each controller draws voices from
// its own channel range in ft2_midi.c.
const MIDI_MAX_CONNECTIONS: usize = 3; // must match FT2_MIDI_MAX_DEVICES
static MIDI_IN_CONNS: Mutex<Vec<MidiInputConnection<usize>>> = Mutex::new(Vec::new());

/// One requested MIDI input device: port name + its polyphony reserve.
#[derive(Deserialize, Clone)]
struct MidiDeviceSpec {
    name: String,
    polyphony: i32,
}

fn handle_midi_bytes(_timestamp: u64, bytes: &[u8], data: &mut usize) {
    let dev = *data as c_int;
    let mut i = 0usize;
    while i < bytes.len() {
        let status = bytes[i];
        if status & 0x80 == 0 {
            i += 1; // stray running-status data byte
            continue;
        }
        let cmd = status & 0xF0;
        let chan = (status & 0x0F) as u8;
        match cmd {
            0x90 => {
                // note on (vel 0 = note off, per spec)
                if i + 2 >= bytes.len() { break; }
                let note = bytes[i + 1];
                let vel = bytes[i + 2];
                unsafe {
                    if vel == 0 { ft2_midi_note_off(chan, note, dev); }
                    else { ft2_midi_note_on(chan, note, vel, dev); }
                }
                i += 3;
            }
            0x80 => {
                // note off
                if i + 1 >= bytes.len() { break; }
                unsafe { ft2_midi_note_off(chan, bytes[i + 1], dev); }
                i += 3;
            }
            0xB0 => {
                // control change
                if i + 2 >= bytes.len() { break; }
                let cc = bytes[i + 1];
                let val = bytes[i + 2];
                unsafe {
                    match cc {
                        64 => ft2_midi_sustain(val >= 64, dev),
                        120..=127 => ft2_midi_all_off(dev), // all-sound-off / reset-all
                        _ => {}
                    }
                }
                i += 3;
            }
            0xC0 | 0xD0 => i += 2, // program change / channel pressure: unused
            0xE0 => {
                // pitch bend: 14-bit value, LSB then MSB (8192 = centered)
                if i + 2 >= bytes.len() { break; }
                let value = (bytes[i + 1] as u16) | ((bytes[i + 2] as u16) << 7);
                unsafe { ft2_midi_pitch_bend(chan, value as c_int, dev); }
                i += 3;
            }
            _ => i += 1,            // system messages (sysex, timing clock): skip
        }
    }
}

#[tauri::command]
fn set_midi_input(
    enabled: bool,
    devices: Option<Vec<MidiDeviceSpec>>,
    default_polyphony: i32,
) -> Result<Vec<String>, String> {
    let mut guard = MIDI_IN_CONNS.lock().map_err(|e| e.to_string())?;
    guard.clear(); // dropping connections closes their ports
    if !enabled {
        unsafe {
            ft2_midi_set_enabled(false);
            ft2_midi_set_polyphony_table(std::ptr::null(), 0);
        }
        return Ok(Vec::new());
    }

    let midi_in = MidiInput::new("FT2 Clone").map_err(|e| format!("Failed to init MIDI input: {e}"))?;
    let ports = midi_in.ports();
    if ports.is_empty() {
        return Err("No MIDI input ports found".to_string());
    }
    let port_names: Vec<String> = ports
        .iter()
        .map(|p| midi_in.port_name(p).unwrap_or_else(|_| "MIDI".to_string()))
        .collect();

    // What the UI asked for: deduped, capped at MIDI_MAX_CONNECTIONS.
    // "Default"/empty entries are skipped; an empty list means "first port".
    let mut wanted: Vec<MidiDeviceSpec> = Vec::new();
    if let Some(devs) = devices.as_ref() {
        for d in devs {
            let name = d.name.trim();
            if name.is_empty() || name == "Default" {
                continue;
            }
            if wanted.len() < MIDI_MAX_CONNECTIONS && !wanted.iter().any(|w| w.name == name) {
                wanted.push(MidiDeviceSpec { name: name.to_string(), polyphony: d.polyphony });
            }
        }
    }

    // Per-device polyphony table: entry i is the voice reserve for device
    // index i. Set BEFORE connecting so callback device indices are always
    // valid. With no devices selected, the fallback ("first port") device
    // gets the configured default polyphony.
    let mut polys: Vec<c_int> = wanted
        .iter()
        .map(|d| d.polyphony.clamp(1, 32) as c_int)
        .collect();
    if polys.is_empty() {
        polys.push(default_polyphony.clamp(1, 32) as c_int);
    }
    unsafe { ft2_midi_set_polyphony_table(polys.as_ptr(), polys.len() as c_int); }
    unsafe { ft2_midi_set_enabled(true); }

    let mut connected_names: Vec<String> = Vec::new();
    let mut first_error: Option<String> = None;
    for (idx, d) in wanted.iter().enumerate() {
        let name = &d.name;
        // Find the port whose current name matches
        let mut found = None;
        for (n, p) in ports.iter().enumerate() {
            if port_names.get(n).map(|pn| pn == name).unwrap_or(false) {
                found = Some(p);
                break;
            }
        }
        match found {
            Some(port) => {
                // connect() consumes the MidiInput; on winmm it is a cheap
                // value (no system handle until connect), so recreate it per
                // device to get an independent midiInOpen handle. The callback
                // data (idx) tags every message with this device's pool index.
                let res: Result<MidiInputConnection<usize>, String> = MidiInput::new("FT2 Clone")
                    .map_err(|e| e.to_string())
                    .and_then(|mi| mi.connect(port, name, handle_midi_bytes, idx).map_err(|e| e.to_string()));
                match res {
                    Ok(conn) => {
                        eprintln!("[MIDI] connected to '{name}'");
                        connected_names.push(name.clone());
                        guard.push(conn);
                    }
                    Err(e) => {
                        let msg = format!("Failed to connect MIDI input '{name}': {e}");
                        eprintln!("[MIDI] {msg}");
                        if first_error.is_none() {
                            first_error = Some(msg);
                        }
                    }
                }
            }
            None => {
                let msg = format!("MIDI input '{name}' not found");
                eprintln!("[MIDI] {msg}");
                if first_error.is_none() {
                    first_error = Some(msg);
                }
            }
        }
    }

    // Nothing selected (or nothing matched): fall back to the first port,
    // which is the historical "Default" behaviour.
    if connected_names.is_empty() {
        let port_name = port_names[0].clone();
        let res: Result<MidiInputConnection<usize>, String> = MidiInput::new("FT2 Clone")
            .map_err(|e| e.to_string())
            .and_then(|mi| mi.connect(&ports[0], &port_name, handle_midi_bytes, 0usize).map_err(|e| e.to_string()));
        match res {
            Ok(conn) => {
                eprintln!("[MIDI] connected to '{port_name}' (default)");
                connected_names.push(port_name);
                guard.push(conn);
            }
            Err(e) => {
                let msg = format!("Failed to connect MIDI input '{port_name}': {e}");
                eprintln!("[MIDI] {msg}");
                return Err(first_error.unwrap_or(msg));
            }
        }
    }

    Ok(connected_names)
}

#[tauri::command]
fn set_midi_instrument(inst: i32) {
    unsafe { ft2_midi_set_instrument(inst.clamp(0, 128) as u8); }
}

#[tauri::command]
fn set_midi_record_velocity(on: bool) {
    unsafe { ft2_midi_set_record_velocity(on); }
}

#[tauri::command]
fn set_midi_record(on: bool) {
    unsafe { ft2_midi_set_record(on); }
}

/// Compile-time app version (Cargo.toml, kept in sync with tauri.conf.json by
/// the release flow). The UI compares it against the latest GitHub release to
/// decide whether to show the "new release" popup.
#[tauri::command]
fn get_app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

/// Open a URL in the system's default browser (used by the update alert).
#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("Only http(s) URLs can be opened".to_string());
    }
    open::that(url).map_err(|e| format!("Failed to open URL: {e}"))
}

// --- Tauri Commands ---
#[tauri::command]
fn start_playback() {
    eprintln!("[RUST IPC] start_playback invoked");
    unsafe { ft2_api_play(); }
}

#[tauri::command]
fn play_pattern() {
    eprintln!("[RUST IPC] play_pattern invoked");
    unsafe { ft2_api_play_pattern(); }
}

#[tauri::command]
fn pause_playback() {
    eprintln!("[RUST IPC] pause_playback invoked");
    unsafe { ft2_api_pause(); }
}

#[tauri::command]
async fn open_tb808(app: tauri::AppHandle) -> Result<(), String> {
    eprintln!("[RUST IPC] async open_tb808 invoked");
    if let Some(win) = app.get_webview_window("tb808") {
        eprintln!("[RUST IPC] tb808 window already exists, focusing");
        let _ = win.set_focus().map_err(|e| e.to_string())?;
        return Ok(());
    }
    eprintln!("[RUST IPC] building new tb808 window on worker thread");
    let url = tauri::WebviewUrl::App("TB-808.html".into());

    let win = tauri::WebviewWindowBuilder::new(&app, "tb808", url)
        .title("TB-808")
        .inner_size(1260.0, 700.0)
        .build()
        .map_err(|e| format!("Failed to build window: {}", e))?;

    eprintln!("[RUST IPC] tb808 window created successfully");
    let _ = win.show();
    let _ = win.set_focus();
    #[cfg(debug_assertions)]
    let _ = win.open_devtools();

    Ok(())
}

#[tauri::command]
fn close_tb808(app: tauri::AppHandle) {
    if let Some(win) = app.get_webview_window("tb808") {
        let _ = win.close();
    }
}

#[tauri::command]
fn stop_playback() {
    eprintln!("[RUST IPC] stop_playback invoked");
    unsafe { ft2_api_stop(); }
}

#[tauri::command]
fn set_playback_position(song_pos: i32, row: i32) {
    eprintln!("[RUST IPC] set_playback_position: song_pos={}, row={}", song_pos, row);
    unsafe { ft2_api_set_position(song_pos, row); }
}

#[tauri::command]
fn load_module_file(path: String) -> Result<ModuleInfo, String> {
    let bytes = fs::read(&path).map_err(|e| format!("Failed to read file {}: {}", path, e))?;
    let res = unsafe { ft2_api_load_module(bytes.as_ptr(), bytes.len()) };
    if res == 0 {
        Ok(get_module_info())
    } else {
        Err("Failed to parse module file".to_string())
    }
}

#[tauri::command]
fn load_module_bytes(data: Vec<u8>) -> Result<ModuleInfo, String> {
    let res = unsafe { ft2_api_load_module(data.as_ptr(), data.len()) };
    if res == 0 {
        Ok(get_module_info())
    } else {
        Err("Failed to parse module data".to_string())
    }
}

#[tauri::command]
fn get_module_info() -> ModuleInfo {
    fetch_module_info()
}

pub(crate) fn fetch_module_info() -> ModuleInfo {
    let mut name_buf = [0u8; 128];
    unsafe { ft2_api_get_module_name(name_buf.as_mut_ptr() as *mut c_char, name_buf.len()); }
    let name_str = std::ffi::CStr::from_bytes_until_nul(&name_buf)
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default();

    let state = fetch_full_sync_state();

    let mut instrument_names = Vec::with_capacity(128);
    for i in 1..=128 {
        let mut inst_buf = [0u8; 64];
        unsafe { ft2_api_get_instrument_name(i, inst_buf.as_mut_ptr() as *mut c_char, inst_buf.len()); }
        let inst_str = std::ffi::CStr::from_bytes_until_nul(&inst_buf)
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_default();
        instrument_names.push(inst_str);
    }

    ModuleInfo {
        name: name_str,
        song_length: state.num_orders,
        num_channels: state.num_channels,
        num_patterns: state.num_patterns,
        num_instruments: state.num_instruments,
        orders: state.orders.clone(),
        instrument_names,
    }
}

#[tauri::command]
fn get_sample_waveform(inst_num: i32, smp_num: i32, max_samples: i32) -> Vec<i8> {
    let limit = if max_samples <= 0 { 2048 } else { max_samples.min(10000) };
    let mut buf = vec![0i8; limit as usize];
    let count = unsafe { ft2_api_get_sample_data(inst_num, smp_num, buf.as_mut_ptr(), limit) };
    if count > 0 {
        buf.truncate(count as usize);
        buf
    } else {
        Vec::new()
    }
}

#[tauri::command]
fn get_sync_state() -> Ft2SyncState {
    fetch_full_sync_state()
}

#[tauri::command]
fn get_pattern_cell(patt: i32, row: i32, ch: i32) -> Ft2PatternCell {
    let mut cell = Ft2PatternCell::default();
    unsafe { ft2_api_get_pattern_cell(patt, row, ch, &mut cell); }
    cell
}

#[tauri::command]
fn set_pattern_cell(patt: i32, row: i32, ch: i32, note: u8, instr: u8, vol: u8, efx: u8, efx_param: u8) -> bool {
    let res = unsafe { ft2_api_set_pattern_cell(patt, row, ch, note, instr, vol, efx, efx_param) };
    res == 0
}

#[tauri::command]
fn get_pattern_data(patt: i32) -> Vec<Vec<Ft2PatternCell>> {
    let num_rows = unsafe { ft2_api_get_pattern_num_rows(patt) };
    let mut rows = Vec::with_capacity(num_rows as usize);

    for r in 0..num_rows {
        let mut row_cells = Vec::with_capacity(32);
        for c in 0..32 {
            let mut cell = Ft2PatternCell::default();
            unsafe { ft2_api_get_pattern_cell(patt, r, c, &mut cell); }
            row_cells.push(cell);
        }
        rows.push(row_cells);
    }
    rows
}

#[tauri::command]
fn get_pattern_num_rows(patt: i32) -> i32 {
    unsafe { ft2_api_get_pattern_num_rows(patt) }
}

#[tauri::command]
fn set_pattern_num_rows(patt: i32, num_rows: i32) {
    unsafe { ft2_api_set_pattern_num_rows(patt, num_rows); }
}

#[tauri::command]
fn set_sample_loop(inst_num: i32, smp_num: i32, loop_type: u8, loop_start: i32, loop_length: i32) -> bool {
    let res = unsafe { ft2_api_set_sample_loop(inst_num, smp_num, loop_type, loop_start, loop_length) };
    res == 0
}

#[tauri::command]
fn trim_sample(inst_num: i32, smp_num: i32, start_sample: i32, end_sample: i32) -> bool {
    let res = unsafe { ft2_api_trim_sample(inst_num, smp_num, start_sample, end_sample) };
    res == 0
}

#[tauri::command]
fn normalize_sample(inst_num: i32, smp_num: i32) -> bool {
    let res = unsafe { ft2_api_normalize_sample(inst_num, smp_num) };
    res == 0
}

#[tauri::command]
fn trigger_note(ch: i32, note: u8, inst_num: u8, vol: u8) {
    unsafe { ft2_api_trigger_note(ch, note, inst_num, vol); }
}

#[tauri::command]
fn note_off(ch: i32) {
    unsafe { ft2_api_note_off(ch); }
}

#[tauri::command]
fn get_sample_playback_position(ch: i32) -> i32 {
    unsafe { ft2_api_get_sample_position(ch) }
}

#[tauri::command]
fn toggle_channel_mute(ch: i32) -> bool {
    unsafe {
        ft2_api_toggle_channel_mute(ch);
        ft2_api_get_channel_mute(ch)
    }
}

#[tauri::command]
fn set_channel_mute(ch: i32, mute: bool) -> bool {
    unsafe {
        ft2_api_set_channel_mute(ch, mute);
        ft2_api_get_channel_mute(ch)
    }
}

#[tauri::command]
fn get_channel_mutes() -> Vec<bool> {
    let mut mutes = vec![false; 32];
    unsafe { ft2_api_get_channel_mutes(mutes.as_mut_ptr(), 32); }
    mutes
}

#[tauri::command]
fn get_sample_info(inst_num: i32, smp_num: i32) -> Ft2SampleInfo {
    let mut info = Ft2SampleInfo::default();
    unsafe { ft2_api_get_sample_info(inst_num, smp_num, &mut info); }
    info
}

#[tauri::command]
fn get_envelope(inst_num: i32, env_type: i32) -> Ft2Envelope {
    let mut env = Ft2Envelope::default();
    unsafe { ft2_api_get_envelope(inst_num, env_type, &mut env); }
    env
}

#[tauri::command]
fn set_envelope(inst_num: i32, env_type: i32, env: Ft2Envelope) -> bool {
    let res = unsafe { ft2_api_set_envelope(inst_num, env_type, &env) };
    res == 0
}

#[tauri::command]
fn get_instrument_params(inst_num: i32) -> Ft2InstrumentParams {
    let mut params = Ft2InstrumentParams::default();
    unsafe { ft2_api_get_instrument_params(inst_num, &mut params); }
    params
}

#[tauri::command]
fn set_instrument_params(inst_num: i32, params: Ft2InstrumentParams) -> bool {
    let res = unsafe { ft2_api_set_instrument_params(inst_num, &params) };
    res == 0
}

#[tauri::command]
fn get_sample_map(inst_num: i32) -> Vec<u8> {
    let mut map = vec![0u8; 96];
    unsafe { ft2_api_get_sample_map(inst_num, map.as_mut_ptr(), 96); }
    map
}

#[tauri::command]
fn set_sample_map(inst_num: i32, map: Vec<u8>) -> bool {
    let res = unsafe { ft2_api_set_sample_map(inst_num, map.as_ptr(), map.len().min(96) as c_int) };
    res == 0
}

#[tauri::command]
fn set_note_sample(inst_num: i32, note: i32, smp_num: u8) -> bool {
    let res = unsafe { ft2_api_set_note_sample(inst_num, note, smp_num) };
    res == 0
}

#[tauri::command]
fn get_scopes() -> Vec<Ft2ScopeChannel> {
    let mut buf = [Ft2ScopeChannel::default(); 32];
    unsafe { ft2_api_get_scopes(buf.as_mut_ptr(), 32); }
    buf.to_vec()
}

#[tauri::command]
fn set_visible_channels(count: i32) {
    unsafe { ft2_api_set_visible_channels(count); }
}

#[tauri::command]
fn get_visible_channels() -> i32 {
    unsafe { ft2_api_get_visible_channels() }
}

#[tauri::command]
fn set_interpolation(interpolation_type: i32) {
    unsafe { ft2_api_set_interpolation(interpolation_type); }
}

#[tauri::command]
fn set_bpm(bpm: i32) {
    unsafe { ft2_api_set_bpm(bpm); }
}

#[tauri::command]
fn set_speed(speed: i32) {
    unsafe { ft2_api_set_speed(speed); }
}

#[tauri::command]
fn set_song_length(len: i32) {
    eprintln!("[RUST IPC] set_song_length: len={}", len);
    unsafe { ft2_api_set_song_length(len); }
}

#[tauri::command]
fn set_repeat_start(repstart: i32) {
    unsafe { ft2_api_set_repeat_start(repstart); }
}

#[tauri::command]
fn get_repeat_start() -> i32 {
    unsafe { ft2_api_get_repeat_start() }
}

#[tauri::command]
fn set_global_volume(vol: i32) {
    unsafe { ft2_api_set_global_volume(vol); }
}

#[tauri::command]
fn get_global_volume() -> i32 {
    unsafe { ft2_api_get_global_volume() }
}

#[tauri::command]
fn insert_order(pos: i32) {
    eprintln!("[RUST IPC] insert_order: pos={}", pos);
    unsafe { ft2_api_insert_order(pos); }
}

#[tauri::command]
fn delete_order(pos: i32) {
    eprintln!("[RUST IPC] delete_order: pos={}", pos);
    unsafe { ft2_api_delete_order(pos); }
}

#[tauri::command]
fn set_order_pattern(pos: i32, patt: u8) {
    eprintln!("[RUST IPC] set_order_pattern: pos={}, patt={}", pos, patt);
    unsafe { ft2_api_set_order_pattern(pos, patt); }
}

#[tauri::command]
fn expand_pattern(patt: i32) {
    unsafe { ft2_api_expand_pattern(patt); }
}

#[tauri::command]
fn shrink_pattern(patt: i32) {
    unsafe { ft2_api_shrink_pattern(patt); }
}

#[tauri::command]
fn get_sample_name(inst_num: i32, smp_num: i32) -> String {
    let mut buf = [0u8; 64];
    unsafe { ft2_api_get_sample_name(inst_num, smp_num, buf.as_mut_ptr() as *mut c_char, buf.len()); }
    std::ffi::CStr::from_bytes_until_nul(&buf)
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default()
}

#[tauri::command]
fn get_sample_length(inst_num: i32, smp_num: i32) -> i32 {
    unsafe { ft2_api_get_sample_length(inst_num, smp_num) }
}

#[cfg(target_os = "linux")]
fn suppress_alsa_stderr() {
    unsafe {
        extern "C" {
            fn snd_lib_error_set_handler(handler: *const std::ffi::c_void);
        }
        snd_lib_error_set_handler(std::ptr::null());
    }
}

#[cfg(not(target_os = "linux"))]
fn suppress_alsa_stderr() {}

#[tauri::command]
fn get_audio_devices() -> Vec<String> {
    suppress_alsa_stderr();
    let host = cpal::default_host();
    let mut devices = Vec::new();
    if let Ok(output_devices) = host.output_devices() {
        for dev in output_devices {
            if let Ok(name) = dev.name() {
                devices.push(name);
            }
        }
    }
    devices
}

// ---------------------------------------------------------------------------
// VST2 post-processing FX (see vst2.rs)
// ---------------------------------------------------------------------------

#[tauri::command]
fn vst_scan() -> Vec<vst2::ScanEntry> {
    vst2::scan()
}

#[tauri::command]
fn vst_load(path: String) -> Result<vst2::EffectInfo, String> {
    vst2::load(&path)
}

#[tauri::command]
fn vst_unload(index: usize) -> Result<(), String> {
    vst2::unload(index)
}

#[tauri::command]
fn vst_list() -> Vec<vst2::EffectInfo> {
    vst2::list()
}

#[tauri::command]
fn vst_set_param(effect_index: usize, param_index: usize, value: f32) -> Result<(), String> {
    vst2::set_param(effect_index, param_index, value)
}

#[tauri::command]
fn vst_set_enabled(effect_index: usize, enabled: bool) -> Result<(), String> {
    vst2::set_enabled(effect_index, enabled)
}

#[tauri::command]
fn get_midi_input_devices() -> Vec<String> {
    suppress_alsa_stderr();
    let mut names = Vec::new();
    if let Ok(midi_in) = MidiInput::new("FT2 Clone Input") {
        for port in midi_in.ports() {
            if let Ok(name) = midi_in.port_name(&port) {
                names.push(name);
            }
        }
    }
    names
}

fn clean_path_buf(path: &Path) -> String {
    let s = path.to_string_lossy().to_string();
    #[cfg(target_os = "windows")]
    if let Some(stripped) = s.strip_prefix(r"\\?\") {
        return stripped.to_string();
    }
    s
}

fn resolve_path(dir_path: &str) -> Result<PathBuf, String> {
    let target = if dir_path.trim().is_empty() || dir_path == "." {
        std::env::current_dir().map_err(|e| format!("Failed to get current dir: {}", e))?
    } else {
        PathBuf::from(dir_path)
    };

    let canonical = fs::canonicalize(&target).unwrap_or(target);
    Ok(canonical)
}

#[tauri::command]
fn list_directory(dir_path: String) -> Result<DirectoryResult, String> {
    let target = resolve_path(&dir_path)?;

    let entries_dir = fs::read_dir(&target).map_err(|e| format!("Error reading directory {}: {}", target.display(), e))?;
    let mut entries = Vec::new();

    for entry in entries_dir.flatten() {
        let meta = entry.metadata().ok();
        let is_dir = meta.as_ref().map(|m| m.is_dir()).unwrap_or(false);
        let size = meta.as_ref().map(|m| m.len()).unwrap_or(0);
        let name = entry.file_name().to_string_lossy().to_string();
        let path = clean_path_buf(&entry.path());

        entries.push(FileEntryInfo { name, path, is_dir, size });
    }

    entries.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase())));

    let parent_path = target.parent().map(|p| clean_path_buf(p));
    let current_path = clean_path_buf(&target);

    Ok(DirectoryResult {
        current_path,
        parent_path,
        entries,
    })
}

#[tauri::command]
fn create_directory(parent_path: String, name: String) -> Result<String, String> {
    if name.trim().is_empty() {
        return Err("Directory name cannot be empty".to_string());
    }
    let parent = resolve_path(&parent_path)?;
    let new_dir = parent.join(name.trim());
    fs::create_dir_all(&new_dir).map_err(|e| format!("Failed to create directory: {}", e))?;
    Ok(clean_path_buf(&new_dir))
}

#[tauri::command]
fn delete_entry(path: String) -> Result<bool, String> {
    let p = Path::new(&path);
    if !p.exists() {
        return Err("File or directory does not exist".to_string());
    }
    if p.is_dir() {
        fs::remove_dir_all(p).map_err(|e| format!("Failed to delete directory: {}", e))?;
    } else {
        fs::remove_file(p).map_err(|e| format!("Failed to delete file: {}", e))?;
    }
    Ok(true)
}

#[tauri::command]
fn rename_entry(old_path: String, new_path: String) -> Result<bool, String> {
    let old_p = Path::new(&old_path);
    let new_p = Path::new(&new_path);
    if !old_p.exists() {
        return Err("Source file/folder does not exist".to_string());
    }
    fs::rename(old_p, new_p).map_err(|e| format!("Failed to rename: {}", e))?;
    Ok(true)
}

#[tauri::command]
fn get_home_dir() -> Result<String, String> {
    let home = std::env::var("HOME")
        .or_else(|_| std::env::var("USERPROFILE"))
        .or_else(|_| std::env::current_dir().map(|p| p.to_string_lossy().to_string()))
        .map_err(|e| format!("Could not find home dir: {}", e))?;
    let path = resolve_path(&home)?;
    Ok(clean_path_buf(&path))
}

#[tauri::command]
fn toggle_fullscreen(window: tauri::Window) -> Result<bool, String> {
    let is_full = window.is_fullscreen().map_err(|e| e.to_string())?;
    let target = !is_full;
    window.set_fullscreen(target).map_err(|e| e.to_string())?;
    Ok(target)
}

fn init_cpal_audio() -> Option<cpal::Stream> {
    suppress_alsa_stderr();
    let host = cpal::default_host();
    let device = host.default_output_device()?;
    let config = match device.default_output_config() {
        Ok(c) => c,
        Err(e) => {
            eprintln!("Failed to get default output config: {}", e);
            return None;
        }
    };
    let sample_rate = config.sample_rate().0;

    unsafe { ft2_api_init(sample_rate as c_int); }
    vst2::set_audio_config(sample_rate as u32, 0);

    let sample_format = config.sample_format();
    let stream_config: cpal::StreamConfig = config.into();
    let num_channels = stream_config.channels as usize;

    let stream_res = match sample_format {
        cpal::SampleFormat::F32 => device.build_output_stream(
            &stream_config,
            move |data: &mut [f32], _| {
                let num_frames = if num_channels > 0 { data.len() / num_channels } else { data.len() / 2 };
                if num_frames > 0 {
                    unsafe { ft2_api_render_interleaved(data.as_mut_ptr(), num_frames as c_int); }
                    vst2::process_master(data, num_frames);
                    RENDER_COUNTER.fetch_add(1, Ordering::Relaxed);
                    LAST_AUDIO_TIME.store(current_time_millis(), Ordering::Relaxed);
                }
            },
            |_err| {
                // Ignore CPAL errors to prevent ALSA POLLERR log spam on underruns
            },
            None,
        ),
        cpal::SampleFormat::I16 => device.build_output_stream(
            &stream_config,
            move |data: &mut [i16], _| {
                let num_frames = if num_channels > 0 { data.len() / num_channels } else { data.len() / 2 };
                if num_frames > 0 {
                    let mut f32_buf = vec![0.0f32; num_frames * 2];
                    unsafe { ft2_api_render_interleaved(f32_buf.as_mut_ptr(), num_frames as c_int); }
                    vst2::process_master(&mut f32_buf, num_frames);
                    RENDER_COUNTER.fetch_add(1, Ordering::Relaxed);
                    LAST_AUDIO_TIME.store(current_time_millis(), Ordering::Relaxed);
                    let samples_to_copy = data.len().min(f32_buf.len());
                    for i in 0..samples_to_copy {
                        let s = (f32_buf[i] * 32767.0).clamp(-32768.0, 32767.0);
                        data[i] = s as i16;
                    }
                }
            },
            |_err| {
                // Ignore CPAL errors to prevent ALSA POLLERR log spam on underruns
            },
            None,
        ),
        cpal::SampleFormat::U16 => device.build_output_stream(
            &stream_config,
            move |data: &mut [u16], _| {
                let num_frames = if num_channels > 0 { data.len() / num_channels } else { data.len() / 2 };
                if num_frames > 0 {
                    let mut f32_buf = vec![0.0f32; num_frames * 2];
                    unsafe { ft2_api_render_interleaved(f32_buf.as_mut_ptr(), num_frames as c_int); }
                    vst2::process_master(&mut f32_buf, num_frames);
                    RENDER_COUNTER.fetch_add(1, Ordering::Relaxed);
                    LAST_AUDIO_TIME.store(current_time_millis(), Ordering::Relaxed);
                    let samples_to_copy = data.len().min(f32_buf.len());
                    for i in 0..samples_to_copy {
                        let s = (f32_buf[i] * 32767.0 + 32768.0).clamp(0.0, 65535.0);
                        data[i] = s as u16;
                    }
                }
            },
            |_err| {
                // Ignore CPAL errors to prevent ALSA POLLERR log spam on underruns
            },
            None,
        ),
        _ => return None,
    };

    match stream_res {
        Ok(stream) => Some(stream),
        Err(err) => {
            eprintln!("Failed to build CPAL output stream: {}", err);
            None
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    unsafe {
        ft2_api_init(48000);
    }

    let audio_stream = init_cpal_audio();
    let has_audio = audio_stream.is_some();
    HAS_AUDIO.store(has_audio, Ordering::Relaxed);
    if let Some(ref stream) = audio_stream {
        let _ = stream.play();
    }
    let _audio_state = AudioState { _stream: audio_stream };

    tauri::Builder::default()
        .setup(|app| {
            let app_handle = app.handle().clone();

            // Main window devtools setup
            #[cfg(debug_assertions)]
            if let Some(main_win) = app_handle.get_webview_window("main") {
                main_win.open_devtools();
            }

            // 60Hz Engine Sync Thread
            std::thread::spawn(move || {
                let mut dummy_buf = vec![0.0f32; 4096];
                let mut last_tick_time = std::time::Instant::now();
                let mut last_render_counter = 0u64;

                loop {
                    std::thread::sleep(Duration::from_millis(16)); // ~60fps

                    let now = std::time::Instant::now();
                    let elapsed = now.duration_since(last_tick_time);
                    last_tick_time = now;

                    let mut state = fetch_full_sync_state();

                    // Check if CPAL audio stream is actively rendering audio buffers
                    let now_ms = current_time_millis();
                    let last_audio_ms = LAST_AUDIO_TIME.load(Ordering::Relaxed);
                    let current_counter = RENDER_COUNTER.load(Ordering::Relaxed);

                    let cpal_active = HAS_AUDIO.load(Ordering::Relaxed)
                        && (now_ms.saturating_sub(last_audio_ms) < 300)
                        && (current_counter != last_render_counter);

                    last_render_counter = current_counter;

                    if !cpal_active && state.is_playing {
                        let samples_needed = ((elapsed.as_secs_f64() * 48000.0) as usize).clamp(128, 4096);
                        if dummy_buf.len() < samples_needed * 2 {
                            dummy_buf.resize(samples_needed * 2, 0.0);
                        }
                        unsafe {
                            ft2_api_render_interleaved(dummy_buf.as_mut_ptr(), samples_needed as c_int);
                        }
                        state = fetch_full_sync_state();
                    }

                    let _ = app_handle.emit("sync-state", state);
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            start_playback,
            play_pattern,
            pause_playback,
            stop_playback,
            open_tb808,
            close_tb808,
            set_playback_position,
            load_module_file,
            load_module_bytes,
            get_module_info,
            get_sample_waveform,
            get_sync_state,
            get_pattern_cell,
            set_pattern_cell,
            get_pattern_data,
            get_pattern_num_rows,
            set_pattern_num_rows,
            expand_pattern,
            shrink_pattern,
            set_bpm,
            set_speed,
            set_song_length,
            set_repeat_start,
            get_repeat_start,
            set_global_volume,
            get_global_volume,
            insert_order,
            delete_order,
            set_order_pattern,
            set_sample_loop,
            trim_sample,
            normalize_sample,
            trigger_note,
            note_off,
            get_sample_playback_position,
            toggle_channel_mute,
            set_channel_mute,
            get_channel_mutes,
            get_sample_info,
            set_interpolation,
            get_sample_name,
            get_sample_length,
            get_audio_devices,
            get_midi_input_devices,
            set_midi_input,
            set_midi_instrument,
            set_midi_record_velocity,
            set_midi_record,
            get_app_version,
            open_url,
            list_directory,
            create_directory,
            delete_entry,
            rename_entry,
            get_home_dir,
            toggle_fullscreen,
            get_envelope,
            set_envelope,
            get_instrument_params,
            set_instrument_params,
            get_scopes,
            set_visible_channels,
            get_visible_channels,
            get_sample_map,
            set_sample_map,
            set_note_sample,
            vxm::save_vxm,
            vxm::load_vxm,
            vst_scan,
            vst_load,
            vst_unload,
            vst_list,
            vst_set_param,
            vst_set_enabled
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Mutex, MutexGuard};

    // The C engine keeps process-global state (song, pattern buffers, voices),
    // so engine-touching tests must not run concurrently: one test's
    // load_module/freeAllPatterns can free buffers another test reads or writes.
    static ENGINE_TEST_LOCK: Mutex<()> = Mutex::new(());

    fn lock_engine() -> MutexGuard<'static, ()> {
        // Recover from poisoning so one failed test doesn't cascade.
        ENGINE_TEST_LOCK.lock().unwrap_or_else(|e| e.into_inner())
    }

    // ft2_audio_render_float mixes into an internal buffer sized maxSamplesPerTick
    // (~15001 samples at MAX_WAV_RENDER_FREQ=192000 / MIN_BPM=32): a single call
    // with a larger numFrames writes out of bounds (heap corruption). Render in
    // chunks that respect the engine's per-call contract. NOTE: numFrames is in
    // FRAMES; each frame consumes 2 floats (stereo), so the float offset advances
    // by 2*n per call.
    fn render_chunked(buf: &mut [f32]) {
        const CHUNK_FRAMES: usize = 2048;
        let total_frames = buf.len() / 2;
        let mut off_frames = 0;
        while off_frames < total_frames {
            let n = CHUNK_FRAMES.min(total_frames - off_frames);
            unsafe { ft2_api_render_interleaved(buf.as_mut_ptr().add(off_frames * 2) as *mut f32, n as i32) };
            off_frames += n;
        }
    }

    #[test]
    fn test_sync_state_initialization() {
        let _engine = lock_engine();
        unsafe { ft2_api_init(48000); }
        let state = get_sync_state();
        assert_eq!(state.speed, 6);
        assert_eq!(state.bpm, 125);
        assert_eq!(state.num_channels, 8);
    }

    #[test]
    fn test_pattern_cell_get_set() {
        let _engine = lock_engine();
        unsafe { ft2_api_init(48000); }
        let ok = set_pattern_cell(0, 5, 2, 48, 1, 64, 0x0F, 0x06);
        assert!(ok);

        let cell = get_pattern_cell(0, 5, 2);
        assert_eq!(cell.note, 48);
        assert_eq!(cell.instr, 1);
        assert_eq!(cell.vol, 64);
        assert_eq!(cell.efx, 0x0F);
        assert_eq!(cell.efx_param, 0x06);
    }

    #[test]
    fn test_sample_map_get_set() {
        let _engine = lock_engine();
        unsafe { ft2_api_init(48000); }
        let initial_map = get_sample_map(1);
        assert_eq!(initial_map.len(), 96);
        assert_eq!(initial_map[0], 0);

        let ok = set_note_sample(1, 10, 5);
        assert!(ok);

        let updated_map = get_sample_map(1);
        assert_eq!(updated_map[9], 5); // note 10 is index 9
    }

    #[test]
    fn test_deadlock_xm_all_samples() {
        let _engine = lock_engine();
        unsafe { ft2_api_init(48000); }
        let bytes = std::fs::read("../deadlock.xm").expect("Failed to read deadlock.xm");
        let res = unsafe { ft2_api_load_module(bytes.as_ptr(), bytes.len()) };
        assert_eq!(res, 0);
        let info = get_module_info();
        println!("Loaded module: {}", info.name);
        for i in 1..=128 {
            for s in 0..16 {
                let len = unsafe { ft2_api_get_sample_length(i, s) };
                if len > 0 {
                    let name = get_sample_name(i, s);
                    println!("Inst {:02X} Smp {:02X}: len={}, name='{}'", i, s, len, name);
                }
            }
        }
    }

    #[test]
    fn test_pattern_num_rows() {
        let _engine = lock_engine();
        unsafe { ft2_api_init(48000); }
        set_pattern_num_rows(0, 32);
        assert_eq!(get_pattern_num_rows(0), 32);
        set_pattern_num_rows(0, 64);
        assert_eq!(get_pattern_num_rows(0), 64);
    }

    #[test]
    fn test_midi_note_on_maps_and_records() {
        let _engine = lock_engine();
        unsafe { ft2_api_init(48000); }
        set_song_length(1);
        unsafe {
            ft2_midi_set_enabled(true);
            let polys = [8i32];
            ft2_midi_set_polyphony_table(polys.as_ptr(), 1);
            ft2_midi_set_record(true);
        }
        unsafe { ft2_api_play(); }
        unsafe { ft2_midi_note_on(0, 60, 127, 0); } // middle C -> FT2 note 49 (C-4)

        // The MIDI voice pool starts above the module's 8 channels
        let cell = get_pattern_cell(0, 0, 8);
        assert_eq!(cell.note, 49);
        assert_eq!(cell.instr, 1);
        assert_eq!(cell.vol, 0x50); // vel 127 -> volume 64 -> volume column 0x50

        let state = get_sync_state();
        assert_eq!(state.num_channels, 16); // 8 module channels + 8 MIDI voices

        unsafe {
            ft2_midi_note_off(0, 60, 0);
            ft2_midi_set_record(false);
            ft2_midi_set_enabled(false);
            ft2_api_stop();
        }
    }

    #[test]
    fn test_midi_pitch_bend_offsets_period() {
        let _engine = lock_engine();
        unsafe { ft2_api_init(48000); }
        set_song_length(1);
        // playTone() only triggers a voice when the instrument's sample has
        // data, so give instrument 1 a real (silent) 8-bit sample first.
        assert_eq!(unsafe { ft2_api_ensure_instrument(1) }, 1);
        let mut hdr = Ft2SampleInfo::default();
        hdr.length = 2048;
        let sample_data = vec![0x80u8; 2048]; // 8-bit unsigned silence
        assert_eq!(
            unsafe { ft2_api_set_sample_data(1, 0, &hdr, sample_data.as_ptr(), sample_data.len() as c_int) },
            0
        );
        unsafe {
            ft2_midi_set_enabled(true);
            // Two devices of 8 voices each: dev 0 pool = channels 8..15,
            // dev 1 pool = channels 16..23 (module owns 0..7).
            let polys = [8i32, 8];
            ft2_midi_set_polyphony_table(polys.as_ptr(), 2);
        }
        unsafe { ft2_api_play(); }

        // Middle C -> FT2 note 49, on dev 0's channel.
        unsafe { ft2_midi_note_on(0, 60, 127, 0); }
        const CH0: c_int = 8;
        const CH1: c_int = 16;
        let p_center = unsafe { ft2_api_get_channel_period(CH0) };
        assert!(p_center > 0, "expected a base period for the MIDI voice");

        // Wheel fully up: +2 semitones -> period scales by 2^(-2/12) (~0.891).
        unsafe { ft2_midi_pitch_bend(0, 16383, 0); }
        let expected_up = (p_center as f64 * (2.0f64).powf(-2.0 / 12.0)).round() as i32;
        let p_up = unsafe { ft2_api_get_channel_period(CH0) };
        assert!((p_up - expected_up).abs() <= 2, "bend up: got {p_up}, expected ~{expected_up}");

        // Wheel fully down: -2 semitones -> period scales by 2^(+2/12) (~1.122).
        unsafe { ft2_midi_pitch_bend(0, 0, 0); }
        let expected_down = (p_center as f64 * (2.0f64).powf(2.0 / 12.0)).round() as i32;
        let p_down = unsafe { ft2_api_get_channel_period(CH0) };
        assert!((p_down - expected_down).abs() <= 2, "bend down: got {p_down}, expected ~{expected_down}");

        // Back to center: exact base period again.
        unsafe { ft2_midi_pitch_bend(0, 8192, 0); }
        assert_eq!(unsafe { ft2_api_get_channel_period(CH0) }, p_center);

        // Bend is per device: dev 1's voice must not move.
        unsafe { ft2_midi_note_on(0, 60, 127, 1); }
        let p1_center = unsafe { ft2_api_get_channel_period(CH1) };
        assert!(p1_center > 0);
        unsafe { ft2_midi_pitch_bend(0, 16383, 0); }
        assert_eq!(unsafe { ft2_api_get_channel_period(CH1) }, p1_center, "dev 1 voice must be unaffected by dev 0's wheel");
        assert!(unsafe { ft2_api_get_channel_period(CH0) } < p_center);

        // A note triggered while the wheel is bent starts out bent.
        unsafe { ft2_midi_pitch_bend(0, 8192, 0); }
        unsafe { ft2_midi_note_on(0, 60, 127, 0); } // retrigger: reuses CH0
        assert_eq!(unsafe { ft2_api_get_channel_period(CH0) }, p_center);
        unsafe { ft2_midi_pitch_bend(0, 16383, 0); }
        unsafe { ft2_midi_note_on(0, 60, 127, 0); }
        let p_retrigger = unsafe { ft2_api_get_channel_period(CH0) };
        assert!((p_retrigger - expected_up).abs() <= 2, "retrigger while bent: got {p_retrigger}, expected ~{expected_up}");

        unsafe {
            ft2_midi_pitch_bend(0, 8192, 0);
            ft2_midi_note_off(0, 60, 0);
            ft2_midi_note_off(0, 60, 1);
            ft2_midi_set_enabled(false);
            ft2_api_stop();
        }
    }

    #[test]
    fn test_load_module_invalid_bytes() {
        let _engine = lock_engine();
        unsafe { ft2_api_init(48000); }
        let result = load_module_bytes(vec![0; 100]);
        assert!(result.is_err());
    }

    #[test]
    fn test_load_module_minimal_xm() {
        let _engine = lock_engine();
        unsafe { ft2_api_init(48000); }
        let mut data = vec![0u8; 336];
        data[0..17].copy_from_slice(b"Extended Module: ");
        data[37] = 0x1A;
        // headerSize = 276
        data[60..64].copy_from_slice(&276u32.to_le_bytes());
        // numOrders = 1
        data[64..66].copy_from_slice(&1u16.to_le_bytes());
        // numChannels = 4
        data[68..70].copy_from_slice(&4u16.to_le_bytes());
        // numPatterns = 1
        data[70..72].copy_from_slice(&1u16.to_le_bytes());
        // numInstr = 0
        data[72..74].copy_from_slice(&0u16.to_le_bytes());
        // speed = 6, bpm = 125
        data[76..78].copy_from_slice(&6u16.to_le_bytes());
        data[78..80].copy_from_slice(&125u16.to_le_bytes());

        let result = load_module_bytes(data);
        assert!(result.is_ok());
    }

    #[test]
    fn test_vxm_roundtrip_deadlock() {
        let _engine = lock_engine();
        unsafe { ft2_api_init(48000); }
        let bytes = std::fs::read("../deadlock.xm").expect("Failed to read deadlock.xm");
        let res = unsafe { ft2_api_load_module(bytes.as_ptr(), bytes.len()) };
        assert_eq!(res, 0);

        let before = get_module_info();
        assert!(!before.name.is_empty());

        // Resonance envelope API round-trip on instrument 1 (envType 2).
        let mut res_env = Ft2Envelope::default();
        res_env.flags = 1; // ENV_ENABLED
        res_env.num_points = 3;
        res_env.points[0] = [0, 0];
        res_env.points[1] = [50, 64];
        res_env.points[2] = [100, 0];
        assert_eq!(unsafe { ft2_api_set_envelope(1, 2, &res_env) }, 0);
        let mut got_env = Ft2Envelope::default();
        assert_eq!(unsafe { ft2_api_get_envelope(1, 2, &mut got_env) }, 0);
        assert_eq!(got_env.flags, 1);
        assert_eq!(got_env.num_points, 3);
        assert_eq!(got_env.points[1], [50, 64]);

        // Snapshot a few pattern cells + one sample's raw audio for comparison.
        let mut sample_cells: Vec<(i32, i32, i32, Ft2PatternCell)> = Vec::new();
        for (patt, row, ch) in [(0, 0, 0), (0, 5, 1), (1, 10, 2), (5, 3, 3)] {
            let cell = get_pattern_cell(patt, row, ch);
            sample_cells.push((patt, row, ch, cell));
        }

        let mut raw_probe: Option<(i32, i32, Vec<u8>)> = None;
        'find_sample: for inst in 1..=128 {
            for smp in 0..16 {
                let len = unsafe { ft2_api_get_sample_length(inst, smp) };
                if len > 0 {
                    let max_bytes = (len as i64 * 2) as usize;
                    let mut buf = vec![0u8; max_bytes];
                    let got = unsafe { ft2_api_get_sample_raw(inst, smp, buf.as_mut_ptr(), max_bytes as i32) };
                    assert!(got > 0);
                    buf.truncate(got as usize);
                    raw_probe = Some((inst, smp, buf));
                    break 'find_sample;
                }
            }
        }
        assert!(raw_probe.is_some(), "deadlock.xm should contain at least one sample");

        // Save with a TB-808 JSON blob, then load it back.
        let tb808_json = r#"{"version":"TB808-1.0","bpm":125,"basicBanks":[],"fillBanks":[],"songTrack":[]}"#;
        let out_path = std::env::temp_dir().join("vxm_roundtrip_test.vxm");
        let out_str = out_path.to_string_lossy().to_string();
        let summary = vxm::save_vxm(out_str.clone(), Some(tb808_json.to_string())).expect("save_vxm failed");
        assert!(summary.patterns > 0);
        assert!(summary.instruments > 0);
        assert!(summary.samples > 0);
        assert!(summary.tb808);
        assert!(out_path.exists());

        let loaded = vxm::load_vxm(out_str.clone()).expect("load_vxm failed");
        assert!(loaded.tb808.is_some());
        let after = loaded.info;

        // Song-level state survived.
        assert_eq!(after.name, before.name);
        assert_eq!(after.song_length, before.song_length);
        assert_eq!(after.num_channels, before.num_channels);
        assert_eq!(after.orders, before.orders);

        // Pattern cells survived.
        for (patt, row, ch, cell) in &sample_cells {
            let got = get_pattern_cell(*patt, *row, *ch);
            assert_eq!(got.note, cell.note, "patt {} row {} ch {} note", patt, row, ch);
            assert_eq!(got.instr, cell.instr, "patt {} row {} ch {} instr", patt, row, ch);
            assert_eq!(got.vol, cell.vol, "patt {} row {} ch {} vol", patt, row, ch);
            assert_eq!(got.efx, cell.efx, "patt {} row {} ch {} efx", patt, row, ch);
            assert_eq!(got.efx_param, cell.efx_param, "patt {} row {} ch {} efx_param", patt, row, ch);
        }

        // Resonance envelope survived the VXM round-trip.
        let mut got_env = Ft2Envelope::default();
        assert_eq!(unsafe { ft2_api_get_envelope(1, 2, &mut got_env) }, 0);
        assert_eq!(got_env.flags, 1);
        assert_eq!(got_env.num_points, 3);
        assert_eq!(got_env.points[1], [50, 64]);

        // Sample audio survived byte-for-byte.
        let (inst, smp, expected) = raw_probe.unwrap();
        let max_bytes = expected.len();
        let mut buf = vec![0u8; max_bytes + 16];
        let got = unsafe { ft2_api_get_sample_raw(inst, smp, buf.as_mut_ptr(), (max_bytes + 16) as i32) };
        assert_eq!(got as usize, expected.len(), "sample {} of instrument {} length", smp, inst);
        assert_eq!(&buf[..got as usize], &expected[..]);

        let _ = std::fs::remove_file(&out_path);
    }

    #[test]
    fn test_resonance_filter_modulates_output() {
        let _engine = lock_engine();
        unsafe { ft2_api_init(48000); }
        let bytes = std::fs::read("../deadlock.xm").expect("Failed to read deadlock.xm");
        assert_eq!(unsafe { ft2_api_load_module(bytes.as_ptr(), bytes.len()) }, 0);

        // Find an instrument whose note 49 maps to a non-empty sample.
        let mut test_inst: i32 = 0;
        'find: for inst in 1..=128i32 {
            if unsafe { ft2_api_instr_exists(inst) } == 0 { continue; }
            let mut map = [0u8; 96];
            unsafe { ft2_api_get_sample_map(inst, map.as_mut_ptr(), 96) };
            let smp = map[48] as i32; // note 49 -> LUT index 48
            if smp >= 0 && smp < 16 && unsafe { ft2_api_get_sample_length(inst, smp) } > 0 {
                test_inst = inst;
                break 'find;
            }
        }
        assert!(test_inst > 0, "deadlock.xm should map note 49 to a sample on some instrument");
        eprintln!("[filter-test] using instrument {}", test_inst);

        // Enable the resonance envelope (flat, value 16 -> cutoff ~190 Hz at 48k).
        let mut env = Ft2Envelope::default();
        env.flags = 1; // ENV_ENABLED
        env.num_points = 2;
        env.points[0] = [0, 16];
        env.points[1] = [32000, 16];

        // Baseline first: bypassed render (envelope disabled).
        env.flags = 0;
        assert_eq!(unsafe { ft2_api_set_envelope(test_inst, 2, &env) }, 0);
        trigger_note(0, 49, test_inst as u8, 64);
        let mut bypassed = vec![0.0f32; 24000 * 2];
        render_chunked(&mut bypassed);
        eprintln!("[filter-test] bypassed render done");

        // Filtered render (envelope enabled).
        env.flags = 1;
        assert_eq!(unsafe { ft2_api_set_envelope(test_inst, 2, &env) }, 0);
        eprintln!("[filter-test] envelope set");
        trigger_note(0, 49, test_inst as u8, 64);
        eprintln!("[filter-test] note triggered");
        let mut filtered = vec![0.0f32; 24000 * 2];
        render_chunked(&mut filtered);
        eprintln!("[filter-test] filtered render done");

        let energy = |buf: &[f32]| {
            let mut sum = 0.0f64;
            for &s in buf {
                assert!(s.is_finite(), "non-finite sample in render");
                sum += (s as f64) * (s as f64);
            }
            sum
        };
        let e_filt = energy(&filtered);
        let e_bypass = energy(&bypassed);
        assert!(e_bypass > 0.0, "bypassed render is silent");
        assert!(e_filt > 0.0, "filtered render is silent");
        assert!(
            (e_filt - e_bypass).abs() > 0.01 * e_bypass,
            "filter had no audible effect (filtered={:.6}, bypassed={:.6})",
            e_filt, e_bypass
        );

        note_off(0);
    }
}
