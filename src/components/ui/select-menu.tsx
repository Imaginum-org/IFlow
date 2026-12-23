"use client";

/**
 * SelectMenu: a one-of-many field whose options can carry an icon. A native <select> can
 * only list plain text, so use this wherever the value has a mark of its own (status, type,
 * priority, severity, a person); `Select` stays right for plain words.
 *
 * It behaves like the native control
 *  - Focus stays on the field; the list is announced through aria-activedescendant.
 *  - Closed: Enter / Space / arrows open it, typing opens it on the match.
 *  - Open: arrows, Home / End and typing move, Enter / Space choose, Tab and Escape leave the
 *    value alone. Escape calls preventDefault, so a Sheet or Dialog underneath stays open.
 *  - The list sits in the browser's top layer (popover), so a scrolling panel or a dialog
 *    can't cut it off. It opens upwards when there's more room above.
 */

import { Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { controlCls } from "./styles";

export interface SelectMenuOption<V extends string = string> {
  value: V;
  label: string;
  icon?: React.ReactNode;
  /** Quieter text after the label, e.g. a board's key. */
  note?: string;
  disabled?: boolean;
  /** Heading this option sits under. Options of one group must follow each other. */
  group?: string;
}

const VARIANT = {
  /** In a form: looks like Input and Select. */
  field: cn(controlCls, "flex items-center gap-2 text-left"),
  /** In a details list: plain text until you point at it. */
  quiet:
    "w-full h-8 px-2 flex items-center gap-2 rounded-md text-sm text-left text-foreground bg-transparent border border-transparent outline-none transition-colors enabled:hover:bg-surface-hover enabled:hover:border-surface-border aria-expanded:bg-surface-hover aria-expanded:border-surface-border focus-visible:border-primary/60",
};

const GAP = 4;
const EDGE = 8;
const MAX_HEIGHT = 320;
const TYPE_AHEAD_MS = 600;

export function SelectMenu<V extends string>({
  value,
  onChange,
  options,
  placeholder = "Choose…",
  variant = "field",
  className,
  id,
  disabled,
  "aria-label": ariaLabel,
  "aria-describedby": ariaDescribedby,
  "aria-invalid": ariaInvalid,
}: {
  value: V;
  onChange: (value: V) => void;
  options: readonly SelectMenuOption<V>[];
  /** Shown when `value` isn't one of the options. */
  placeholder?: string;
  variant?: keyof typeof VARIANT;
  className?: string;
  id?: string;
  disabled?: boolean;
  "aria-label"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const listId = useId();
  const optionId = (i: number) => `${listId}-${i}`;

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = options[selectedIndex];
  const enabled = options.flatMap((o, i) => (o.disabled ? [] : [i]));

  const show = (at = enabled.includes(selectedIndex) ? selectedIndex : (enabled[0] ?? -1)) => {
    setActive(at);
    setOpen(true);
  };
  const choose = (i: number) => {
    const o = options[i];
    if (!o || o.disabled) return;
    setOpen(false);
    if (o.value !== value) onChange(o.value);
  };

  // Before it's painted: lift the list into the top layer and place it against the field.
  useLayoutEffect(() => {
    const list = listRef.current;
    const field = triggerRef.current?.getBoundingClientRect();
    if (!open || !list || !field) return;
    if (typeof list.showPopover === "function" && !list.matches(":popover-open")) list.showPopover();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    list.style.minWidth = `${field.width}px`;
    list.style.maxWidth = `${Math.max(field.width, Math.min(448, vw - 2 * EDGE))}px`;
    const below = vh - field.bottom - GAP - EDGE;
    const above = field.top - GAP - EDGE;
    const up = Math.min(list.offsetHeight, MAX_HEIGHT) > below && above > below;
    list.style.maxHeight = `${Math.min(MAX_HEIGHT, up ? above : below)}px`;
    list.style.top = up ? "auto" : `${field.bottom + GAP}px`;
    list.style.bottom = up ? `${vh - field.top + GAP}px` : "auto";
    list.style.left = `${Math.max(EDGE, Math.min(field.left, vw - list.offsetWidth - EDGE))}px`;
    list.style.transformOrigin = up ? "bottom" : "top";
  }, [open]);

  // Keep the highlighted option in view (by hand: scrollIntoView would move the page too).
  useLayoutEffect(() => {
    const list = listRef.current;
    const el = open && active >= 0 ? list?.querySelector<HTMLElement>(`[data-index="${active}"]`) : null;
    if (!list || !el) return;
    if (el.offsetTop < list.scrollTop + 6) list.scrollTop = el.offsetTop - 6;
    else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight - 6) list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight + 6;
  }, [open, active]);

  // A press elsewhere closes it, and so does anything that moves the field away from its list.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!triggerRef.current?.contains(t) && !listRef.current?.contains(t)) setOpen(false);
    };
    const onScroll = (e: Event) => {
      if (triggerRef.current && (e.target as Node).contains(triggerRef.current)) setOpen(false);
    };
    const onResize = () => setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  /** The next option starting with what was typed; one letter repeated steps through its matches. */
  const typeAhead = (ch: string) => {
    const now = Date.now();
    const text = (now - typed.current.at < TYPE_AHEAD_MS ? typed.current.text : "") + ch.toLowerCase();
    typed.current = { text, at: now };
    const same = [...text].every((c) => c === text[0]);
    const find = same ? text[0]! : text;
    const from = Math.max(0, enabled.indexOf(open ? active : selectedIndex)) + (same ? 1 : 0);
    const hit = enabled.map((_, k) => enabled[(from + k) % enabled.length]!).find((i) => options[i]!.label.toLowerCase().startsWith(find));
    if (hit !== undefined) show(hit);
    else if (!open) show();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.ctrlKey || e.metaKey) return;
    const at = enabled.indexOf(active);
    const typing = Date.now() - typed.current.at < TYPE_AHEAD_MS && typed.current.text !== "";
    const move = (n: number) => show(enabled[Math.max(0, Math.min(n, enabled.length - 1))]);
    if (e.key === "Tab") return setOpen(false);
    if (e.key === "Escape") {
      if (!open) return;
      setOpen(false);
    } else if (e.key === "ArrowDown") open ? move(at + 1) : show();
    else if (e.key === "ArrowUp") open ? move(at - 1) : show();
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(enabled.length - 1);
    else if (e.key === "Enter" || (e.key === " " && !typing)) open ? choose(active) : show();
    else if (e.key.length === 1 && !e.altKey) typeAhead(e.key);
    else return;
    e.preventDefault();
  };

  const row = (o: SelectMenuOption<V>, i: number) => (
    <div
      key={o.value}
      id={optionId(i)}
      role="option"
      data-index={i}
      aria-selected={i === selectedIndex}
      aria-disabled={o.disabled || undefined}
      onClick={() => choose(i)}
      onMouseMove={() => !o.disabled && active !== i && setActive(i)}
      className={cn(
        "flex items-center gap-2 px-2 min-h-8 py-1 rounded-md text-sm text-foreground/85 cursor-pointer select-none",
        i === active && "bg-surface-hover text-foreground",
        o.disabled && "opacity-50 cursor-default"
      )}
    >
      {o.icon}
      <span className="truncate">{o.label}</span>
      {o.note && <span className="shrink-0 text-xs text-muted-foreground">{o.note}</span>}
      <Check size={14} className={cn("ml-auto shrink-0 text-primary", i !== selectedIndex && "invisible")} aria-hidden="true" />
    </div>
  );

  // Neighbouring options with the same `group`, in order.
  const groups: { name?: string; items: number[] }[] = [];
  options.forEach((o, i) => {
    const last = groups[groups.length - 1];
    if (last && last.name === o.group) last.items.push(i);
    else groups.push({ name: o.group, items: [i] });
  });

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        id={id}
        role="combobox"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedby}
        aria-invalid={ariaInvalid}
        onClick={() => {
          triggerRef.current?.focus({ preventScroll: true }); // Safari doesn't focus a clicked button
          if (open) setOpen(false);
          else show();
        }}
        onKeyDown={onKeyDown}
        onKeyUp={(e) => e.key === " " && e.preventDefault()} // Firefox clicks on Space's key-up
        onBlur={() => setOpen(false)}
        className={cn(VARIANT[variant], className)}
      >
        {selected?.icon}
        <span className={cn("truncate", !selected && "text-muted-foreground")}>{selected?.label ?? placeholder}</span>
        {selected?.note && <span className="shrink-0 text-xs text-muted-foreground">{selected.note}</span>}
        <ChevronDown size={14} className="ml-auto shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>
      {open && (
        <div
          ref={listRef}
          id={listId}
          popover="manual"
          role="listbox"
          aria-label={ariaLabel}
          onMouseDown={(e) => e.preventDefault()} // keep focus on the field
          className="sheet fixed inset-auto !m-0 z-dropdown w-max p-1.5 overflow-y-auto overscroll-contain rounded-xl border border-surface-border/60 bg-popover text-popover-foreground shadow-pop outline-none animate-in fade-in zoom-in-95 duration-100"
        >
          {groups.map((g, k) =>
            g.name ? (
              <div key={k} role="group" aria-label={g.name}>
                <div role="presentation" className="px-2 pt-1.5 pb-1 text-xs font-medium text-muted-foreground">
                  {g.name}
                </div>
                {g.items.map((i) => row(options[i]!, i))}
              </div>
            ) : (
              g.items.map((i) => row(options[i]!, i))
            )
          )}
        </div>
      )}
    </>
  );
}
