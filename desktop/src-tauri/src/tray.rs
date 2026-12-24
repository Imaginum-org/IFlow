//! The icon near the clock and its menu.

use tauri::{
    image::Image,
    menu::{CheckMenuItemBuilder, MenuBuilder, MenuItem, MenuItemBuilder},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, Wry,
};
use tauri_plugin_autostart::ManagerExt;

use crate::{settings::Store, update, window};

const ID: &str = "main";
const ICON: &[u8] = include_bytes!("../icons/tray.png");
const ICON_UNREAD: &[u8] = include_bytes!("../icons/tray-unread.png");

/// The "Check for updates" line, which turns into "Restart to update".
pub struct UpdateItem(MenuItem<Wry>);

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItemBuilder::with_id("open", "Open IFlow").build(app)?;
    let pause = CheckMenuItemBuilder::with_id("pause", "Pause notifications")
        .checked(app.state::<Store>().get().notifications_paused)
        .build(app)?;
    let autostart = CheckMenuItemBuilder::with_id("autostart", "Start with Windows")
        .checked(app.autolaunch().is_enabled().unwrap_or(false))
        .build(app)?;
    let version = MenuItemBuilder::with_id("version", format!("Version {}", app.package_info().version))
        .enabled(false)
        .build(app)?;
    let update = MenuItemBuilder::with_id("update", "Check for updates")
        .enabled(update::available(app))
        .build(app)?;
    let quit = MenuItemBuilder::with_id("quit", "Quit IFlow").build(app)?;

    let menu = MenuBuilder::new(app)
        .item(&open)
        .separator()
        .item(&pause)
        .item(&autostart)
        .separator()
        .item(&version)
        .item(&update)
        .separator()
        .item(&quit)
        .build()?;
    app.manage(UpdateItem(update));

    TrayIconBuilder::with_id(ID)
        .icon(Image::from_bytes(ICON)?)
        .tooltip("IFlow")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, event| match event.id().as_ref() {
            "open" => window::show(app),
            "pause" => {
                let paused = pause.is_checked().unwrap_or(false);
                app.state::<Store>().change(app, |s| s.notifications_paused = paused);
            }
            "autostart" => {
                let on = autostart.is_checked().unwrap_or(false);
                let auto = app.autolaunch();
                let done = if on { auto.enable() } else { auto.disable() };
                if done.is_err() {
                    let _ = autostart.set_checked(!on);
                }
            }
            "update" => update::pressed(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                window::show(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

pub fn show_unread(app: &AppHandle, count: u32) {
    let Some(tray) = app.tray_by_id(ID) else { return };
    let icon = if count > 0 { ICON_UNREAD } else { ICON };
    if let Ok(icon) = Image::from_bytes(icon) {
        let _ = tray.set_icon(Some(icon));
    }
    let label = if count > 0 { format!("IFlow: {count} unread") } else { "IFlow".to_string() };
    let _ = tray.set_tooltip(Some(label));
}

pub fn set_update_label(app: &AppHandle, label: &str) {
    if let Some(item) = app.try_state::<UpdateItem>() {
        let _ = item.0.set_text(label);
    }
}
