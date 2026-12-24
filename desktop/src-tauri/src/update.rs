//! Updates of the Windows part. (The IFlow screens come from the website and are always current.)
//! A new version is downloaded quietly and checked against our signature; it is installed when the
//! person clicks the notification or "Restart to update".

use std::{sync::Mutex, time::Duration};

use tauri::{AppHandle, Manager};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::{
    notify::{self, Click},
    tray,
};

const EVERY: Duration = Duration::from_secs(6 * 60 * 60);

#[derive(Default)]
pub struct Ready(Mutex<Option<(Update, Vec<u8>)>>);

/// Only release builds know where updates come from (tauri.release.conf.json).
pub fn available(app: &AppHandle) -> bool {
    app.config().plugins.0.contains_key("updater")
}

pub fn start(app: &AppHandle) -> tauri::Result<()> {
    app.manage(Ready::default());
    if !available(app) {
        return Ok(());
    }
    app.plugin(tauri_plugin_updater::Builder::new().build())?;
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        loop {
            if let Err(error) = check(&app).await {
                eprintln!("update check failed: {error}");
            }
            tokio::time::sleep(EVERY).await;
        }
    });
    Ok(())
}

/// Finds and downloads a newer version. True when one is ready to install.
async fn check(app: &AppHandle) -> tauri_plugin_updater::Result<bool> {
    let Some(update) = app.updater()?.check().await? else { return Ok(false) };
    let version = update.version.clone();
    let ready = app.state::<Ready>();
    let have = |r: &Ready| r.0.lock().is_ok_and(|r| r.as_ref().is_some_and(|(u, _)| u.version == version));
    if have(&ready) {
        return Ok(true);
    }
    let bytes = update.download(|_, _| {}, || {}).await?;
    if let Ok(mut slot) = ready.0.lock() {
        *slot = Some((update, bytes));
    }
    tray::set_update_label(app, &format!("Restart to update to {version}"));
    notify::show(app, "An IFlow update is ready", "Click to restart IFlow and update. It takes a few seconds.", Click::Update);
    Ok(true)
}

/// "Check for updates" or "Restart to update" in the menu near the clock.
pub fn pressed(app: &AppHandle) {
    if app.state::<Ready>().0.lock().is_ok_and(|r| r.is_some()) {
        install(app);
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        match check(&app).await {
            Ok(true) => {}
            Ok(false) => notify::show(&app, "IFlow is up to date", &format!("You have version {}.", app.package_info().version), Click::Show),
            Err(_) => notify::show(&app, "Couldn't check for updates", "Check your internet connection and try again.", Click::Show),
        }
    });
}

/// Starts the installer, which closes IFlow and opens the new version.
pub fn install(app: &AppHandle) {
    let ready = app.state::<Ready>().0.lock().ok().and_then(|mut r| r.take());
    let Some((update, bytes)) = ready else { return };
    if update.install(bytes).is_err() {
        tray::set_update_label(app, "Check for updates");
        notify::show(app, "The update didn't install", "Download the latest version from the IFlow website.", Click::Open("/download".into()));
    }
}
