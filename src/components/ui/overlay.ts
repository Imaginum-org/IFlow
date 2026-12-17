"use client";

/**
 * Shared behaviour for modal overlays (Dialog, Sheet):
 *  - Escape closes only the top-most overlay (a confirm over a sheet closes just the confirm).
 *    Inner widgets that handle Escape themselves call `e.preventDefault()` to opt out.
 *  - Tab / Shift+Tab stay inside the overlay (focus trap).
 *  - Initial focus goes to the overlay (unless a child already took it, e.g. autoFocus),
 *    and returns on close to the element that opened it (captured during the first
 *    render, before any autoFocus child steals it), or else to the overlay underneath.
 *  - Page scroll is locked with a counter, so nested overlays restore it correctly.
 */
import { useEffect, useRef, type RefObject } from "react";

const stack: { id: symbol; node: () => HTMLElement | null }[] = [];
let lockCount = 0;
let savedOverflow = "";

function lockScroll() {
  if (lockCount++ === 0) {
    savedOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
}

function unlockScroll() {
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount === 0) document.body.style.overflow = savedOverflow;
}

const FOCUSABLE = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(",");

function tabbables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => !el.closest("[inert]") && el.getClientRects().length > 0
  );
}

/** True while at least one modal overlay is open (for global shortcuts that should pause). */
export function hasOpenOverlay() {
  return stack.length > 0;
}

/** How many modal overlays are open: 1 means a single sheet or dialog, with nothing over it. */
export function overlayDepth() {
  return stack.length;
}

export function useModalOverlay(ref: RefObject<HTMLElement | null>, onClose: () => void) {
  // The opener, read during the first render: React applies autoFocus at commit, before
  // effects run, so reading activeElement in the effect would get the dialog's own button.
  const openerRef = useRef<HTMLElement | null | undefined>(undefined);
  if (openerRef.current === undefined && typeof document !== "undefined") {
    openerRef.current = document.activeElement as HTMLElement | null;
  }
  // Callers often pass an inline onClose; keep the latest in a ref so the effect runs once per open
  // (re-running it stole focus from the field being typed in).
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    const id = Symbol("overlay");
    stack.push({ id, node: () => ref.current });
    const previous = openerRef.current ?? null;
    lockScroll();

    const node = ref.current;
    if (node && !node.contains(document.activeElement)) node.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1]?.id !== id) return;
      const root = ref.current;
      if (e.key === "Escape") {
        if (e.defaultPrevented) return; // an inner menu / picker handled it
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab" || !root) return;
      const items = tabbables(root);
      const active = document.activeElement as HTMLElement | null;
      if (items.length === 0) {
        e.preventDefault();
        root.focus({ preventScroll: true });
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const outside = !active || !root.contains(active) || active === root;
      if (e.shiftKey && (active === first || outside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || outside)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);

    return () => {
      document.removeEventListener("keydown", onKey);
      const closing = ref.current;
      const i = stack.findIndex((e) => e.id === id);
      if (i !== -1) stack.splice(i, 1);
      unlockScroll();
      const usable = (el: HTMLElement | null | undefined): el is HTMLElement =>
        !!el && el.isConnected && el !== document.body && !(closing && closing.contains(el));
      if (usable(previous)) previous.focus({ preventScroll: true });
      else {
        // The opener is gone (e.g. it lived in the closing overlay): fall back to the overlay below.
        const below = stack[stack.length - 1]?.node();
        if (below && below.isConnected) below.focus({ preventScroll: true });
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
