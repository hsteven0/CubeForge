fn main() {
    // Without this, a new icon stays out of the .exe until something else changes.
    println!("cargo:rerun-if-changed=icons/icon.ico");
    tauri_build::build()
}
