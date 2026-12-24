# IFlow for Windows

A small program (Rust, [Tauri 2](https://v2.tauri.app)) that opens the live IFlow in its own window. Accounts, data
and every screen come from the website, so a website release shows up in the app straight away. This folder only holds
what a browser can't do.

| What | Where |
|---|---|
| Which links open in the app and which in the browser | `src-tauri/src/links.rs` |
| The window, "open in a new tab" windows, closing to the tray | `src-tauri/src/window.rs` |
| Windows notifications, the number on the taskbar button | `src-tauri/src/notify.rs` |
| The icon near the clock and its menu | `src-tauri/src/tray.rs` |
| Updates of this program | `src-tauri/src/update.rs` |
| "IFlow can't connect" | `ui/`, `src-tauri/src/web_engine.rs` |
| The website's side | `src/lib/desktop/`, `src/components/shared/DesktopBridge.tsx` |

## Rules

- The website may ask Windows for two things only: `notify` and `set_unread`, from the main window
  (`src-tauri/capabilities/site.json`). Add a command to that file **and** to `build.rs`, and think twice.
- A path from the website must pass `links::page` before the app opens it.
- Old copies of the app stay installed for a long time. Keep the website working with them: never rename
  `notify`, `set_unread`, `iflow:open` or `__IFLOW_DESKTOP__`.
- `SITE` in `links.rs`, `capabilities/site.json` and `tauri.conf.json` (`connect-src`) all hold the address. When it
  changes, keep the old one redirecting until everyone has updated.

## Build

GitHub builds it (`.github/workflows/windows-app.yml`), so nobody needs Rust installed. A push to the branch
`windows-app` that touches this folder runs the tests, builds the installer, installs it on a clean Windows machine and
tries it (`test/smoke.mjs`). The installer and screenshots are on the run's page.

To build on your own PC: install [Rust and the C++ build tools](https://v2.tauri.app/start/prerequisites/), then run
`npx @tauri-apps/cli@2.13.1 dev` in this folder. Notifications only appear for an installed copy.

## Release

1. Once: `node desktop/scripts/make-update-key.mjs`, then commit `tauri.release.conf.json`.
2. Raise `version` in `src-tauri/Cargo.toml` and commit it.
3. Tag that commit `windows-v<version>` and push the tag.

GitHub then publishes the release. The website's Download page and installed copies pick it up within ten minutes
(`/api/desktop/update` passes on the release's `latest.json`). Releases in this repository are for the Windows app
only: both read the *latest* one.

## Not signed yet

Without a code-signing certificate Windows warns about an unknown publisher at install. Updates are still protected by
our own key. When there is a certificate, add it under `bundle.windows` in `tauri.conf.json`.
