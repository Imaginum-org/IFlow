//! The IFlow window, and the extra windows it opens for "open in a new tab" links.

use std::sync::atomic::{AtomicU32, Ordering};

use tauri::{
    webview::NewWindowResponse, window::Color, AppHandle, Manager, Url, Webview, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    Window, WindowEvent, Wry,
};

use crate::{
    links::{self, Place},
    notify::{self, Click},
    settings::Store,
};

pub const MAIN: &str = "main";
/// The app's petrol, so the window never flashes white while a page loads.
const PETROL: Color = Color(11, 52, 64, 255);

static PAGES: AtomicU32 = AtomicU32::new(1);

fn open_in_browser(url: &Url) {
    let _ = tauri_plugin_opener::open_url(url.as_str(), None::<&str>);
}

/// What every IFlow window shares: links that leave IFlow open in the normal browser.
fn build<'a>(app: &'a AppHandle, label: &str, url: WebviewUrl) -> WebviewWindowBuilder<'a, Wry, AppHandle> {
    let opener = app.clone();
    WebviewWindowBuilder::new(app, label, url)
        .title("IFlow")
        .background_color(PETROL)
        .zoom_hotkeys_enabled(true)
        // Leaves dropping files to the page, as in a browser.
        .disable_drag_drop_handler()
        .on_navigation(|url| match links::place_for(url) {
            Place::App => true,
            Place::Browser => {
                open_in_browser(url);
                false
            }
            Place::Nowhere => false,
        })
        .on_document_title_changed(|window, title| {
            let _ = window.set_title(if title.is_empty() { "IFlow" } else { &title });
        })
        .on_new_window(move |url, features| match links::place_for(&url) {
            Place::Nowhere => NewWindowResponse::Deny,
            Place::Browser => {
                open_in_browser(&url);
                NewWindowResponse::Deny
            }
            Place::App => {
                let label = format!("page-{}", PAGES.fetch_add(1, Ordering::Relaxed));
                let blank = WebviewUrl::External(Url::parse("about:blank").expect("a valid address"));
                match build(&opener, &label, blank).inner_size(1100.0, 780.0).window_features(features).build() {
                    Ok(window) => {
                        #[cfg(windows)]
                        let _ = crate::web_engine::close_with_page(&window);
                        NewWindowResponse::Create { window }
                    }
                    Err(_) => NewWindowResponse::Deny,
                }
            }
        })
}

/// The main window starts on the page that ships with the app (desktop/ui), which opens IFlow, or
/// says "You're offline" and keeps trying.
pub fn create_main(app: &AppHandle, hidden: bool) -> tauri::Result<()> {
    let about = serde_json::json!({ "version": app.package_info().version.to_string(), "site": links::SITE });
    let window = build(app, MAIN, WebviewUrl::App("index.html".into()))
        // How the website knows it is running in the app (src/lib/desktop/bridge.ts).
        .initialization_script(format!(
            "Object.defineProperty(window, '__IFLOW_DESKTOP__', {{ value: Object.freeze({about}) }});"
        ))
        .inner_size(1280.0, 820.0)
        .min_inner_size(400.0, 560.0)
        .center()
        .visible(false)
        .build()?;
    #[cfg(windows)]
    crate::web_engine::catch_offline(&window)?;
    if hidden {
        set_page_visible(&window, false);
    } else {
        show(app);
    }
    Ok(())
}

/// Tells the page whether anyone can see it, like a browser does for a tab in the background.
/// (Hiding or minimising a window doesn't do that by itself.)
fn set_page_visible(window: &WebviewWindow, visible: bool) {
    let page: &Webview<Wry> = window.as_ref();
    let _ = if visible { page.show() } else { page.hide() };
}

pub fn show(app: &AppHandle) {
    let Some(window) = app.get_webview_window(MAIN) else { return };
    set_page_visible(&window, true);
    let _ = window.show();
    let _ = window.unminimize();
    let _ = window.set_focus();
}

/// Brings IFlow to the front on `path`. The page moves there itself, so nothing half-written is
/// lost to a reload; if it isn't listening (signed out, or offline), the window loads the address.
pub fn open(app: &AppHandle, path: &str) {
    show(app);
    let (Some(window), Some(url)) = (app.get_webview_window(MAIN), links::page(path)) else { return };
    let on_site = window.url().is_ok_and(|now| links::is_site(&now));
    if !on_site {
        let _ = window.navigate(url);
        return;
    }
    let (path, url) = (serde_json::json!(path), serde_json::json!(url.as_str()));
    let _ = window.eval(format!(
        "if (window.dispatchEvent(new CustomEvent('iflow:open', {{ cancelable: true, detail: {path} }}))) location.assign({url});"
    ));
}

/// Closing the main window keeps IFlow running near the clock, so notifications still arrive.
pub fn on_event(window: &Window, event: &WindowEvent) {
    if window.label() != MAIN {
        return;
    }
    let app = window.app_handle();
    let Some(main) = app.get_webview_window(MAIN) else { return };
    match event {
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            let _ = main.hide();
            set_page_visible(&main, false);
            let store = app.state::<Store>();
            if !store.get().told_about_tray {
                store.change(app, |s| s.told_about_tray = true);
                notify::show(
                    app,
                    "IFlow is still running",
                    "You'll keep getting notifications. To close it fully, right-click the IFlow icon near the clock and choose Quit.",
                    Click::Show,
                );
            }
        }
        WindowEvent::Resized(_) => set_page_visible(&main, !main.is_minimized().unwrap_or(false) && main.is_visible().unwrap_or(true)),
        _ => {}
    }
}
