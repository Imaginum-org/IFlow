//! Which addresses open inside the app, and which open in the person's normal browser.

use tauri::Url;

pub const SITE: &str = "https://iflow2.imaginum.in";

/// Connecting Google or GitHub starts here and finishes on their pages. Google refuses to sign
/// people in inside an app window, and the way back needs the same browser, so the whole trip
/// happens in the normal one.
const BROWSER_ONLY: [&str; 2] = ["/api/google/connect", "/api/github/install"];

#[derive(Debug, PartialEq, Eq)]
pub enum Place {
    App,
    Browser,
    Nowhere,
}

pub fn site() -> Url {
    Url::parse(SITE).expect("SITE is a valid address")
}

pub fn is_site(url: &Url) -> bool {
    url.origin() == site().origin()
}

/// The page that ships with the app ("Opening IFlow", "You're offline").
fn is_start_page(url: &Url) -> bool {
    url.scheme() == "http" && url.host_str() == Some("tauri.localhost")
}

pub fn place_for(url: &Url) -> Place {
    match url.scheme() {
        "http" | "https" if is_start_page(url) => Place::App,
        "http" | "https" if is_site(url) => {
            if BROWSER_ONLY.contains(&url.path()) {
                Place::Browser
            } else {
                Place::App
            }
        }
        "http" | "https" | "mailto" | "tel" => Place::Browser,
        "about" => Place::App,
        // Files the page made itself, such as "Download for Word". origin() of a blob: address is
        // the page that made it.
        "blob" if is_site(url) => Place::App,
        _ => Place::Nowhere,
    }
}

/// A path the website sent us ("/board/1?ticket=2") as a full address, or None when it would lead
/// anywhere but IFlow.
pub fn page(path: &str) -> Option<Url> {
    if !path.starts_with('/') || path.starts_with("//") || path.contains('\\') {
        return None;
    }
    site().join(path).ok().filter(is_site)
}

/// Path, query and hash of an IFlow address.
pub fn path_of(url: &Url) -> String {
    url.as_str()[url.origin().ascii_serialization().len()..].to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn place(url: &str) -> Place {
        place_for(&Url::parse(url).unwrap())
    }

    #[test]
    fn iflow_and_its_own_page_open_in_the_app() {
        assert_eq!(place("https://iflow2.imaginum.in/overview"), Place::App);
        assert_eq!(place("https://iflow2.imaginum.in/board/1?ticket=2"), Place::App);
        assert_eq!(place("http://tauri.localhost/index.html?next=%2Foverview"), Place::App);
        assert_eq!(place("about:blank"), Place::App);
        assert_eq!(place("blob:https://iflow2.imaginum.in/6f1c"), Place::App);
    }

    #[test]
    fn other_sites_open_in_the_browser() {
        assert_eq!(place("https://meet.google.com/abc"), Place::Browser);
        assert_eq!(place("mailto:someone@example.com"), Place::Browser);
        assert_eq!(place("https://iflow2.imaginum.in.example.com/"), Place::Browser);
        assert_eq!(place("https://iflow2.imaginum.in@example.com/"), Place::Browser);
        assert_eq!(place("http://iflow2.imaginum.in/"), Place::Browser);
        assert_eq!(place("https://iflow2.imaginum.in:8443/"), Place::Browser);
        assert_eq!(place("https://tauri.localhost/"), Place::Browser);
    }

    #[test]
    fn connecting_google_or_github_happens_in_the_browser() {
        assert_eq!(place("https://iflow2.imaginum.in/api/google/connect"), Place::Browser);
        assert_eq!(place("https://iflow2.imaginum.in/api/github/install"), Place::Browser);
    }

    #[test]
    fn files_and_programs_never_open() {
        assert_eq!(place("file:///C:/Windows/System32/calc.exe"), Place::Nowhere);
        assert_eq!(place("ms-settings:privacy"), Place::Nowhere);
        assert_eq!(place("javascript:alert(1)"), Place::Nowhere);
        assert_eq!(place("data:text/html,hi"), Place::Nowhere);
        assert_eq!(place("blob:https://example.com/6f1c"), Place::Nowhere);
    }

    #[test]
    fn notifications_only_lead_to_iflow() {
        assert_eq!(page("/chat/1").unwrap().as_str(), "https://iflow2.imaginum.in/chat/1");
        assert_eq!(page("/board/1?ticket=2").unwrap().query(), Some("ticket=2"));
        for bad in ["", "chat", "//example.com", "/\\example.com", "https://example.com", "javascript:alert(1)"] {
            assert!(page(bad).is_none(), "{bad:?} must not open");
        }
    }

    #[test]
    fn path_of_keeps_the_query_and_hash() {
        let url = Url::parse("https://iflow2.imaginum.in/docs/1?a=b#c").unwrap();
        assert_eq!(path_of(&url), "/docs/1?a=b#c");
        assert_eq!(page(&path_of(&url)).unwrap(), url);
    }
}
