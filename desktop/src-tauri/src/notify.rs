//! Windows notifications and the unread mark. `notify` and `set_unread` are the only two things
//! the website can ask of Windows (capabilities/site.json).

use tauri::{image::Image, AppHandle, Manager, State};

use crate::{links, settings::Store, tray, update, window};

/// What a click on a notification does.
#[derive(Clone, Debug)]
pub enum Click {
    Show,
    Open(String),
    Update,
}

fn shorten(text: &str, max: usize) -> String {
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if text.chars().count() <= max {
        return text;
    }
    let cut: String = text.chars().take(max - 1).collect();
    format!("{}…", cut.trim_end())
}

pub fn show(app: &AppHandle, title: &str, body: &str, click: Click) {
    let (title, body) = (shorten(title, 120), shorten(body, 240));
    #[cfg(windows)]
    {
        use tauri_winrt_notification::Toast;
        let app = app.clone();
        // On its own thread: Windows can take a moment, and the window must not wait for it.
        std::thread::spawn(move || {
            let on_click = app.clone();
            let toast = Toast::new(&app.config().identifier)
                .title(&title)
                .text1(&body)
                .on_activated(move |_| {
                    match &click {
                        Click::Show => window::show(&on_click),
                        Click::Open(path) => window::open(&on_click, path),
                        Click::Update => update::install(&on_click),
                    }
                    Ok(())
                });
            if let Err(error) = toast.show() {
                eprintln!("notification not shown: {error}");
            }
        });
    }
    #[cfg(not(windows))]
    let _ = (app, title, body, click);
}

/// Called by the website when something needs the person and the window isn't in front of them.
#[tauri::command]
pub fn notify(app: AppHandle, store: State<'_, Store>, title: String, body: Option<String>, path: Option<String>) {
    if store.get().notifications_paused || title.trim().is_empty() {
        return;
    }
    let click = match path.filter(|p| links::page(p).is_some()) {
        Some(path) => Click::Open(path),
        None => Click::Show,
    };
    show(&app, &title, body.as_deref().unwrap_or_default(), click);
}

const BADGES: [&[u8]; 10] = [
    include_bytes!("../icons/badges/1.png"),
    include_bytes!("../icons/badges/2.png"),
    include_bytes!("../icons/badges/3.png"),
    include_bytes!("../icons/badges/4.png"),
    include_bytes!("../icons/badges/5.png"),
    include_bytes!("../icons/badges/6.png"),
    include_bytes!("../icons/badges/7.png"),
    include_bytes!("../icons/badges/8.png"),
    include_bytes!("../icons/badges/9.png"),
    include_bytes!("../icons/badges/9plus.png"),
];

fn badge(count: u32) -> Option<&'static [u8]> {
    (count > 0).then(|| BADGES[(count.min(10) - 1) as usize])
}

/// The number on the taskbar button and the dot on the icon near the clock.
#[tauri::command]
pub fn set_unread(app: AppHandle, count: u32) {
    let icon = badge(count).and_then(|png| Image::from_bytes(png).ok());
    #[cfg(windows)]
    if let Some(main) = app.get_webview_window(window::MAIN) {
        let _ = main.set_overlay_icon(icon);
    }
    #[cfg(not(windows))]
    let _ = icon;
    tray::show_unread(&app, count);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn long_text_is_cut_and_lines_are_joined() {
        assert_eq!(shorten("  Two\n lines ", 20), "Two lines");
        assert_eq!(shorten("abcdef", 6), "abcdef");
        assert_eq!(shorten("abcdefg", 6), "abcde…");
        assert_eq!(shorten("नमस्ते दुनिया", 200), "नमस्ते दुनिया");
    }

    #[test]
    fn badges_stop_at_nine_plus() {
        assert!(badge(0).is_none());
        assert_eq!(badge(1).unwrap(), BADGES[0]);
        assert_eq!(badge(9).unwrap(), BADGES[8]);
        assert_eq!(badge(10).unwrap(), BADGES[9]);
        assert_eq!(badge(u32::MAX).unwrap(), BADGES[9]);
    }

    #[test]
    fn every_badge_is_a_picture() {
        for png in BADGES {
            assert!(Image::from_bytes(png).is_ok());
        }
    }
}
