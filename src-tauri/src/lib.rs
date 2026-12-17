use std::ffi::c_int;
use std::time::Duration;
use tauri::Emitter;
use serde::Serialize;

// --- Bindings to our C Engine (`src/engine/ft2_api.c`) ---
extern "C" {
    fn ft2_api_init(sampleRate: c_int) -> c_int;
    fn ft2_api_play();
    fn ft2_api_stop();
    fn ft2_api_tick();
    fn ft2_api_get_sync_state(outState: *mut Ft2SyncState);
}

// Ensure this matches the C struct EXACTLY
#[repr(C)]
#[derive(Clone, Copy, Serialize)]
struct Ft2SyncState {
    song_pos: i32,
    pattern_row: i32,
    tick: i32,
    speed: i32,
    bpm: i32,
}

// --- Tauri Commands (Exposed to React) ---
#[tauri::command]
fn start_playback() {
    unsafe { ft2_api_play(); }
}

#[tauri::command]
fn stop_playback() {
    unsafe { ft2_api_stop(); }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // 1. Init C Engine
    unsafe {
        ft2_api_init(48000);
    }

    tauri::Builder::default()
        .setup(|app| {
            let app_handle = app.handle().clone();

            // 2. Spawn our 60Hz Engine Sync Thread
            std::thread::spawn(move || {
                loop {
                    std::thread::sleep(Duration::from_millis(16)); // ~60fps

                    let mut state = Ft2SyncState {
                        song_pos: 0, pattern_row: 0, tick: 0, speed: 0, bpm: 0
                    };

                    unsafe {
                        ft2_api_tick(); // Advance the engine tick
                        ft2_api_get_sync_state(&mut state); // Get the latest struct
                    }

                    // Send the state struct to React UI!
                    let _ = app_handle.emit("sync-state", state);
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            start_playback,
            stop_playback
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
