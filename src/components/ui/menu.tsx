"use client";

/**
 * Popover and Menu: the kit's anchored, non-modal overlays.
 *
 *  Popover: a panel of arbitrary content (role="dialog", non-modal).
 *  Menu:    a list of actions (role="menu"), with roving focus.
 *
 * Shared behaviour
 *  - The trigger gets aria-haspopup / aria-expanded / aria-controls.
 *  - Escape closes and returns focus to the trigger. It calls preventDefault, so a
 *    Sheet or Dialog underneath stays open (see overlay.ts).
 *  - A press outside, or focus leaving the widget, closes it.
 *  - It opens downwards, or upwards when it would be cut off below and there is more room above.
 * Menu keyboard
 *  - Trigger: Enter / Space / ArrowDown open on the first item, ArrowUp on the last.
 *  - Inside: ArrowUp / ArrowDown move (and wrap), Home / End jump, a letter jumps to
 *    the next item starting with it, Tab closes and moves on.
 *  - Choosing an item closes the menu and returns focus to the trigger, unless the
 *    item has `keepOpen` (multi-select lists).
 */

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type Focus = "first" | "last" | "panel";

export interface TriggerProps {
  ref: React.RefObject<HTMLButtonElement | null>;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>) => void;
  "aria-haspopup": "menu" | "dialog";
  "aria-expanded": boolean;
  "aria-controls": string | undefined;
}

interface AnchoredProps {
  /** Render the trigger button and spread the props onto it. */
  trigger: (props: TriggerProps) => React.ReactNode;
  children: React.ReactNode;
  /** Controlled open state (optional). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Which edge of the trigger the panel lines up with. */
  align?: "start" | "end" | "stretch";
  /** Classes for the panel (width, max-height, padding…). */
  className?: string;
  /** Classes for the positioning wrapper around trigger + panel. */
  wrapperClassName?: string;
}

const PANEL_BASE =
  "sheet absolute z-dropdown bg-popover text-popover-foreground rounded-xl shadow-pop border border-surface-border/60 outline-none animate-in fade-in zoom-in-95 duration-150";
const ALIGN = { start: "left-0", end: "right-0", stretch: "left-0 right-0" };
const ORIGIN = {
  down: { start: "origin-top-left", end: "origin-top-right", stretch: "origin-top" },
  up: { start: "origin-bottom-left", end: "origin-bottom-right", stretch: "origin-bottom" },
};
const placed = (align: keyof typeof ALIGN, up: boolean) => cn(up ? "bottom-full mb-1.5" : "top-full mt-1.5", ALIGN[align], ORIGIN[up ? "up" : "down"][align]);
/** A menu is as wide as its longest item, not as its trigger (often a small icon button). `className` can set a width. */
const MENU_WIDTH = "w-max min-w-44 max-w-[min(20rem,calc(100vw-2rem))]";

/** Room above and below an element inside everything that would cut a panel off. */
function roomAround(el: HTMLElement): { above: number; below: number } {
  let top = 0;
  let bottom = window.innerHeight;
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    if (getComputedStyle(p).overflowY === "visible") continue;
    const r = p.getBoundingClientRect();
    top = Math.max(top, r.top);
    bottom = Math.min(bottom, r.bottom);
  }
  const r = el.getBoundingClientRect();
  return { above: r.top - top, below: bottom - r.bottom };
}

/** Open/close state plus the dismissal rules both widgets share. */
function useAnchored(
  kind: "menu" | "dialog",
  { open: controlledOpen, onOpenChange }: Pick<AnchoredProps, "open" | "onOpenChange">
) {
  const [uncontrolled, setUncontrolled] = useState(false);
  const open = controlledOpen ?? uncontrolled;
  const openRef = useRef(open);
  openRef.current = open;
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;

  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const focusOnOpen = useRef<Focus>("panel");
  const panelId = useId();
  const [up, setUp] = useState(false);

  // Before it's painted: flip the panel up if it doesn't fit below.
  useLayoutEffect(() => {
    if (!open || !wrapperRef.current || !panelRef.current) return setUp(false);
    const need = panelRef.current.offsetHeight + 10;
    const { above, below } = roomAround(wrapperRef.current);
    setUp(need > below && above > below);
  }, [open]);

  const setOpen = useCallback((next: boolean) => {
    if (next === openRef.current) return;
    if (onOpenChangeRef.current) onOpenChangeRef.current(next);
    setUncontrolled(next);
  }, []);

  const close = useCallback(
    (returnFocus = true) => {
      setOpen(false);
      if (returnFocus) triggerRef.current?.focus({ preventScroll: true });
    },
    [setOpen]
  );

  // Press outside closes (focus stays where the person clicked).
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open, setOpen]);

  // Move focus in when opened.
  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel) return;
    if (kind === "menu" && focusOnOpen.current !== "panel") {
      const items = menuItems(panel);
      const target = focusOnOpen.current === "first" ? items[0] : items[items.length - 1];
      (target ?? panel).focus({ preventScroll: true });
    } else if (!panel.contains(document.activeElement)) {
      panel.focus({ preventScroll: true });
    }
    focusOnOpen.current = "panel";
  }, [open, kind]);

  const onTriggerClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    // detail === 0: activated from the keyboard (Enter / Space).
    focusOnOpen.current = kind === "menu" && e.detail === 0 ? "first" : "panel";
    setOpen(!openRef.current);
  };

  const onTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (kind === "menu" && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      focusOnOpen.current = e.key === "ArrowDown" ? "first" : "last";
      if (openRef.current) {
        const items = panelRef.current ? menuItems(panelRef.current) : [];
        (e.key === "ArrowDown" ? items[0] : items[items.length - 1])?.focus();
      } else setOpen(true);
    } else if (e.key === "Escape" && openRef.current) {
      e.preventDefault();
      close();
    }
  };

  const triggerProps: TriggerProps = {
    ref: triggerRef,
    onClick: onTriggerClick,
    onKeyDown: onTriggerKeyDown,
    "aria-haspopup": kind,
    "aria-expanded": open,
    "aria-controls": open ? panelId : undefined,
  };

  // Focus leaving the whole widget (Tab away) closes it.
  const onWrapperBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    const next = e.relatedTarget as Node | null;
    if (openRef.current && next && wrapperRef.current && !wrapperRef.current.contains(next)) setOpen(false);
  };

  return { open, up, close, wrapperRef, panelRef, panelId, triggerProps, onWrapperBlur };
}

function menuItems(panel: HTMLElement): HTMLElement[] {
  return Array.from(
    panel.querySelectorAll<HTMLElement>('[role="menuitem"],[role="menuitemradio"],[role="menuitemcheckbox"]')
  ).filter((el) => el.getAttribute("aria-disabled") !== "true" && !(el as HTMLButtonElement).disabled);
}

// ── Popover ──────────────────────────────────────────────────────────────────

const PopoverContext = createContext<{ close: (returnFocus?: boolean) => void } | null>(null);

/** Close the surrounding Popover or Menu from inside it (e.g. after navigating). */
export function useCloseOverlay() {
  return useContext(PopoverContext)?.close ?? (() => {});
}

export function Popover({
  label,
  ...props
}: AnchoredProps & {
  /** Accessible name of the panel, e.g. "Notifications". */
  label: string;
}) {
  const { trigger, children, align = "end", className, wrapperClassName } = props;
  const { open, up, close, wrapperRef, panelRef, panelId, triggerProps, onWrapperBlur } = useAnchored("dialog", props);

  return (
    <PopoverContext.Provider value={{ close }}>
      <div ref={wrapperRef} className={cn("relative", wrapperClassName)} onBlur={onWrapperBlur}>
        {trigger(triggerProps)}
        {open && (
          <div
            ref={panelRef}
            id={panelId}
            role="dialog"
            aria-label={label}
            tabIndex={-1}
            onKeyDown={(e) => {
              if (e.key === "Escape" && !e.defaultPrevented) {
                e.preventDefault();
                close();
              }
            }}
            className={cn(PANEL_BASE, placed(align, up), className)}
          >
            {children}
          </div>
        )}
      </div>
    </PopoverContext.Provider>
  );
}

// ── Menu ─────────────────────────────────────────────────────────────────────

export function Menu({
  label,
  ...props
}: AnchoredProps & {
  /** Accessible name of the menu, e.g. "Account". */
  label: string;
}) {
  const { trigger, children, align = "end", className, wrapperClassName } = props;
  const { open, up, close, wrapperRef, panelRef, panelId, triggerProps, onWrapperBlur } = useAnchored("menu", props);

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const panel = panelRef.current;
    if (!panel) return;
    const items = menuItems(panel);
    const i = items.indexOf(document.activeElement as HTMLElement);
    const go = (n: number) => {
      e.preventDefault();
      items[(n + items.length) % items.length]?.focus();
    };
    switch (e.key) {
      case "ArrowDown":
        return go(i + 1);
      case "ArrowUp":
        return go(i === -1 ? items.length - 1 : i - 1);
      case "Home":
        return go(0);
      case "End":
        return go(items.length - 1);
      case "Escape":
        e.preventDefault();
        return close();
      case "Tab":
        return close(false);
      default:
        // Type-ahead: jump to the next item whose text starts with the letter.
        if (e.key.length === 1 && /\S/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
          const ch = e.key.toLowerCase();
          for (let k = 1; k <= items.length; k++) {
            const item = items[(i + k + items.length) % items.length];
            if ((item.textContent ?? "").trim().toLowerCase().startsWith(ch)) {
              e.preventDefault();
              item.focus();
              return;
            }
          }
        }
    }
  };

  return (
    <PopoverContext.Provider value={{ close }}>
      <div ref={wrapperRef} className={cn("relative", wrapperClassName)} onBlur={onWrapperBlur}>
        {trigger(triggerProps)}
        {open && (
          <div
            ref={panelRef}
            id={panelId}
            role="menu"
            aria-label={label}
            tabIndex={-1}
            onKeyDown={onKeyDown}
            className={cn(PANEL_BASE, placed(align, up), align !== "stretch" && MENU_WIDTH, "p-1.5", className)}
          >
            {children}
          </div>
        )}
      </div>
    </PopoverContext.Provider>
  );
}

const ITEM_BASE =
  "w-full flex items-center gap-2.5 px-2 min-h-8 py-1 rounded-md text-sm text-left text-foreground/85 [&>svg]:shrink-0 outline-none transition-colors hover:bg-surface-hover hover:text-foreground focus:bg-surface-hover focus:text-foreground disabled:opacity-50 disabled:pointer-events-none";

export function MenuItem({
  children,
  onSelect,
  href,
  newTab,
  icon,
  danger,
  disabled,
  checked,
  type = "item",
  keepOpen,
  className,
  "aria-label": ariaLabel,
}: {
  children: React.ReactNode;
  onSelect?: () => void;
  /** Renders a link; the menu closes and the page navigates. */
  href?: string;
  /** With `href`: open it in a new tab, so people keep their place. */
  newTab?: boolean;
  icon?: React.ReactNode;
  danger?: boolean;
  disabled?: boolean;
  /** For type "radio" / "checkbox". */
  checked?: boolean;
  type?: "item" | "radio" | "checkbox";
  /** Stay open after choosing (multi-select). */
  keepOpen?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  const close = useCloseOverlay();
  const role = type === "radio" ? "menuitemradio" : type === "checkbox" ? "menuitemcheckbox" : "menuitem";
  const cls = cn(
    ITEM_BASE,
    danger && "hover:!text-red-600 dark:hover:!text-red-400 hover:!bg-red-500/10 focus:!text-red-600 dark:focus:!text-red-400 focus:!bg-red-500/10",
    className
  );
  const common = {
    role,
    tabIndex: -1,
    "aria-checked": type === "item" ? undefined : !!checked,
    "aria-label": ariaLabel,
    className: cls,
  } as const;

  if (href && newTab) {
    return (
      <a href={href} target="_blank" rel="noopener" {...common} onClick={() => close(false)}>
        {icon}
        {children}
      </a>
    );
  }
  if (href) {
    return (
      <Link href={href} {...common} onClick={() => close(false)}>
        {icon}
        {children}
      </Link>
    );
  }
  return (
    <button
      type="button"
      {...common}
      disabled={disabled}
      onClick={() => {
        onSelect?.();
        if (!keepOpen) close();
      }}
    >
      {icon}
      {children}
    </button>
  );
}

export function MenuSeparator() {
  return <div role="separator" className="h-px bg-surface-border mx-1 my-1" />;
}

/** Non-interactive heading or content inside a menu. */
export function MenuLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div role="presentation" className={cn("px-2 pt-1.5 pb-1 text-xs font-medium text-muted-foreground", className)}>
      {children}
    </div>
  );
}
