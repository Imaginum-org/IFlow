/**
 * Keyboard shortcuts, as in Jira: single keys when nobody is typing. "g" then a letter goes
 * somewhere. The list here is what the "?" help shows; the handlers live with what they do
 * (the top bar for global keys, the issue panel for issue keys).
 */

/** True while someone is typing somewhere, so single-key shortcuts must not fire. */
export function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.closest !== "function") return false;
  if (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) return true;
  // Menus and lists handle their own letters (type-ahead).
  return !!el.closest('[role="menu"],[role="listbox"],[role="combobox"]');
}

/** A plain key press: no Ctrl, ⌘ or Alt, not held down. Shift is allowed (for "?"). */
export function isPlainKey(e: KeyboardEvent): boolean {
  return !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat;
}

/** "g" then one of these, within GO_WINDOW_MS. */
export const GO_TO: Record<string, { href: string; label: string }> = {
  o: { href: "/overview", label: "Overview" },
  i: { href: "/issues", label: "All issues" },
  m: { href: "/my-tasks", label: "My tasks" },
  c: { href: "/calendar", label: "Calendar" },
  h: { href: "/chat", label: "Chat" },
  p: { href: "/people", label: "People" },
  w: { href: "/docs", label: "Docs" },
  r: { href: "/reports", label: "Reports" },
};
export const GO_WINDOW_MS = 1200;

export type ShortcutGroup = { title: string; items: { keys: string[]; label: string }[] };

/** The help's groups; `goTo` is the part of GO_TO the person can open. */
export const shortcutGroups = (goTo: typeof GO_TO): ShortcutGroup[] => [
  {
    title: "Anywhere",
    items: [
      { keys: ["C"], label: "Create an issue" },
      { keys: ["/"], label: "Search" },
      { keys: ["Ctrl", "K"], label: "Search or jump to anything" },
      { keys: ["?"], label: "Show these shortcuts" },
    ],
  },
  {
    title: "Go to",
    items: Object.entries(goTo).map(([k, v]) => ({ keys: ["G", k.toUpperCase()], label: v.label })),
  },
  {
    title: "Open issue",
    items: [
      { keys: ["I"], label: "Assign to me" },
      { keys: ["M"], label: "Add a comment" },
      { keys: ["Esc"], label: "Close the issue" },
    ],
  },
  {
    title: "Boards",
    items: [
      { keys: ["Drag"], label: "Move a card, or drag between rows to reassign" },
      { keys: ["Space"], label: "Pick up the focused card; arrows move it" },
    ],
  },
];
