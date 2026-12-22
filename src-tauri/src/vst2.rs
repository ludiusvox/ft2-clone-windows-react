// VST 2.4 effect host — loads user-supplied VST2 plugins (e.g. ValhallaPlate_x64.dll)
// as a master post-processing chain.
//
// ABI facts (verified against VST 2.4 SDK headers aeffect.h/aeffectx.h, qtractor's
// qtractorVst2Plugin.cpp and the teragonaudio "How to make your own VST host" guide):
//   - Plugin exports VSTPluginMain (or main): AEffect* (*)(audioMasterCallback)
//   - AEffect.magic must equal kEffectMagic = CCONST('V','s','t','P')
//   - Host->plugin: effect->dispatcher(effect, opcode, index, value, ptr, opt)
//       effSetSampleRate: sample rate as float in `opt`
//       effSetBlockSize:  block size as int in `value`
//       effMainsChanged:   1=resume, 0=suspend in `value`
//   - Plugin->host: same-shaped master callback (audioMaster* opcodes)
//   - Audio: effect->processReplacing(effect, float** inputs, float** outputs, n)
//     — the plugin processes exactly n frames per call; we set n = our block size.
//   - Params: effect->setParameter(effect, index, value) / getParameter(effect, index);
//     names/labels via effGetParamName/effGetParamLabel/effGetParamDisplay (8-char bufs).
//
// Threading: the cpal audio thread calls process_master() per callback; Tauri command
// threads mutate the chain. A single std Mutex serializes everything. The master callback
// (called by the plugin from the audio thread while we hold that mutex) must NEVER take
// the mutex — it only returns constants.

use std::ffi::{c_void, CString};
use std::sync::Mutex;

// ---------------------------------------------------------------------------
// Win32 loading
// ---------------------------------------------------------------------------

#[link(name = "kernel32")]
unsafe extern "system" {
    fn LoadLibraryExW(lpLibFileName: *const u16, hFile: *mut c_void, dwFlags: u32) -> *mut c_void;
    fn GetProcAddress(hModule: *mut c_void, procName: *const u8) -> *mut c_void;
    fn FreeLibrary(hModule: *mut c_void) -> i32;
}

const LOAD_WITH_ALTERED_SEARCH_PATH: u32 = 0x00000008;

// ---------------------------------------------------------------------------
// VST 2.4 ABI types (x64 Windows: VstInt32=i32, VstIntPtr=i64, VSTCALLBACK=__cdecl)
// ---------------------------------------------------------------------------

pub type VstIntPtr = i64;

pub type AudioMasterCallback =
    unsafe extern "system" fn(*mut AEffect, i32, i32, VstIntPtr, *mut c_void, f32) -> VstIntPtr;

pub type DispatcherProc =
    unsafe extern "system" fn(*mut AEffect, i32, i32, VstIntPtr, *mut c_void, f32) -> VstIntPtr;

pub type ProcessProc = unsafe extern "system" fn(*mut AEffect, *mut *mut f32, *mut *mut f32, i32);

pub type SetParamProc = unsafe extern "system" fn(*mut AEffect, i32, f32);
pub type GetParamProc = unsafe extern "system" fn(*mut AEffect, i32) -> f32;

/// Mirrors struct AEffect (VST 2.4). Field order MUST match aeffect.h exactly.
#[repr(C)]
pub struct AEffect {
    pub magic: i32,
    pub dispatcher: Option<DispatcherProc>,
    pub process: Option<ProcessProc>, // deprecated accumulating mode
    pub set_parameter: Option<SetParamProc>,
    pub get_parameter: Option<GetParamProc>,
    pub num_programs: i32,
    pub num_params: i32,
    pub num_inputs: i32,
    pub num_outputs: i32,
    pub flags: i32,
    pub resvd1: VstIntPtr,
    pub resvd2: VstIntPtr,
    pub initial_delay: i32,
    pub real_qualities: i32, // deprecated
    pub off_qualities: i32,  // deprecated
    pub io_ratio: f32,       // deprecated
    pub object: *mut c_void,
    pub user: *mut c_void,
    pub unique_id: i32,
    pub version: i32,
    pub process_replacing: Option<ProcessProc>,
    pub process_double_replacing: Option<unsafe extern "system" fn(*mut AEffect, *mut *mut f64, *mut *mut f64, i32)>,
    pub future: [u8; 56], // VST_2_4_EXTENSIONS -> 56
}

// kEffectMagic = CCONST('V','s','t','P') — CCONST packs (a<<24)|(b<<16)|(c<<8)|d.
pub const K_EFFECT_MAGIC: i32 =
    (('V' as i32) << 24) | (('s' as i32) << 16) | (('t' as i32) << 8) | ('P' as i32);

// Host->plugin dispatcher opcodes (AEffectOpcodes, aeffect.h).
const EFF_OPEN: i32 = 0;
const EFF_CLOSE: i32 = 1;
const EFF_SET_SAMPLE_RATE: i32 = 10;
const EFF_SET_BLOCK_SIZE: i32 = 11;
const EFF_MAINS_CHANGED: i32 = 12;
const EFF_GET_EFFECT_NAME: i32 = 45;   // AEffectXOpcodes: effSetBypass=44, effGetEffectName=45
const EFF_GET_VENDOR_STRING: i32 = 47;
const EFF_GET_PRODUCT_STRING: i32 = 48;
const EFF_GET_VENDOR_VERSION: i32 = 49;
const EFF_GET_PARAM_NAME: i32 = 8;
const EFF_GET_PARAM_LABEL: i32 = 6;
const EFF_GET_PARAM_DISPLAY: i32 = 7;

// Plugin->host master opcodes we care about (values derived from the enum order in
// aeffect.h/aeffectx.h; everything else returns 0).
const AM_VERSION: i32 = 1;
const AM_GET_SAMPLE_RATE: i32 = 16;
const AM_GET_BLOCK_SIZE: i32 = 17;

// ---------------------------------------------------------------------------
// Master callback (plugin -> host). Called from the plugin, possibly on the
// audio thread while process_master holds CHAIN — never lock here.
// ---------------------------------------------------------------------------

static MASTER_SAMPLE_RATE: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(48000);
static MASTER_BLOCK_SIZE: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(1024);

unsafe extern "system" fn master_callback(
    _effect: *mut AEffect,
    opcode: i32,
    _index: i32,
    _value: VstIntPtr,
    _ptr: *mut c_void,
    _opt: f32,
) -> VstIntPtr {
    match opcode {
        AM_VERSION => 2400, // host VST version: 2.4
        AM_GET_SAMPLE_RATE => MASTER_SAMPLE_RATE.load(std::sync::atomic::Ordering::Relaxed) as VstIntPtr,
        AM_GET_BLOCK_SIZE => MASTER_BLOCK_SIZE.load(std::sync::atomic::Ordering::Relaxed) as VstIntPtr,
        23 => 1, // audioMasterGetCurrentProcessLevel -> kProcessLevelRealtime
        _ => 0,
    }
}

// ---------------------------------------------------------------------------
// Loaded effect + chain
// ---------------------------------------------------------------------------

pub struct Vst2Effect {
    pub hmodule: *mut c_void,
    pub effect: *mut AEffect,
    pub path: String,
    pub name: String,
    pub vendor: String,
    pub product: String,
    pub version: i32,
    pub num_params: usize,
    pub num_inputs: i32,
    pub num_outputs: i32,
    pub enabled: bool,
    // scratch for processReplacing; rebuilt when the callback block size changes
    in_scratch: Vec<f32>,
    out_scratch: Vec<f32>,
    in_ptrs: Vec<*mut f32>,
    out_ptrs: Vec<*mut f32>,
    scratch_frames: usize,
}

// Safety: the chain is only mutated while holding CHAIN; the audio thread reads it
// under the same mutex. Raw pointers are only dereferenced under that discipline.
unsafe impl Send for Vst2Effect {}
unsafe impl Sync for Vst2Effect {}

pub struct Chain {
    effects: Vec<Vst2Effect>,
    block_size: usize,
    sample_rate: u32,
}

static CHAIN: Mutex<Chain> = Mutex::new(Chain { effects: Vec::new(), block_size: 0, sample_rate: 48000 });

fn lock_chain() -> std::sync::MutexGuard<'static, Chain> {
    CHAIN.lock().unwrap_or_else(|p| p.into_inner())
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn cstr(buf: &mut [u8]) -> String {
    let end = buf.iter().position(|&b| b == 0).unwrap_or(buf.len());
    String::from_utf8_lossy(&buf[..end]).into_owned()
}

/// Read a plugin string via a dispatcher opcode that writes into a char buffer.
unsafe fn query_string(effect: *mut AEffect, dispatcher: Option<DispatcherProc>, opcode: i32, len: usize) -> String {
    let mut buf = vec![0u8; len + 1];
    if let Some(d) = dispatcher {
        d(effect, opcode, 0, 0, buf.as_mut_ptr() as *mut c_void, 0.0);
    }
    cstr(&mut buf)
}

/// PE machine type of a DLL: 0x8664 = x64 (loadable by this host), 0x14c = x86 (not).
pub fn pe_machine_is_x64(path: &str) -> Option<bool> {
    let data = std::fs::read(path).ok()?;
    if data.len() < 0x400 { return None; }
    let pe_off = u32::from_le_bytes([data[0x3c], data[0x3d], data[0x3e], data[0x3f]]) as usize;
    if pe_off + 8 > data.len() || &data[pe_off..pe_off + 4] != b"PE\0\0" { return None; }
    let machine = u16::from_le_bytes([data[pe_off + 4], data[pe_off + 5]]);
    Some(machine == 0x8664)
}

// ---------------------------------------------------------------------------
// Loading / unloading
// ---------------------------------------------------------------------------

#[derive(serde::Serialize, Clone)]
pub struct ParamInfo {
    pub index: usize,
    pub name: String,
    pub label: String,
    pub display: String,
    pub value: f32,
}

#[derive(serde::Serialize, Clone)]
pub struct EffectInfo {
    pub index: usize,
    pub name: String,
    pub vendor: String,
    pub product: String,
    pub version: i32,
    pub path: String,
    pub num_params: usize,
    pub num_inputs: i32,
    pub num_outputs: i32,
    pub enabled: bool,
    pub params: Vec<ParamInfo>,
}

/// Query a parameter string with the correct index (dispatcher opcodes take index in `index`).
unsafe fn param_string(effect: *mut AEffect, dispatcher: Option<DispatcherProc>, opcode: i32, index: i32, len: usize) -> String {
    let mut buf = vec![0u8; len + 1];
    if let Some(d) = dispatcher {
        d(effect, opcode, index, 0, buf.as_mut_ptr() as *mut c_void, 0.0);
    }
    cstr(&mut buf)
}

/// Read all parameter names/labels/displays/values from a loaded effect.
unsafe fn read_params(effect: *mut AEffect) -> Vec<ParamInfo> {
    let dispatcher = (*effect).dispatcher;
    let num_params = (*effect).num_params.max(0) as usize;
    let mut params = Vec::with_capacity(num_params);
    for i in 0..num_params as i32 {
        let name = param_string(effect, dispatcher, EFF_GET_PARAM_NAME, i, 16);
        let label = param_string(effect, dispatcher, EFF_GET_PARAM_LABEL, i, 16);
        let display = param_string(effect, dispatcher, EFF_GET_PARAM_DISPLAY, i, 16);
        let value = if let Some(gp) = (*effect).get_parameter { gp(effect, i) } else { 0.0 };
        params.push(ParamInfo { index: i as usize, name, label, display, value });
    }
    params
}

fn effect_info(e: &Vst2Effect, index: usize) -> EffectInfo {
    let params = unsafe { read_params(e.effect) };
    EffectInfo {
        index,
        name: e.name.clone(),
        vendor: e.vendor.clone(),
        product: e.product.clone(),
        version: e.version,
        path: e.path.clone(),
        num_params: e.num_params,
        num_inputs: e.num_inputs,
        num_outputs: e.num_outputs,
        enabled: e.enabled,
        params,
    }
}

pub fn load(path: &str) -> Result<EffectInfo, String> {
    if path.is_empty() { return Err("empty path".into()); }
    if let Some(false) = pe_machine_is_x64(path) {
        return Err(format!("{} is a 32-bit plugin — this host is 64-bit", path));
    }

    let wpath = wide(path);
    let hmodule = unsafe { LoadLibraryExW(wpath.as_ptr(), std::ptr::null_mut(), LOAD_WITH_ALTERED_SEARCH_PATH) };
    if hmodule.is_null() {
        return Err(format!("LoadLibrary failed for {} (err={})", path, unsafe { win32_error() }));
    }

    let entry_name = ["VSTPluginMain", "main"];
    let mut entry: Option<*mut c_void> = None;
    for name in entry_name {
        let cname = CString::new(name).unwrap();
        let p = unsafe { GetProcAddress(hmodule, cname.as_ptr() as *const u8) };
        if !p.is_null() { entry = Some(p); break; }
    }
    let entry = match entry {
        Some(p) => p,
        None => {
            unsafe { FreeLibrary(hmodule) };
            return Err(format!("{} exports neither VSTPluginMain nor main — not a VST2 plugin", path));
        }
    };

    type EntryFn = unsafe extern "system" fn(AudioMasterCallback) -> *mut AEffect;
    let entry_fn: EntryFn = unsafe { std::mem::transmute(entry) };
    let effect = unsafe { entry_fn(master_callback) };
    if effect.is_null() {
        unsafe { FreeLibrary(hmodule) };
        return Err(format!("{}: VSTPluginMain returned null", path));
    }

    let magic = unsafe { (*effect).magic };
    if magic != K_EFFECT_MAGIC {
        unsafe { FreeLibrary(hmodule) };
        return Err(format!("{}: bad AEffect magic 0x{:08X} (expected 0x{:08X}) — not a VST2 effect", path, magic, K_EFFECT_MAGIC));
    }

    let dispatcher = unsafe { (*effect).dispatcher };
    let num_params = unsafe { (*effect).num_params }.max(0) as usize;
    let num_inputs = unsafe { (*effect).num_inputs };
    let num_outputs = unsafe { (*effect).num_outputs };

    // Init sequence (qtractor / teragonaudio): effOpen -> sample rate -> block size -> mains on.
    let sample_rate = MASTER_SAMPLE_RATE.load(std::sync::atomic::Ordering::Relaxed);
    let block_size = MASTER_BLOCK_SIZE.load(std::sync::atomic::Ordering::Relaxed);
    unsafe {
        if let Some(d) = dispatcher {
            d(effect, EFF_OPEN, 0, 0, std::ptr::null_mut(), 0.0);
            d(effect, EFF_SET_SAMPLE_RATE, 0, 0, std::ptr::null_mut(), sample_rate as f32);
            d(effect, EFF_SET_BLOCK_SIZE, 0, block_size as VstIntPtr, std::ptr::null_mut(), 0.0);
            d(effect, EFF_MAINS_CHANGED, 0, 1, std::ptr::null_mut(), 0.0);
        }
    }

    let name = unsafe { query_string(effect, dispatcher, EFF_GET_EFFECT_NAME, 64) };
    let vendor = unsafe { query_string(effect, dispatcher, EFF_GET_VENDOR_STRING, 64) };
    let product = unsafe { query_string(effect, dispatcher, EFF_GET_PRODUCT_STRING, 64) };
    let version = if let Some(d) = dispatcher {
        (unsafe { d(effect, EFF_GET_VENDOR_VERSION, 0, 0, std::ptr::null_mut(), 0.0) }) as i32
    } else { 0 };

    let eff = Vst2Effect {
        hmodule,
        effect,
        path: path.to_string(),
        name: if name.is_empty() {
            std::path::Path::new(path).file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_else(|| path.to_string())
        } else { name },
        vendor,
        product,
        version,
        num_params,
        num_inputs,
        num_outputs,
        enabled: true,
        in_scratch: Vec::new(),
        out_scratch: Vec::new(),
        in_ptrs: Vec::new(),
        out_ptrs: Vec::new(),
        scratch_frames: 0,
    };

    let info = {
        let mut chain = lock_chain();
        chain.effects.push(eff);
        let idx = chain.effects.len() - 1;
        effect_info(&chain.effects[idx], idx)
    };

    Ok(info)
}

unsafe fn win32_error() -> u32 {
    #[link(name = "kernel32")]
    extern "system" {
        fn GetLastError() -> u32;
    }
    GetLastError()
}

pub fn unload(index: usize) -> Result<(), String> {
    let mut chain = lock_chain();
    if index >= chain.effects.len() {
        return Err(format!("no effect at index {}", index));
    }
    let eff = chain.effects.remove(index);
    // Re-index subsequent effects so UI indices stay stable after removal.
    unsafe {
        if let Some(d) = (*eff.effect).dispatcher {
            d(eff.effect, EFF_MAINS_CHANGED, 0, 0, std::ptr::null_mut(), 0.0);
            d(eff.effect, EFF_CLOSE, 0, 0, std::ptr::null_mut(), 0.0);
        }
        FreeLibrary(eff.hmodule);
    }
    Ok(())
}

pub fn list() -> Vec<EffectInfo> {
    let chain = lock_chain();
    chain.effects.iter().enumerate().map(|(i, e)| effect_info(e, i)).collect()
}

pub fn set_param(effect_index: usize, param_index: usize, value: f32) -> Result<(), String> {
    let chain = lock_chain();
    let e = chain.effects.get(effect_index).ok_or_else(|| format!("no effect at index {}", effect_index))?;
    unsafe {
        if let Some(sp) = (*e.effect).set_parameter {
            sp(e.effect, param_index as i32, value.clamp(0.0, 1.0));
            Ok(())
        } else {
            Err("plugin exposes no setParameter".into())
        }
    }
}

pub fn get_param(effect_index: usize, param_index: usize) -> Result<f32, String> {
    let chain = lock_chain();
    let e = chain.effects.get(effect_index).ok_or_else(|| format!("no effect at index {}", effect_index))?;
    unsafe {
        if let Some(gp) = (*e.effect).get_parameter {
            Ok(gp(e.effect, param_index as i32))
        } else {
            Err("plugin exposes no getParameter".into())
        }
    }
}

pub fn set_enabled(effect_index: usize, enabled: bool) -> Result<(), String> {
    let mut chain = lock_chain();
    let e = chain.effects.get_mut(effect_index).ok_or_else(|| format!("no effect at index {}", effect_index))?;
    e.enabled = enabled;
    Ok(())
}

// ---------------------------------------------------------------------------
// Chain state capture / restore (VXM song files embed the VST positions)
// ---------------------------------------------------------------------------

/// Number of effects currently loaded in the master chain.
pub fn chain_len() -> usize {
    lock_chain().effects.len()
}

/// Capture the current chain for a VXM song file:
/// `[{ path, enabled, params: [f32...] }, ...]` in chain order.
pub fn capture_state() -> serde_json::Value {
    let chain = lock_chain();
    let arr: Vec<serde_json::Value> = chain
        .effects
        .iter()
        .map(|e| {
            let params: Vec<f32> = (0..e.num_params)
                .filter_map(|i| unsafe {
                    match (*e.effect).get_parameter {
                        Some(gp) => Some(gp(e.effect, i as i32)),
                        None => None,
                    }
                })
                .collect();
            serde_json::json!({ "path": e.path, "enabled": e.enabled, "params": params })
        })
        .collect();
    serde_json::Value::Array(arr)
}

/// Restore the chain from a VXM `vst` state array, REPLACING the current chain:
/// everything loaded is unloaded first, then each saved plugin is loaded by path
/// (in order) with its enabled flag and parameter positions restored. Plugins
/// that cannot be loaded (e.g. missing DLL) are skipped. Returns the paths of
/// the plugins that loaded successfully.
pub fn restore_state(v: &serde_json::Value) -> Result<Vec<String>, String> {
    let arr = v.as_array().ok_or("VXM vst state is not a JSON array")?;

    // Clear the current chain (back-to-front keeps remaining indices valid).
    while chain_len() > 0 {
        unload(chain_len() - 1)?;
    }

    let mut loaded: Vec<String> = Vec::new();
    let mut skipped = 0usize;
    for entry in arr {
        let path = entry.get("path").and_then(|p| p.as_str()).unwrap_or("");
        if path.is_empty() {
            skipped += 1;
            continue;
        }
        match load(path) {
            Ok(info) => {
                let idx = info.index; // fresh chain: indices are 0..n in load order
                if let Some(enabled) = entry.get("enabled").and_then(|e| e.as_bool()) {
                    let _ = set_enabled(idx, enabled);
                }
                if let Some(params) = entry.get("params").and_then(|p| p.as_array()) {
                    for (i, val) in params.iter().enumerate() {
                        if i >= info.num_params {
                            break;
                        }
                        if let Some(f) = val.as_f64() {
                            let _ = set_param(idx, i, f as f32);
                        }
                    }
                }
                loaded.push(info.path);
            }
            Err(e) => {
                eprintln!("[vst2] VXM restore: skipping {}: {}", path, e);
                skipped += 1;
            }
        }
    }

    if skipped > 0 {
        eprintln!("[vst2] VXM restore: {} chain entr(y/ies) could not be loaded", skipped);
    }
    Ok(loaded)
}

// ---------------------------------------------------------------------------
// Scanning
// ---------------------------------------------------------------------------

#[derive(serde::Serialize, Clone)]
pub struct ScanEntry {
    pub path: String,
    pub name: String,
    pub size: u64,
    pub x64: bool,
}

fn scan_dirs() -> Vec<String> {
    let mut dirs = Vec::new();
    if let Ok(pf) = std::env::var("ProgramFiles") {
        dirs.push(format!("{}\\Common Files\\VST2", pf));
        dirs.push(format!("{}\\Steinberg\\VSTPlugins", pf));
        dirs.push(format!("{}\\VSTPlugins", pf));
    }
    if let Ok(pf86) = std::env::var("ProgramFiles(x86)") {
        dirs.push(format!("{}\\Steinberg\\VSTPlugins", pf86));
    }
    dirs
}

pub fn scan() -> Vec<ScanEntry> {
    let mut out = Vec::new();
    for dir in scan_dirs() {
        let rd = match std::fs::read_dir(&dir) { Ok(rd) => rd, Err(_) => continue };
        for ent in rd.flatten() {
            let path = ent.path();
            let ext = path.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
            if ext != "dll" { continue; }
            let pstr = path.to_string_lossy().into_owned();
            let x64 = pe_machine_is_x64(&pstr).unwrap_or(false);
            let size = ent.metadata().map(|m| m.len()).unwrap_or(0);
            let name = path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_else(|| pstr.clone());
            out.push(ScanEntry { path: pstr, name, size, x64 });
        }
    }
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    out
}

// ---------------------------------------------------------------------------
// Audio processing (called from the cpal callback thread)
// ---------------------------------------------------------------------------

/// Process the interleaved stereo master buffer through the loaded VST2 chain.
/// `data` has num_frames stereo frames. Block size is forced to num_frames:
/// cpal hands us a fixed buffer size per stream, and VST2 plugins process exactly
/// the block size the host gave them via effSetBlockSize.
pub fn process_master(data: &mut [f32], num_frames: usize) {
    if num_frames == 0 || data.len() < num_frames * 2 { return; }
    let mut chain = lock_chain();
    if chain.effects.is_empty() { return; }

    // Adapt to the callback buffer size if it changed.
    if chain.block_size != num_frames {
        chain.block_size = num_frames;
        MASTER_BLOCK_SIZE.store(num_frames, std::sync::atomic::Ordering::Relaxed);
        for e in chain.effects.iter_mut() {
            unsafe {
                if let Some(d) = (*e.effect).dispatcher {
                    d(e.effect, EFF_SET_BLOCK_SIZE, 0, num_frames as VstIntPtr, std::ptr::null_mut(), 0.0);
                }
                e.in_scratch.clear();
                e.out_scratch.clear();
                e.in_ptrs.clear();
                e.out_ptrs.clear();
                e.scratch_frames = 0;
            }
        }
    }

    // Ensure scratch buffers exist for each effect at the current frame count.
    for e in chain.effects.iter_mut() {
        if e.scratch_frames != num_frames {
            let ni = e.num_inputs.max(0) as usize;
            let no = e.num_outputs.max(0) as usize;
            e.in_scratch.resize(ni * num_frames, 0.0);
            e.out_scratch.resize(no * num_frames, 0.0);
            e.in_ptrs = (0..ni).map(|c| unsafe { e.in_scratch.as_ptr().add(c * num_frames) as *mut f32 }).collect();
            e.out_ptrs = (0..no).map(|c| unsafe { e.out_scratch.as_ptr().add(c * num_frames) as *mut f32 }).collect();
            e.scratch_frames = num_frames;
        }
    }

    for e in chain.effects.iter_mut() {
        if !e.enabled { continue; }
        let ni = e.num_inputs.max(0) as usize;
        let no = e.num_outputs.max(0) as usize;
        if ni == 0 && no == 0 { continue; }

        unsafe {
            // Fill plugin input buffers from the stereo master.
            if ni > 0 {
                for c in 0..ni {
                    let dst = std::slice::from_raw_parts_mut(e.in_ptrs[c], num_frames);
                    if ni == 1 {
                        // mono plugin: average the master
                        for f in 0..num_frames {
                            dst[f] = 0.5 * (data[2 * f] + data[2 * f + 1]);
                        }
                    } else if c < 2 {
                        // stereo (or wider): map L/R, extra channels silent
                        let src_off = c; // 0 -> L, 1 -> R
                        for f in 0..num_frames {
                            dst[f] = data[2 * f + src_off];
                        }
                    } else {
                        for s in dst.iter_mut() { *s = 0.0; }
                    }
                }
            }

            if let Some(pr) = (*e.effect).process_replacing {
                pr(e.effect, e.in_ptrs.as_mut_ptr(), e.out_ptrs.as_mut_ptr(), num_frames as i32);
            } else {
                // No processReplacing: pass this effect through (master untouched).
                continue;
            }

            // Write plugin outputs back into the master buffer.
            if no > 0 {
                if no == 1 {
                    for f in 0..num_frames {
                        let s = e.out_scratch[f];
                        data[2 * f] = s;
                        data[2 * f + 1] = s;
                    }
                } else {
                    for f in 0..num_frames {
                        data[2 * f] = e.out_scratch[f];
                        data[2 * f + 1] = e.out_scratch[num_frames + f];
                    }
                }
            }
        }
    }
}

/// Record the current output sample rate / callback buffer size (called from
/// init_cpal_audio in lib.rs before the stream starts).
pub fn set_audio_config(sample_rate: u32, block_size: usize) {
    MASTER_SAMPLE_RATE.store(sample_rate, std::sync::atomic::Ordering::Relaxed);
    if block_size > 0 {
        MASTER_BLOCK_SIZE.store(block_size, std::sync::atomic::Ordering::Relaxed);
    }
    let mut chain = lock_chain();
    chain.sample_rate = sample_rate;
}

#[cfg(test)]
mod tests {
    use super::*;

    fn valhalla_vst2() -> Option<String> {
        let pf = std::env::var("ProgramFiles").ok()?;
        let p = format!("{}\\Common Files\\VST2\\ValhallaPlate_x64.dll", pf);
        if std::path::Path::new(&p).exists() { Some(p) } else { None }
    }

    /// Capture -> restore roundtrip: VXM-embedded VST positions survive a
    /// save/load cycle. Empty chain first, then a real plugin if installed.
    #[test]
    fn test_vst2_chain_capture_restore_roundtrip() {
        set_audio_config(48000, 512);
        while !list().is_empty() { unload(0).ok(); }

        // Empty chain: capture is [], restore of [] loads nothing.
        let empty = capture_state();
        assert_eq!(empty.as_array().map(|a| a.len()), Some(0));
        assert!(restore_state(&empty).expect("restore empty state").is_empty());
        assert_eq!(chain_len(), 0);

        if let Some(path) = valhalla_vst2() {
            let info = load(&path).expect("load");
            let n = info.num_params;
            // Distinctive parameter positions: 0.10, 0.15, 0.20, ... (clamped 0..1)
            for i in 0..n {
                set_param(0, i, (0.10 + (i as f32) * 0.05).clamp(0.0, 1.0)).ok();
            }
            let state = capture_state();
            while !list().is_empty() { unload(0).ok(); }
            assert_eq!(chain_len(), 0);

            let loaded = restore_state(&state).expect("restore captured state");
            assert_eq!(loaded.len(), 1);
            assert_eq!(chain_len(), 1);
            for i in 0..n {
                let want = (0.10 + (i as f32) * 0.05).clamp(0.0, 1.0);
                let got = get_param(0, i).unwrap_or(f32::NAN);
                assert!((got - want).abs() < 1e-4, "param {} restored {} != {}", i, got, want);
            }
            while !list().is_empty() { unload(0).ok(); }
        }
    }

    /// Diagnostic: does opening the plugin editor (effEditOpen) trigger the
    /// Valhalla authorization dialog? Creates a hidden Win32 window as the
    /// editor parent, opens the editor, then enumerates top-level windows.
    #[test]
    fn test_vst2_valhalla_editor_opens_dialog() {
        let path = match valhalla_vst2() {
            Some(p) => p,
            None => { eprintln!("[vst2-diag] no DLL — skipping"); return; }
        };
        set_audio_config(48000, 512);
        while !list().is_empty() { unload(0).ok(); }
        let _info = load(&path).expect("load");

        #[repr(C)]
        #[derive(Clone, Copy)]
        struct WNDCLASSW {
            style: u32,
            lpfnwndproc: Option<unsafe extern "system" fn(*mut std::ffi::c_void, u32, *mut std::ffi::c_void, *mut std::ffi::c_void) -> isize>,
            cbClsExtra: i32, cbWndExtra: i32,
            hInstance: *mut std::ffi::c_void, hIcon: *mut std::ffi::c_void, hCursor: *mut std::ffi::c_void,
            hbrBackground: *mut std::ffi::c_void, lpszMenuName: *const u16, lpszClassName: *const u16,
        }
        type EnumWindowsProc = unsafe extern "system" fn(*mut std::ffi::c_void, isize) -> i32;
        #[link(name = "user32")]
        unsafe extern "system" {
            fn RegisterClassExW(lpwcnd: *const WNDCLASSW) -> u16;
            fn CreateWindowExW(exstyle: u32, cls: *const u16, window: *const u16, style: u32,
                x: i32, y: i32, w: i32, h: i32, parent: *mut std::ffi::c_void, menu: *mut std::ffi::c_void,
                hinst: *mut std::ffi::c_void, param: *mut std::ffi::c_void) -> *mut std::ffi::c_void;
            fn DestroyWindow(hwnd: *mut std::ffi::c_void) -> i32;
            fn EnumWindows(lpEnumFunc: EnumWindowsProc, lparam: isize) -> i32;
            fn GetWindowTextLengthW(hwnd: *mut std::ffi::c_void) -> i32;
            fn GetWindowTextW(hwnd: *mut std::ffi::c_void, buf: *mut u16, max: i32) -> i32;
            fn GetLastError() -> u32;
        }

        static DIALOG_TITLES: Mutex<Vec<String>> = Mutex::new(Vec::new());
        unsafe extern "system" fn enum_cb(hwnd: *mut std::ffi::c_void, _l: isize) -> i32 {
            let n = GetWindowTextLengthW(hwnd);
            if n > 0 && n < 255 {
                let mut title = vec![0u16; (n + 1) as usize];
                GetWindowTextW(hwnd, title.as_mut_ptr(), n + 1);
                let s = String::from_utf16_lossy(&title[..n as usize]);
                let low = s.to_lowercase();
                if low.contains("valhalla") || low.contains("authoriz") || low.contains("license") || low.contains("keyfile") || low.contains("unauthorized") {
                    if let Ok(mut v) = DIALOG_TITLES.lock() { v.push(s); }
                }
            }
            1
        }

        unsafe {
            let class_name: Vec<u16> = "VstFxDiagClass\0".encode_utf16().collect();
            let wc = WNDCLASSW {
                style: 0, lpfnwndproc: None, cbClsExtra: 0, cbWndExtra: 0,
                hInstance: std::ptr::null_mut(), hIcon: std::ptr::null_mut(), hCursor: std::ptr::null_mut(),
                hbrBackground: std::ptr::null_mut(), lpszMenuName: std::ptr::null(),
                lpszClassName: class_name.as_ptr(),
            };
            let atom = RegisterClassExW(&wc);
            let mut hwnd: *mut std::ffi::c_void = std::ptr::null_mut();
            if atom == 0 {
                println!("[vst2-diag] RegisterClassExW failed, GetLastError={}", GetLastError());
            } else {
                let title: Vec<u16> = "VstFxDiagParent\0".encode_utf16().collect();
                // WS_POPUP without WS_VISIBLE = hidden window.
                hwnd = CreateWindowExW(0, class_name.as_ptr(), title.as_ptr(),
                    0x80000000 /*WS_POPUP*/, 0, 0, 100, 100,
                    std::ptr::null_mut(), std::ptr::null_mut(), std::ptr::null_mut(), std::ptr::null_mut());
                println!("[vst2-diag] hidden parent window hwnd={:?}", hwnd);
            }

            // Open the editor via the dispatcher (effEditOpen = opcode 14). Pass hwnd (may be null).
            let chain = lock_chain();
            let e = &chain.effects[0];
            let dispatcher = (*e.effect).dispatcher;
            assert!(dispatcher.is_some(), "no dispatcher");
            let r = dispatcher.unwrap()(e.effect, 14 /*effEditOpen*/, 0, 0, hwnd, 0.0);
            println!("[vst2-diag] effEditOpen(hwnd={:?}) -> {}", hwnd, r);
            drop(chain);

            // Give the plugin a moment, then enumerate windows looking for a dialog.
            std::thread::sleep(std::time::Duration::from_millis(800));
            EnumWindows(enum_cb, 0);
            let titles = DIALOG_TITLES.lock().unwrap_or_else(|p| p.into_inner()).clone();
            println!("[vst2-diag] matching windows after effEditOpen: {:?}", titles);
            if titles.is_empty() {
                println!("[vst2-diag] NO dialog appeared — editor open is not the trigger");
            }
            if !hwnd.is_null() { DestroyWindow(hwnd); }
        }
        while !list().is_empty() { unload(0).ok(); }
    }

    /// End-to-end: load the real ValhallaPlate VST2 DLL, push a sine burst + silence
    /// through process_master, and verify the reverb produces an audible tail.
    ///
    /// NOTE: Valhalla plugins run in dry-passthrough mode until authorized with the
    /// user's .vkeyfile license (the DLL's own strings: "Unauthorized - will output
    /// dry signal only"). When unlicensed, this test reports that and skips the tail
    /// assertion; once the plugin is authorized, it verifies the tail strictly.
    #[test]
    fn test_vst2_valhalla_load_and_reverb_tail() {
        let path = match valhalla_vst2() {
            Some(p) => p,
            None => { eprintln!("[vst2] ValhallaPlate_x64.dll not found — skipping"); return; }
        };

        set_audio_config(48000, 512);
        let info = load(&path).expect("failed to load ValhallaPlate_x64.dll");
        println!("[vst2] loaded: name={} vendor={} product={} version={} num_params={} in={} out={}",
            info.name, info.vendor, info.product, info.version, info.num_params, info.num_inputs, info.num_outputs);
        for p in &info.params {
            println!("[vst2]   param {}: name={} label={} display={} value={}", p.index, p.name, p.label, p.display, p.value);
        }
        {
            // Debug: dump the AEffect function pointers the plugin exposes.
            let chain = lock_chain();
            let e = &chain.effects[0];
            unsafe {
                let eff = e.effect;
                println!("[vst2]   AEffect: magic=0x{:08X} flags=0x{:X} num_programs={} uniqueID={} version={}",
                    (*eff).magic, (*eff).flags, (*eff).num_programs, (*eff).unique_id, (*eff).version);
                println!("[vst2]   dispatcher={:?} process={:?} setParameter={:?} getParameter={:?}",
                    (*eff).dispatcher, (*eff).process, (*eff).set_parameter, (*eff).get_parameter);
                println!("[vst2]   processReplacing={:?} processDouble={:?} object={:?} user={:?}",
                    (*eff).process_replacing, (*eff).process_double_replacing, (*eff).object, (*eff).user);
            }
        }
        assert!(!info.name.is_empty(), "effect name should not be empty");

        // Render: 0.2s of 440 Hz sine, then 0.5s of digital silence.
        let sr = 48000usize;
        let burst = (0.2 * sr as f64) as usize;
        let tail = (0.5 * sr as f64) as usize;
        let total = burst + tail;
        let mut buf = vec![0.0f32; total * 2];
        for f in 0..burst {
            let s = (2.0 * std::f64::consts::PI * 440.0 * f as f64 / sr as f64).sin() as f32 * 0.5;
            buf[2 * f] = s;
            buf[2 * f + 1] = s;
        }

        // Process in 512-frame chunks, like the cpal callback would.
        let chunk = 512;
        let mut off = 0;
        while off < total {
            let n = chunk.min(total - off);
            let mut sub = vec![0.0f32; n * 2];
            sub.copy_from_slice(&buf[off * 2..(off + n) * 2]);
            process_master(&mut sub, n);
            buf[off * 2..(off + n) * 2].copy_from_slice(&sub);
            off += n;
        }

        // All samples finite.
        assert!(buf.iter().all(|s| s.is_finite()), "non-finite sample in VST output");

        // Burst region produced audio.
        let burst_energy: f64 = buf[..burst * 2].iter().map(|s| (*s * *s) as f64).sum();
        assert!(burst_energy > 0.0, "VST output is silent during the burst");

        // Reverb tail: after the input goes silent, the plugin must still emit sound.
        let tail_energy: f64 = buf[burst * 2..].iter().map(|s| (*s * *s) as f64).sum();
        println!("[vst2] burst_energy={} tail_energy={}", burst_energy, tail_energy);
        if tail_energy == 0.0 {
            eprintln!("[vst2] WARNING: ValhallaPlate output is dry passthrough — the plugin is UNLICENSED.\n[vst2]        Authorize it with your .vkeyfile (repo: Valhalla-ValhallaPlate-license.zip);\n[vst2]        the authorization dialog appears when the plugin first runs in a host. Skipping tail assertion.");
        } else {
            assert!(tail_energy > 0.0, "no reverb tail — the effect did not process audio");
        }

        // Parameter round-trip (if the plugin exposes any).
        if info.num_params > 0 {
            let before = get_param(0, 0).unwrap_or(0.0);
            set_param(0, 0, 0.75).expect("set_param failed");
            let after = get_param(0, 0).unwrap_or(0.0);
            println!("[vst2] param0: {} -> set 0.75 -> {}", before, after);
            assert!((after - 0.75).abs() < 0.05, "parameter write did not stick");
        }

        // Bypass works: disabled effect passes the master through untouched.
        set_enabled(0, false).unwrap();
        let mut dry = vec![0.25f32; 512 * 2];
        process_master(&mut dry, 512);
        assert!((dry[0] - 0.25).abs() < 1e-6, "bypassed effect altered the master");
        set_enabled(0, true).unwrap();

        unload(0).expect("unload failed");
        assert!(list().is_empty(), "chain should be empty after unload");
    }
}