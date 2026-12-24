//! Two things only WebView2, the web engine inside the window, can tell us: that a page couldn't be
//! reached, and that a page closed itself.

use tauri::{Url, WebviewWindow};
use webview2_com::{
    Microsoft::Web::WebView2::Win32::{
        COREWEBVIEW2_WEB_ERROR_STATUS, COREWEBVIEW2_WEB_ERROR_STATUS_CANNOT_CONNECT, COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_ABORTED,
        COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_RESET, COREWEBVIEW2_WEB_ERROR_STATUS_DISCONNECTED,
        COREWEBVIEW2_WEB_ERROR_STATUS_HOST_NAME_NOT_RESOLVED, COREWEBVIEW2_WEB_ERROR_STATUS_SERVER_UNREACHABLE,
        COREWEBVIEW2_WEB_ERROR_STATUS_TIMEOUT,
    },
    NavigationCompletedEventHandler, WindowCloseRequestedEventHandler,
};

use crate::links;

/// Connection problems only. Pages we stopped ourselves, such as links that opened in the browser,
/// also count as "not loaded" and must not end up here.
const UNREACHABLE: [COREWEBVIEW2_WEB_ERROR_STATUS; 7] = [
    COREWEBVIEW2_WEB_ERROR_STATUS_CANNOT_CONNECT,
    COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_ABORTED,
    COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_RESET,
    COREWEBVIEW2_WEB_ERROR_STATUS_DISCONNECTED,
    COREWEBVIEW2_WEB_ERROR_STATUS_HOST_NAME_NOT_RESOLVED,
    COREWEBVIEW2_WEB_ERROR_STATUS_SERVER_UNREACHABLE,
    COREWEBVIEW2_WEB_ERROR_STATUS_TIMEOUT,
];

fn offline_page(failed: Option<Url>) -> Url {
    let next = failed.filter(links::is_site).map_or("/overview".to_string(), |url| links::path_of(&url));
    let mut page = Url::parse("http://tauri.localhost/index.html").expect("a valid address");
    page.query_pairs_mut().append_pair("offline", "1").append_pair("next", &next);
    page
}

/// When IFlow can't be reached, shows our "You're offline" page instead of the engine's error page.
pub fn catch_offline(window: &WebviewWindow) -> tauri::Result<()> {
    let target = window.clone();
    window.with_webview(move |webview| {
        let handler = NavigationCompletedEventHandler::create(Box::new(move |_, args| {
            let Some(args) = args else { return Ok(()) };
            let mut status = COREWEBVIEW2_WEB_ERROR_STATUS::default();
            // SAFETY: WebView2 calls this on the window's own thread with valid arguments.
            unsafe { args.WebErrorStatus(&mut status)? };
            if UNREACHABLE.contains(&status) {
                let _ = target.navigate(offline_page(target.url().ok()));
            }
            Ok(())
        }));
        let mut token = 0;
        // SAFETY: with_webview runs on the window's own thread while the window is alive.
        let added = unsafe { webview.controller().CoreWebView2().and_then(|core| core.add_NavigationCompleted(&handler, &mut token)) };
        if let Err(error) = added {
            eprintln!("offline page not available: {error}");
        }
    })
}

/// A page that calls `window.close()` only removes itself and would leave an empty window behind.
pub fn close_with_page(window: &WebviewWindow) -> tauri::Result<()> {
    let target = window.clone();
    window.with_webview(move |webview| {
        let handler = WindowCloseRequestedEventHandler::create(Box::new(move |_, _| {
            // Later, not now: WebView2 must finish this call before its window goes away.
            let target = target.clone();
            tauri::async_runtime::spawn(async move { target.close() });
            Ok(())
        }));
        let mut token = 0;
        // SAFETY: with_webview runs on the window's own thread while the window is alive.
        let added = unsafe { webview.controller().CoreWebView2().and_then(|core| core.add_WindowCloseRequested(&handler, &mut token)) };
        if let Err(error) = added {
            eprintln!("closing with the page not available: {error}");
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_offline_page_remembers_where_you_were() {
        let page = offline_page(Url::parse("https://iflow2.imaginum.in/board/1?ticket=2&x=y").ok());
        assert_eq!(page.query_pairs().find(|(k, _)| k == "next").unwrap().1, "/board/1?ticket=2&x=y");
        let page = offline_page(Url::parse("https://example.com/x").ok());
        assert_eq!(page.query_pairs().find(|(k, _)| k == "next").unwrap().1, "/overview");
    }
}
