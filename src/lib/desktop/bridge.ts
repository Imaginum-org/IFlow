/**
 * IFlow for Windows opens this same website in its own window (desktop/). These helpers let the
 * app layout ask it for Windows notifications and the unread number. In a normal browser every
 * one of them does nothing. The names used here are fixed: installed copies rely on them.
 */
type DesktopWindow = Window & {
  __IFLOW_DESKTOP__?: { version: string };
  __TAURI_INTERNALS__?: { invoke: (cmd: string, args?: unknown) => Promise<unknown> };
};

const win = () => (typeof window === "undefined" ? undefined : (window as DesktopWindow));

/** True inside IFlow for Windows. Only call it in effects and handlers: the server doesn't know. */
export const isDesktopApp = () => !!win()?.__IFLOW_DESKTOP__;

function call(cmd: "notify" | "set_unread", args: Record<string, unknown>) {
  // An app too old or too new to know the command just says no.
  win()?.__TAURI_INTERNALS__?.invoke(cmd, args).catch(() => {});
}

/** What to do when a notification for this path is clicked, instead of just going there. */
const onClick = new Map<string, () => void>();

/** Shows a Windows notification, unless the person is looking at IFlow right now. */
export function notifyDesktop({ title, body, path, onOpen }: { title: string; body?: string | null; path: string; onOpen?: () => void }) {
  if (!isDesktopApp() || document.hasFocus()) return;
  if (onOpen) onClick.set(path, onOpen);
  else onClick.delete(path);
  call("notify", { title, body: body ?? null, path });
}

/** Listens for clicked notifications. `go` opens a path inside the app. */
export function listenForDesktopClicks(go: (path: string) => void): () => void {
  if (!isDesktopApp()) return () => {};
  const open = (e: Event) => {
    const path = (e as CustomEvent<unknown>).detail;
    if (typeof path !== "string" || !path.startsWith("/")) return;
    e.preventDefault(); // tells the app we've got it, so it doesn't reload the page
    const action = onClick.get(path);
    onClick.delete(path);
    if (action) action();
    else go(path);
  };
  window.addEventListener("iflow:open", open);
  return () => window.removeEventListener("iflow:open", open);
}

const unread = { notifications: 0, chat: 0 };
let shown = -1;

/** The number on the taskbar button: unread notifications plus unread conversations. */
export function setDesktopUnread(source: keyof typeof unread, count: number) {
  if (!isDesktopApp()) return;
  unread[source] = count;
  const total = unread.notifications + unread.chat;
  if (total === shown) return;
  shown = total;
  call("set_unread", { count: total });
}

const SEEN_KEY = "iflow-desktop-notified";

/**
 * Keeps only the ids Windows hasn't been told about yet, and remembers them across restarts, so
 * starting the PC doesn't repeat yesterday's notifications.
 */
export function notYetNotified(ids: string[]): Set<string> {
  let seen: string[] = [];
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) || "[]");
    if (Array.isArray(saved)) seen = saved.filter((x): x is string => typeof x === "string");
  } catch {
    // Unreadable: start again.
  }
  const fresh = ids.filter((id) => !seen.includes(id));
  if (fresh.length) {
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify([...seen, ...fresh].slice(-200)));
    } catch {
      // Storage is full or blocked: worst case a notification shows twice.
    }
  }
  return new Set(fresh);
}
