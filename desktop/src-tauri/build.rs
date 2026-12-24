fn main() {
    // Listing the commands means a page can only call them when capabilities/site.json says so.
    let commands = tauri_build::AppManifest::new().commands(&["notify", "set_unread"]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(commands))
        .expect("failed to prepare the Tauri build");
}
