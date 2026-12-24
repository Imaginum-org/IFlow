//! The few choices the app itself remembers. Everything else lives in the person's IFlow account.

use std::{fs, path::PathBuf, sync::Mutex};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    pub notifications_paused: bool,
    /// "IFlow is still running" is said once, the first time the window is closed.
    pub told_about_tray: bool,
}

pub struct Store(Mutex<Settings>);

fn file(app: &AppHandle) -> Option<PathBuf> {
    Some(app.path().app_config_dir().ok()?.join("settings.json"))
}

impl Store {
    /// A missing or damaged file just means the defaults.
    pub fn load(app: &AppHandle) -> Self {
        let saved = file(app)
            .and_then(|f| fs::read(f).ok())
            .and_then(|bytes| serde_json::from_slice(&bytes).ok());
        Self(Mutex::new(saved.unwrap_or_default()))
    }

    pub fn get(&self) -> Settings {
        self.0.lock().map(|s| s.clone()).unwrap_or_default()
    }

    pub fn change(&self, app: &AppHandle, edit: impl FnOnce(&mut Settings)) {
        let Ok(mut settings) = self.0.lock() else { return };
        edit(&mut settings);
        let Some(file) = file(app) else { return };
        if let Some(folder) = file.parent() {
            let _ = fs::create_dir_all(folder);
        }
        if let Ok(json) = serde_json::to_vec_pretty(&*settings) {
            let _ = fs::write(file, json);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn older_and_newer_files_still_load() {
        assert_eq!(serde_json::from_str::<Settings>("{}").unwrap(), Settings::default());
        let newer: Settings = serde_json::from_str(r#"{"notificationsPaused":true,"later":1}"#).unwrap();
        assert!(newer.notifications_paused && !newer.told_about_tray);
    }
}
