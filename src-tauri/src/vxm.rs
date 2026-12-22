//! VXM project file format (.vxm) — a JSON container holding the complete FT2
//! engine state (song params, orders, patterns, instruments incl. volume /
//! panning / resonance envelopes, samples with raw audio) plus an optional
//! TB-808 drum-machine JSON section.
//!
//! Schema (version 1):
//! {
//!   "format": "VXM", "version": 1, "saved_at_ms": <epoch ms>,
//!   "module": {
//!     "name", "bpm", "speed", "initial_speed", "num_channels",
//!     "global_volume", "song_length", "repeat_start",
//!     "orders": [u8; song_length],
//!     "patterns": [{ "patt", "rows", "cells_b64" }],
//!     "instruments": [{ "num", "name", "volume", "panning", "finetune",
//!                       "relative_note", "fadeout", "vol_env", "pan_env", "res_env",
//!                       "sample_map_b64",
//!                       "samples": [{ "num", "name", "length", "loop_type",
//!                          "loop_start", "loop_length", "volume", "finetune",
//!                          "flags", "panning", "relative_note", "data_b64" }] }]
//!   },
//!   "tb808": <TB-808 exportJSON object> | null
//! }
//!
//! Pattern cells are a flat row-major blob of note_t (5 bytes: note, instr,
//! vol, efx, efx_param) with a MAX_CHANNELS (32) engine stride, trimmed to the
//! module's channel count; sample audio is the engine's absolute-sample storage
//! (1 byte/sample 8-bit, 2 bytes/sample 16-bit little-endian).

use serde::{Deserialize, Serialize};
use std::ffi::{c_char, c_int, CString};
use std::fs;
use std::time::{SystemTime, UNIX_EPOCH};

use crate::{Ft2Envelope, Ft2InstrumentParams, Ft2SampleInfo, ModuleInfo};

// ---------------------------------------------------------------------------
// FFI
// ---------------------------------------------------------------------------

#[repr(C)]
#[derive(Clone, Copy, Default)]
pub struct Ft2SongParams {
    pub name: [c_char; 21],
    pub bpm: i32,
    pub speed: i32,
    pub initial_speed: i32,
    pub num_channels: i32,
    pub global_volume: i32,
    pub song_length: i32,
    pub repeat_start: i32,
}

extern "C" {
    // New VXM support functions (ft2_api.c)
    fn ft2_api_get_song_params(out_params: *mut Ft2SongParams);
    fn ft2_api_set_song_params(in_params: *const Ft2SongParams);
    fn ft2_api_reset_song();
    fn ft2_api_instr_exists(inst_num: c_int) -> c_int;
    fn ft2_api_ensure_instrument(inst_num: c_int) -> c_int;
    fn ft2_api_set_instrument_name(inst_num: c_int, name: *const c_char);
    fn ft2_api_set_orders(orders: *const u8, count: c_int);
    fn ft2_api_get_pattern_rows(patt: c_int, out_cells: *mut u8, max_cells: c_int) -> c_int;
    fn ft2_api_set_pattern_rows(patt: c_int, num_rows: c_int, cells: *const u8, cell_bytes: c_int) -> c_int;
    fn ft2_api_get_sample_raw(inst_num: c_int, smp_num: c_int, out_buf: *mut u8, max_bytes: c_int) -> c_int;
    fn ft2_api_set_sample_data(
        inst_num: c_int,
        smp_num: c_int,
        hdr: *const Ft2SampleInfo,
        data: *const u8,
        byte_len: c_int,
    ) -> c_int;
    fn ft2_api_set_sample_name(inst_num: c_int, smp_num: c_int, name: *const c_char);

    // Existing functions reused for state gathering (re-declared here; same symbols)
    fn ft2_api_get_orders(out_orders: *mut u8, max_orders: c_int);
    fn ft2_api_get_instrument_name(inst_num: c_int, out_name: *mut c_char, max_len: usize);
    fn ft2_api_get_sample_name(inst_num: c_int, smp_num: c_int, out_name: *mut c_char, max_len: usize);
    fn ft2_api_get_sample_length(inst_num: c_int, smp_num: c_int) -> c_int;
    fn ft2_api_get_sample_info(inst_num: c_int, smp_num: c_int, out_info: *mut Ft2SampleInfo) -> c_int;
    fn ft2_api_get_sample_map(inst_num: c_int, out_map: *mut u8, max_notes: c_int) -> c_int;
    fn ft2_api_set_sample_map(inst_num: c_int, in_map: *const u8, max_notes: c_int) -> c_int;
    fn ft2_api_get_envelope(inst_num: c_int, env_type: c_int, out_env: *mut Ft2Envelope) -> c_int;
    fn ft2_api_set_envelope(inst_num: c_int, env_type: c_int, in_env: *const Ft2Envelope) -> c_int;
    fn ft2_api_get_instrument_params(inst_num: c_int, out_params: *mut Ft2InstrumentParams) -> c_int;
    fn ft2_api_set_instrument_params(inst_num: c_int, in_params: *const Ft2InstrumentParams) -> c_int;
    fn ft2_api_set_position(song_pos: c_int, row: c_int);
}

// ---------------------------------------------------------------------------
// Base64 (hand-rolled; avoids a new dependency)
// ---------------------------------------------------------------------------

const B64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

fn b64_encode(data: &[u8]) -> String {
    let mut out = String::with_capacity((data.len() + 2) / 3 * 4);
    for chunk in data.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let tri = (b0 << 16) | (b1 << 8) | b2;
        out.push(B64[((tri >> 18) & 63) as usize] as char);
        out.push(B64[((tri >> 12) & 63) as usize] as char);
        if chunk.len() > 1 {
            out.push(B64[((tri >> 6) & 63) as usize] as char);
        }
        if chunk.len() > 2 {
            out.push(B64[(tri & 63) as usize] as char);
        }
    }
    out
}

fn b64_val(c: u8) -> Option<u32> {
    match c {
        b'A'..=b'Z' => Some((c - b'A') as u32),
        b'a'..=b'z' => Some((c - b'a') as u32 + 26),
        b'0'..=b'9' => Some((c - b'0') as u32 + 52),
        b'+' => Some(62),
        b'/' => Some(63),
        _ => None,
    }
}

fn b64_decode(s: &str) -> Result<Vec<u8>, String> {
    let mut acc: u32 = 0;
    let mut nbits: u32 = 0;
    let mut out = Vec::new();
    for &c in s.as_bytes() {
        if c == b'=' || c == b'\r' || c == b'\n' || c == b' ' || c == b'\t' {
            continue;
        }
        let v = match b64_val(c) {
            Some(v) => v,
            None => return Err(format!("invalid base64 character '{}'", c as char)),
        };
        acc = (acc << 6) | v;
        nbits += 6;
        if nbits >= 8 {
            nbits -= 8;
            out.push(((acc >> nbits) & 0xFF) as u8);
            acc &= (1u32 << nbits) - 1;
        }
    }
    Ok(out)
}

// ---------------------------------------------------------------------------
// Small C-string helpers
// ---------------------------------------------------------------------------

fn c_chars_to_string(buf: &[c_char]) -> String {
    let mut bytes = Vec::new();
    for &c in buf {
        if c == 0 {
            break;
        }
        bytes.push(c as u8);
    }
    String::from_utf8_lossy(&bytes).into_owned()
}

fn c_string(s: &str) -> CString {
    // Names come from JSON and could theoretically contain NULs; strip them.
    CString::new(s.replace('\0', "")).unwrap_or_else(|_| CString::new("").unwrap())
}

fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

// ---------------------------------------------------------------------------
// VXM schema
// ---------------------------------------------------------------------------

#[derive(Serialize, Deserialize)]
pub struct VxmFile {
    pub format: String,
    pub version: u32,
    pub saved_at_ms: u64,
    pub module: VxmModule,
    #[serde(default)]
    pub tb808: Option<serde_json::Value>,
    /// VST2 master chain state: [{path, enabled, params:[f32]}] (optional, v1 addition).
    #[serde(default)]
    pub vst: Option<serde_json::Value>,
}

#[derive(Serialize, Deserialize)]
pub struct VxmModule {
    pub name: String,
    pub bpm: u32,
    pub speed: u32,
    pub initial_speed: u32,
    pub num_channels: u32,
    pub global_volume: u32,
    pub song_length: u32,
    pub repeat_start: u32,
    pub orders: Vec<u8>,
    pub patterns: Vec<VxmPattern>,
    pub instruments: Vec<VxmInstrument>,
}

#[derive(Serialize, Deserialize)]
pub struct VxmPattern {
    pub patt: u32,
    pub rows: u32,
    /// Flat row-major note_t blob (5 bytes/cell, engine stride trimmed to num_channels).
    pub cells_b64: String,
}

#[derive(Serialize, Deserialize)]
pub struct VxmInstrument {
    pub num: u32,
    pub name: String,
    pub volume: i32,
    pub panning: i32,
    pub finetune: i32,
    pub relative_note: i32,
    pub fadeout: i32,
    pub vol_env: Ft2Envelope,
    pub pan_env: Ft2Envelope,
    pub res_env: Ft2Envelope,
    /// 96-byte note->sample LUT.
    pub sample_map_b64: String,
    pub samples: Vec<VxmSample>,
}

#[derive(Serialize, Deserialize)]
pub struct VxmSample {
    pub num: u32,
    pub name: String,
    pub length: i32,
    pub loop_type: u8,
    pub loop_start: i32,
    pub loop_length: i32,
    pub volume: u8,
    pub finetune: i8,
    pub flags: u8,
    pub panning: u8,
    pub relative_note: i8,
    /// Raw absolute sample data (1 B/sample 8-bit, 2 B/sample 16-bit LE).
    pub data_b64: String,
}

#[derive(Serialize)]
pub struct VxmSaveSummary {
    pub patterns: usize,
    pub instruments: usize,
    pub samples: usize,
    pub bytes: u64,
    pub tb808: bool,
    /// Number of VST2 chain positions embedded in the file.
    pub vst: usize,
}

#[derive(Serialize)]
pub struct VxmLoadSummary {
    pub info: ModuleInfo,
    pub tb808: Option<String>,
    pub patterns: usize,
    pub instruments: usize,
    pub samples: usize,
    /// Paths of VST2 plugins restored from the file (None = file carried no VST state).
    pub vst: Option<Vec<String>>,
}

// ---------------------------------------------------------------------------
// save_vxm
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn save_vxm(path: String, tb808_json: Option<String>) -> Result<VxmSaveSummary, String> {
    // --- song parameters ---
    let mut params = Ft2SongParams::default();
    unsafe { ft2_api_get_song_params(&mut params) };
    let module_name = c_chars_to_string(&params.name);

    let song_length = (params.song_length as i64).clamp(1, 256) as usize;
    let num_channels = (params.num_channels as i64).clamp(1, 32) as usize;

    let mut orders_buf = [0u8; 256];
    unsafe { ft2_api_get_orders(orders_buf.as_mut_ptr(), 256) };
    let orders: Vec<u8> = orders_buf[..song_length].to_vec();

    // --- patterns (flat 32-wide engine blobs, trimmed to num_channels) ---
    let mut patterns: Vec<VxmPattern> = Vec::new();
    let max_blob = 256 * 32 * 5;
    let mut blob = vec![0u8; max_blob];
    for patt in 0..256i32 {
        let got = unsafe { ft2_api_get_pattern_rows(patt, blob.as_mut_ptr(), max_blob as c_int) };
        if got <= 0 {
            continue;
        }
        let got = got as usize;
        let rows = got / (32 * 5);
        if rows == 0 {
            continue;
        }
        let trimmed: Vec<u8> = (0..rows)
            .flat_map(|r| {
                let start = r * 32 * 5;
                blob[start..start + num_channels * 5].to_vec()
            })
            .collect();
        patterns.push(VxmPattern {
            patt: patt as u32,
            rows: rows as u32,
            cells_b64: b64_encode(&trimmed),
        });
    }

    // --- instruments ---
    let mut instruments: Vec<VxmInstrument> = Vec::new();
    let mut sample_count = 0usize;
    let mut name_buf: [i8; 64];
    for inst in 1..=128i32 {
        if unsafe { ft2_api_instr_exists(inst) } == 0 {
            continue;
        }
        name_buf = [0; 64];
        unsafe { ft2_api_get_instrument_name(inst, name_buf.as_mut_ptr() as *mut c_char, name_buf.len()) };
        let inst_name = c_chars_to_string(&name_buf);

        let mut ip = Ft2InstrumentParams::default();
        unsafe { ft2_api_get_instrument_params(inst, &mut ip) };

        let mut vol_env = Ft2Envelope::default();
        let mut pan_env = Ft2Envelope::default();
        let mut res_env = Ft2Envelope::default();
        unsafe {
            ft2_api_get_envelope(inst, 0, &mut vol_env);
            ft2_api_get_envelope(inst, 1, &mut pan_env);
            ft2_api_get_envelope(inst, 2, &mut res_env);
        }

        let mut map = [0u8; 96];
        unsafe { ft2_api_get_sample_map(inst, map.as_mut_ptr(), 96) };

        let mut samples: Vec<VxmSample> = Vec::new();
        for smp in 0..16i32 {
            let length = unsafe { ft2_api_get_sample_length(inst, smp) };
            name_buf = [0; 64];
            unsafe { ft2_api_get_sample_name(inst, smp, name_buf.as_mut_ptr() as *mut c_char, name_buf.len()) };
            let smp_name = c_chars_to_string(&name_buf);
            if length <= 0 && smp_name.is_empty() {
                continue;
            }

            let mut info = Ft2SampleInfo::default();
            unsafe { ft2_api_get_sample_info(inst, smp, &mut info) };

            let mut data: Vec<u8> = Vec::new();
            if length > 0 {
                let max_bytes = (length as i64 * 2).clamp(1, 1 << 30) as usize;
                let mut raw = vec![0u8; max_bytes];
                let got = unsafe { ft2_api_get_sample_raw(inst, smp, raw.as_mut_ptr(), max_bytes as c_int) };
                if got > 0 {
                    raw.truncate(got as usize);
                    data = raw;
                }
            }

            samples.push(VxmSample {
                num: smp as u32,
                name: smp_name,
                length: info.length,
                loop_type: info.loop_type,
                loop_start: info.loop_start,
                loop_length: info.loop_length,
                volume: info.volume,
                finetune: info.fine_tune,
                flags: info.flags,
                panning: info.panning,
                relative_note: info.relative_note,
                data_b64: b64_encode(&data),
            });
            sample_count += 1;
        }

        instruments.push(VxmInstrument {
            num: inst as u32,
            name: inst_name,
            volume: ip.volume,
            panning: ip.panning,
            finetune: ip.finetune,
            relative_note: ip.relative_note,
            fadeout: ip.fadeout,
            vol_env,
            pan_env,
            res_env,
            sample_map_b64: b64_encode(&map),
            samples,
        });
    }

    // --- TB-808 drum machine JSON (pass through as-is) ---
    let tb808 = tb808_json
        .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
        .filter(|v| !v.is_null());

    // --- VST2 master chain: plugin paths + enabled + parameter positions ---
    let vst = crate::vst2::capture_state();

    let vxm = VxmFile {
        format: "VXM".to_string(),
        version: 1,
        saved_at_ms: now_millis(),
        module: VxmModule {
            name: module_name,
            bpm: params.bpm as u32,
            speed: params.speed as u32,
            initial_speed: params.initial_speed as u32,
            num_channels: num_channels as u32,
            global_volume: params.global_volume as u32,
            song_length: song_length as u32,
            repeat_start: params.repeat_start as u32,
            orders,
            patterns,
            instruments,
        },
        tb808,
        vst: Some(vst),
    };

    let text = serde_json::to_string_pretty(&vxm).map_err(|e| format!("VXM serialize failed: {}", e))?;
    fs::write(&path, text.as_bytes()).map_err(|e| format!("Failed to write {}: {}", path, e))?;

    Ok(VxmSaveSummary {
        patterns: vxm.module.patterns.len(),
        instruments: vxm.module.instruments.len(),
        samples: sample_count,
        bytes: text.len() as u64,
        tb808: vxm.tb808.is_some(),
        vst: vxm.vst.as_ref().and_then(|v| v.as_array()).map(|a| a.len()).unwrap_or(0),
    })
}

// ---------------------------------------------------------------------------
// load_vxm
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn load_vxm(path: String) -> Result<VxmLoadSummary, String> {
    let text = fs::read_to_string(&path).map_err(|e| format!("Failed to read {}: {}", path, e))?;
    let vxm: VxmFile = serde_json::from_str(&text).map_err(|e| format!("Invalid VXM file: {}", e))?;

    if vxm.format.trim().to_ascii_uppercase() != "VXM" {
        return Err(format!("Not a VXM file (format='{}')", vxm.format));
    }
    if vxm.version > 1 {
        return Err(format!("VXM version {} is newer than this app supports (max 1)", vxm.version));
    }

    let m = &vxm.module;
    let mut patterns_ok = 0usize;
    let mut instruments_ok = 0usize;
    let mut samples_ok = 0usize;

    unsafe {
        // 1. Tear down whatever is loaded.
        ft2_api_reset_song();

        // 2. Song parameters.
        let mut params = Ft2SongParams::default();
        let name_bytes = m.name.as_bytes();
        let copy_len = name_bytes.len().min(20);
        for i in 0..21 {
            params.name[i] = if i < copy_len { name_bytes[i] as c_char } else { 0 };
        }
        params.bpm = m.bpm as i32;
        params.speed = m.speed as i32;
        params.initial_speed = m.initial_speed as i32;
        params.num_channels = m.num_channels as i32;
        params.global_volume = m.global_volume as i32;
        params.song_length = m.song_length as i32;
        params.repeat_start = m.repeat_start as i32;
        ft2_api_set_song_params(&params);

        // 3. Orders (also sets song length).
        if !m.orders.is_empty() {
            ft2_api_set_orders(m.orders.as_ptr(), m.orders.len() as c_int);
        }

        // 4. Patterns.
        for p in &m.patterns {
            if p.patt > 255 || p.rows == 0 || p.rows > 256 {
                continue;
            }
            let cells = match b64_decode(&p.cells_b64) {
                Ok(c) => c,
                Err(e) => return Err(format!("Pattern {} has corrupt cell data: {}", p.patt, e)),
            };
            if ft2_api_set_pattern_rows(p.patt as c_int, p.rows as c_int, cells.as_ptr(), cells.len() as c_int) == 0 {
                patterns_ok += 1;
            }
        }

        // 5. Instruments.
        for ins in &m.instruments {
            if ins.num < 1 || ins.num > 128 {
                continue;
            }
            let num = ins.num as c_int;
            if ft2_api_ensure_instrument(num) == 0 {
                continue;
            }
            instruments_ok += 1;

            if !ins.name.is_empty() {
                let cs = c_string(&ins.name);
                ft2_api_set_instrument_name(num, cs.as_ptr());
            }

            // Instrument params write smp[0]'s header fields — set before samples
            // so sample headers (same values) win.
            let ip = Ft2InstrumentParams {
                volume: ins.volume,
                panning: ins.panning,
                finetune: ins.finetune,
                relative_note: ins.relative_note,
                fadeout: ins.fadeout,
            };
            ft2_api_set_instrument_params(num, &ip);

            // Envelopes (0 = volume, 1 = panning, 2 = resonance).
            ft2_api_set_envelope(num, 0, &ins.vol_env);
            ft2_api_set_envelope(num, 1, &ins.pan_env);
            ft2_api_set_envelope(num, 2, &ins.res_env);

            // Note -> sample LUT.
            if let Ok(map) = b64_decode(&ins.sample_map_b64) {
                if map.len() >= 96 {
                    ft2_api_set_sample_map(num, map.as_ptr(), 96);
                }
            }

            // Samples.
            for s in &ins.samples {
                if s.num > 15 {
                    continue;
                }
                let data = match b64_decode(&s.data_b64) {
                    Ok(d) => d,
                    Err(e) => return Err(format!("Instrument {} sample {} has corrupt audio: {}", ins.num, s.num, e)),
                };
                let info = Ft2SampleInfo {
                    length: s.length,
                    loop_type: s.loop_type,
                    loop_start: s.loop_start,
                    loop_length: s.loop_length,
                    volume: s.volume,
                    fine_tune: s.finetune,
                    relative_note: s.relative_note,
                    is_16bit: if s.flags & 16 != 0 { 1 } else { 0 },
                    panning: s.panning,
                    flags: s.flags,
                };
                let data_ptr = if data.is_empty() { std::ptr::null() } else { data.as_ptr() };
                if ft2_api_set_sample_data(num, s.num as c_int, &info, data_ptr, data.len() as c_int) == 0 {
                    samples_ok += 1;
                }
                if !s.name.is_empty() {
                    let cs = c_string(&s.name);
                    ft2_api_set_sample_name(num, s.num as c_int, cs.as_ptr());
                }
            }
        }

        // 6. Park the song position at the start.
        ft2_api_set_position(0, 0);
    }

    let tb808 = vxm.tb808.map(|v| v.to_string());

    // Restore the VST2 master chain embedded with the project, if present.
    // A malformed/absent field leaves the current chain untouched.
    let vst_restored = match vxm.vst {
        Some(ref v) => crate::vst2::restore_state(v).ok(),
        None => None,
    };

    let info = crate::fetch_module_info();

    Ok(VxmLoadSummary {
        info,
        tb808,
        patterns: patterns_ok,
        instruments: instruments_ok,
        samples: samples_ok,
        vst: vst_restored,
    })
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_base64_roundtrip() {
        let cases: Vec<Vec<u8>> = vec![
            vec![],
            vec![0],
            vec![255],
            vec![0, 1, 2],
            (0..=255u8).collect(),
            std::iter::repeat(0xAB).take(1000).collect(),
        ];
        for data in cases {
            let enc = b64_encode(&data);
            let dec = b64_decode(&enc).expect("decode");
            assert_eq!(dec, data, "roundtrip failed for len {}", data.len());
        }
    }
}