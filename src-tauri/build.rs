fn main() {
    // Tell Cargo to re-run this script if the C Engine changes
    println!("cargo:rerun-if-changed=../src/engine/ft2_api.c");
    println!("cargo:rerun-if-changed=../src/engine/ft2_api.h");

    // Use the `cc` crate to compile the C files into a static library bound to Rust
    cc::Build::new()
        .file("../src/engine/ft2_api.c")
        // NOTE: We will add ft2_replayer.c, ft2_mix.c, etc. here later
        .compile("ft2engine"); // Output will be libft2engine.a

    tauri_build::build();
}
