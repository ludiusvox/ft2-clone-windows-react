fn main() {
    // Watch the whole engine directory: any C/H change must recompile the engine
    // (previously only ft2_api.* and ft2_midi.* were watched, so edits to
    // ft2_audio.c / ft2_replayer.c / mixer headers were silently NOT rebuilt).
    println!("cargo:rerun-if-changed=../src/engine");

    // Vendored SDL2 2.32.10 (x64) for Windows lives in ../sdl2/.
    // On Windows, link against it explicitly; on Linux the system SDL2 is used.
    #[cfg(windows)]
    {
        let manifest = std::env::var("CARGO_MANIFEST_DIR").unwrap_or_else(|_| ".".into());
        let lib_dir = std::path::Path::new(&manifest).join("../sdl2/lib");
        println!("cargo:rustc-link-search=native={}", lib_dir.display());
        println!("cargo:rustc-link-lib=dylib=SDL2");
        println!("cargo:rerun-if-changed=../sdl2/lib/SDL2.lib");

        // Copy SDL2.dll next to the final exe (target/<profile>/) so the app runs.
        if let Ok(out_dir) = std::env::var("OUT_DIR") {
            let mut dir = std::path::PathBuf::from(&out_dir);
            for _ in 0..6 {
                let name = dir.file_name().map(|n| n.to_string_lossy().into_owned());
                if let Some(n) = name {
                    if n == "debug" || n == "release" {
                        let src = std::path::Path::new(&manifest).join("../sdl2/bin/SDL2.dll");
                        let dst = dir.join("SDL2.dll");
                        if src.exists() && !dst.exists() {
                            let _ = std::fs::copy(&src, &dst);
                        }
                        break;
                    }
                }
                match dir.parent() {
                    Some(p) => dir = p.to_path_buf(),
                    None => break,
                }
            }
        }
    }
    #[cfg(not(windows))]
    println!("cargo:rustc-link-lib=SDL2");
    #[cfg(target_os = "linux")]
    println!("cargo:rustc-link-lib=asound");

    let mut cfg = cc::Build::new();
    cfg.file("../src/engine/ft2_api.c")
        .file("../src/engine/ft2_midi.c")
        .file("../src/engine/ft2_audio.c")
        .file("../src/engine/ft2_replayer.c")
        .file("../src/engine/ft2_structs.c")
        .file("../src/engine/ft2_tables.c")
        .file("../src/engine/mixer/ft2_mix.c")
        .file("../src/engine/mixer/ft2_windowed_sinc.c")
        .include("../src/engine");
    #[cfg(windows)]
    cfg.include("../sdl2/include");
    cfg.compile("ft2engine");

    tauri_build::build();
}
