//! IFlow for Windows: a small program around the live IFlow website. See desktop/README.md.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod links;
mod notify;
mod settings;
mod tray;
mod update;
#[cfg(windows)]
mod web_errors;
mod window;

use tauri::Manager;
use tauri_plugin_window_state::StateFlags;

/// Set by "Start with Windows": wait near the clock instead of opening the window.
const HIDDEN: &str = "--hidden";

fn main() {
    let hidden = std::env::args().any(|arg| arg == HIDDEN);

    tauri::Builder::default()
        // First, so opening IFlow twice just brings the running one forward.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| window::show(app)))
        .plugin(tauri_plugin_autostart::Builder::new().arg(HIDDEN).app_name("IFlow").build())
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED)
                .with_filter(|label| label == window::MAIN)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![notify::notify, notify::set_unread])
        .on_window_event(window::on_event)
        .setup(move |app| {
            let app = app.handle();
            app.manage(settings::Store::load(app));
            update::start(app)?;
            tray::create(app)?;
            window::create_main(app, hidden)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("IFlow couldn't start");
}
