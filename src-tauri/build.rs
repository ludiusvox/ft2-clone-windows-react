fn main() {
    println!("cargo:rerun-if-changed=../src/engine/ft2_api.c");
    println!("cargo:rerun-if-changed=../src/engine/ft2_api.h");

    println!("cargo:rustc-link-lib=SDL2");
    #[cfg(target_os = "linux")]
    println!("cargo:rustc-link-lib=asound");

    cc::Build::new()
        .file("../src/engine/ft2_api.c")
        .file("../src/engine/ft2_audio.c")
        .file("../src/engine/ft2_replayer.c")
        .file("../src/engine/ft2_structs.c")
        .file("../src/engine/ft2_tables.c")
        .file("../src/engine/mixer/ft2_mix.c")
        .file("../src/engine/mixer/ft2_windowed_sinc.c")
        .include("../src/engine")
        .compile("ft2engine");

    tauri_build::build();
}
