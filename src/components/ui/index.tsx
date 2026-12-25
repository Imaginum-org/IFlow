"use client";

/**
 * IFlow UI kit — the single visual vocabulary for the whole product.
 *
 * Rules (derived from Linear / Vercel Geist patterns):
 *  - Theme tokens only: no hard-coded surface/brand colors, so every theme stays in sync.
 *  - Two-level radius scale: controls = rounded-lg (10px), surfaces = rounded-xl and up.
 *  - Control heights: sm 28px · md 32px · lg 40px.
 *  - Quiet chrome: hairline borders, near-flat surfaces, neutral hover states.
 *  - Petrol is for actions, focus and selection. The marigold marker means "look here"; the
 *    hand-drawn layer (components/sketch) appears on empty screens and headings, never in dense lists.
 *  - Every data surface has loading, empty and error states.
 */

import { Children, cloneElement, isValidElement, useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { buttonStyles, controlCls, TONE_SOFT, type ButtonSize, type ButtonVariant, type Tone } from "./styles";
import { useModalOverlay } from "./overlay";
import { Sketch, type ArtName } from "@/components/sketch";

// Pure helpers live in ./styles (server-safe); re-exported so callers can import everything from one place.
export { buttonStyles, controlCls, TONE_SOFT };
export { useModalOverlay, hasOpenOverlay, overlayDepth } from "./overlay";
export { Popover, Menu, MenuItem, MenuSeparator, MenuLabel, useCloseOverlay, type TriggerProps } from "./menu";
export { SelectMenu, type SelectMenuOption } from "./select-menu";
export type { ButtonSize, ButtonVariant, Tone };

// ── Buttons ─────────────────────────────────────────────────────────────────

export function Button({
  variant = "secondary",
  size = "md",
  loading,
  className,
  children,
  disabled,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize; loading?: boolean }) {
  return (
    <button className={buttonStyles(variant, size, className)} disabled={disabled || loading} {...props}>
      {loading && <Loader2 size={14} className="animate-spin" />}
      {children}
    </button>
  );
}

export function IconButton({
  label,
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex items-center justify-center h-8 w-8 rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors focus-visible:outline-none focus-visible:shadow-focus disabled:opacity-50",
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

// ── Surfaces ────────────────────────────────────────────────────────────────

export function Card({
  className,
  interactive,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return (
    <div
      className={cn(
        "surface-card",
        interactive && "transition-shadow duration-150 hover:shadow-raised-hover cursor-pointer",
        className
      )}
      {...props}
    />
  );
}

export function CardHeader({
  title,
  description,
  icon,
  action,
  className,
}: {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center justify-between gap-3 px-4 min-h-12 py-2.5 border-b border-surface-border", className)}>
      <div className="flex items-center gap-2 min-w-0">
        {icon && <span className="text-muted-foreground shrink-0 flex items-center [&>svg]:w-[15px] [&>svg]:h-[15px]">{icon}</span>}
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground truncate">{title}</h3>
          {description && <p className="text-xs text-muted-foreground truncate">{description}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

export function SectionLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={cn("text-xs font-medium text-muted-foreground", className)}>{children}</p>
  );
}

// ── Page scaffolding ────────────────────────────────────────────────────────

/** Standard page padding + max width. Pass `wide` for dashboards. */
export function PageContainer({
  className,
  wide,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { wide?: boolean }) {
  return (
    <div
      className={cn(
        "mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 space-y-6 animate-fade-in",
        wide ? "max-w-[1500px]" : "max-w-[1280px]",
        className
      )}
      {...props}
    />
  );
}

/** In-page toolbar: optional heading on the left, actions on the right. */
export function Toolbar({
  title,
  description,
  children,
  className,
}: {
  title?: string;
  description?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-3", className)}>
      {(title || description) && (
        <div className="min-w-0">
          {title && <h2 className="text-md font-semibold text-foreground">{title}</h2>}
          {description && <p className="text-sm text-muted-foreground mt-0.5">{description}</p>}
        </div>
      )}
      {children && <div className="flex flex-wrap items-center gap-2 ml-auto">{children}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  icon,
  hint,
  tone = "primary",
  className,
}: {
  label: string;
  value: React.ReactNode;
  icon?: React.ReactNode;
  hint?: React.ReactNode;
  tone?: "primary" | "success" | "warning" | "danger" | "info" | "purple" | "neutral";
  className?: string;
}) {
  return (
    <Card className={cn("p-4", className)}>
      <div className="flex items-center gap-1.5 text-muted-foreground">
        {icon && <span className={cn("flex items-center [&>svg]:w-[14px] [&>svg]:h-[14px]", TONE_TEXT[tone])}>{icon}</span>}
        <SectionLabel>{label}</SectionLabel>
      </div>
      <p className="text-display text-[28px] !leading-none text-foreground mt-3 tabular-nums">{value}</p>
      {hint && <p className="text-xs text-muted-foreground mt-2">{hint}</p>}
    </Card>
  );
}

const TONE_TEXT: Record<Tone, string> = {
  primary: "text-primary",
  success: "text-success",
  warning: "text-warning",
  danger: "text-red-500",
  info: "text-primary",
  purple: "text-purple-600 dark:text-purple-400",
  neutral: "text-muted-foreground",
};

/**
 * Groups StatCards into one hairline-divided strip (one surface, several readings)
 * instead of a row of separate floating cards.
 */
export function StatGroup({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        // Readings side by side, one soft colour each (the same four, in the same order, everywhere).
        "tiles grid gap-3 sm:gap-4 [&>*]:rounded-2xl [&>*]:border-0 [&>*]:shadow-none",
        className
      )}
    >
      {children}
    </div>
  );
}

// ── Badges ──────────────────────────────────────────────────────────────────

export function Badge({
  tone = "neutral",
  dot,
  className,
  children,
}: {
  tone?: Tone;
  dot?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 h-5 px-1.5 rounded-md text-xs font-medium whitespace-nowrap",
        TONE_SOFT[tone],
        className
      )}
    >
      {dot && <span className="w-1.5 h-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex items-center h-[18px] px-1.5 rounded border border-surface-border bg-surface-base text-2xs font-sans font-medium text-muted-foreground">
      {children}
    </kbd>
  );
}

// ── Form controls ───────────────────────────────────────────────────────────

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return <input className={cn(controlCls, className)} {...props} />;
}

export function Select({ className, ...props }: React.ComponentProps<"select">) {
  // 34px: a native select is 2px shorter than an input with the same padding.
  return <select className={cn(controlCls, "min-h-[34px] pr-8 cursor-pointer", className)} {...props} />;
}

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return <textarea className={cn(controlCls, "min-h-[84px] py-2.5 leading-relaxed resize-y", className)} {...props} />;
}

/**
 * Label + control + hint/error. When the child is a single control (Input, Select,
 * Textarea, PasswordInput…), Field wires it up: label[for]↔id, aria-describedby → the
 * hint/error, aria-invalid when there is an error. Put anything else (a "Forgot password?"
 * link) in `after`, not in children: with several children nothing can be wired up.
 * For a custom control that isn't the only child, pass its id as `htmlFor`.
 */
export function Field({
  label,
  hint,
  error,
  children,
  className,
  after,
  htmlFor,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
  className?: string;
  /** Extra content under the control and its message (links, helper actions). */
  after?: React.ReactNode;
  /** The control's id, when children aren't a single control Field can wire up itself. */
  htmlFor?: string;
}) {
  const autoId = useId();
  const msgId = `${autoId}-msg`;
  const only = Children.count(children) === 1 && isValidElement(children) ? (children as React.ReactElement<Record<string, unknown>>) : null;
  const controlId = only ? ((only.props.id as string | undefined) ?? `${autoId}-control`) : htmlFor;
  const message = error || hint;

  const control = only
    ? cloneElement(only, {
        id: controlId,
        "aria-describedby": [only.props["aria-describedby"], message ? msgId : null].filter(Boolean).join(" ") || undefined,
        "aria-invalid": error ? true : only.props["aria-invalid"],
      })
    : children;

  return (
    <div className={className}>
      <label htmlFor={controlId} className="block text-sm font-medium text-foreground mb-1.5">
        {label}
      </label>
      {control}
      {error ? (
        <p id={msgId} className="text-xs text-danger mt-1.5">
          {error}
        </p>
      ) : hint ? (
        <p id={msgId} className="text-xs text-muted-foreground mt-1.5">
          {hint}
        </p>
      ) : null}
      {after}
    </div>
  );
}

/**
 * Single-choice toggle (a radio group, not tabs: it switches a view or value in place).
 * Arrow keys move and select; only the selected option is in the Tab order.
 */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  "aria-label": ariaLabel,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: React.ReactNode }[];
  className?: string;
  "aria-label"?: string;
}) {
  const groupRef = useRef<HTMLDivElement>(null);
  const selectedIndex = Math.max(0, options.findIndex((o) => o.value === value));

  const onKeyDown = (e: React.KeyboardEvent) => {
    const delta = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    let next: number | null = delta ? (selectedIndex + delta + options.length) % options.length : null;
    if (e.key === "Home") next = 0;
    if (e.key === "End") next = options.length - 1;
    if (next === null) return;
    e.preventDefault();
    onChange(options[next].value);
    groupRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
  };

  return (
    <div
      ref={groupRef}
      role="radiogroup"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={cn("inline-flex max-sm:max-w-full max-sm:overflow-x-auto no-scrollbar p-0.5 rounded-lg bg-foreground/[0.05] border border-surface-border", className)}
    >
      {options.map((o, i) => {
        const selected = i === selectedIndex;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(o.value)}
            className={cn(
              "h-7 flex-none px-2.5 rounded-md text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:shadow-focus",
              selected ? "bg-surface-elevated text-foreground shadow-sm ring-1 ring-surface-border" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** On or off, applied where it stands (the page decides when it is saved). */
export function Switch({ checked, onChange, label, disabled, className }: { checked: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean; className?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full align-middle transition-colors focus-visible:outline-none focus-visible:shadow-focus disabled:opacity-40 disabled:cursor-not-allowed",
        "after:absolute after:-inset-2.5 after:content-['']",
        checked ? "bg-primary" : "bg-foreground/25",
        className,
      )}
    >
      <span aria-hidden className={cn("h-4 w-4 rounded-full bg-white shadow-sm transition-transform", checked ? "translate-x-[18px]" : "translate-x-0.5")} />
    </button>
  );
}

export function Progress({ value, tone = "primary", className }: { value: number; tone?: Tone; className?: string }) {
  const color: Record<Tone, string> = {
    primary: "bg-primary",
    success: "bg-emerald-500",
    warning: "bg-amber-500",
    danger: "bg-red-500",
    info: "bg-primary",
    purple: "bg-purple-500",
    neutral: "bg-muted-foreground",
  };
  return (
    <div className={cn("h-1.5 rounded-full bg-foreground/[0.07] overflow-hidden", className)}>
      <div className={cn("h-full rounded-full transition-all duration-500", color[tone])} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}

// ── States ──────────────────────────────────────────────────────────────────

/** An empty screen: a drawing of what belongs here, one line on why it's empty, one next step. */
export function EmptyState({
  sketch,
  title,
  description,
  action,
  className,
}: {
  sketch?: ArtName;
  title: string;
  description?: string;
  /** One clear next step. */
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "desk flex flex-col items-center justify-center text-center rounded-2xl px-6 pt-8 pb-10",
        className
      )}
    >
      {sketch && <Sketch name={sketch} draw className="w-44 max-w-full mb-3 text-foreground" />}
      <h3 className="text-display text-[18px] !leading-snug text-foreground">{title}</h3>
      {description && <p className="text-sm text-muted-foreground mt-1.5 max-w-sm leading-relaxed">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = "Something went wrong",
  description,
  action,
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center rounded-xl border border-red-500/20 bg-red-500/[0.04] px-6 py-12">
      <AlertTriangle size={22} className="text-red-500 mb-3" />
      <h3 className="text-base font-semibold text-foreground">{title}</h3>
      {description && <p className="text-sm text-muted-foreground mt-1.5 max-w-sm">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Spinner({ size = 16, className }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={cn("animate-spin text-muted-foreground", className)} />;
}

// ── Dialog ──────────────────────────────────────────────────────────────────

interface DialogProps {
  title: string;
  description?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
}

/**
 * Modal dialog, portalled to <body>: a dialog opened from inside a transformed or
 * clipped container (the mobile nav drawer, an animated card, a backdrop-blurred bar)
 * would otherwise be positioned and clipped by that container.
 */
export function Dialog(props: DialogProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? createPortal(<DialogPanel {...props} />, document.body) : null;
}

function DialogPanel({ title, description, onClose, children, footer, size = "md" }: DialogProps) {
  const titleId = useId();
  const descId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  // Escape (top-most overlay only), focus trap, scroll lock and focus return.
  useModalOverlay(ref, onClose);

  const width = { sm: "sm:max-w-sm", md: "sm:max-w-lg", lg: "sm:max-w-2xl", xl: "sm:max-w-4xl" }[size];
  return (
    <div
      className="fixed inset-0 z-modal bg-[hsl(196_60%_8%/0.55)] flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in"
      onMouseDown={(e) => e.target === e.currentTarget && onCloseRef.current()}
    >
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        className={cn(
          "bg-surface-elevated w-full max-h-[92vh] flex flex-col rounded-t-2xl sm:rounded-2xl shadow-2xl border border-surface-border overflow-hidden outline-none animate-in zoom-in-95 slide-in-from-bottom-4 sm:slide-in-from-bottom-0 duration-200",
          width
        )}
      >
        <div className="px-5 py-4 border-b border-surface-border flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 id={titleId} className="text-display text-[18px] !leading-snug text-foreground">
              {title}
            </h2>
            {description && (
              <p id={descId} className="text-sm text-muted-foreground mt-0.5">
                {description}
              </p>
            )}
          </div>
          <IconButton label="Close" onClick={onClose} className="-mr-1.5 -mt-1">
            <X size={16} />
          </IconButton>
        </div>
        <div className="p-5 overflow-y-auto custom-scrollbar">{children}</div>
        {footer && <div className="px-5 py-3 border-t border-surface-border flex justify-end gap-2 shrink-0">{footer}</div>}
      </div>
    </div>
  );
}

// ── Sheet (right-hand side panel; full screen on phones) ───────────────────

/**
 * Modal side panel. Same behaviour as Dialog: Escape closes only the top-most
 * overlay, focus is trapped and returned, page scroll is locked, backdrop closes.
 */
export function Sheet({
  label,
  onClose,
  children,
  width = "min(880px,100vw)",
  className,
}: {
  /** Accessible name of the panel, e.g. "Issue: Fix login". */
  label: string;
  onClose: () => void;
  children: React.ReactNode;
  /** CSS width from the sm breakpoint up (phones are always full width). */
  width?: string;
  className?: string;
}) {
  const ref = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useModalOverlay(ref, onClose);

  return (
    <div
      className="fixed inset-0 z-overlay flex justify-end bg-[hsl(196_60%_8%/0.45)] animate-in fade-in duration-150"
      onMouseDown={(e) => e.target === e.currentTarget && onCloseRef.current()}
    >
      <aside
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        style={{ ["--sheet-w" as string]: width }}
        className={cn(
          "w-full sm:w-[var(--sheet-w)] h-[100dvh] flex flex-col overflow-hidden outline-none shadow-2xl sm:border-l border-surface-border animate-in slide-in-from-right-4 duration-200",
          className
        )}
      >
        {children}
      </aside>
    </div>
  );
}

// ── Confirm (replaces window.confirm) ───────────────────────────────────────

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  /** Red confirm button for destructive actions. */
  danger?: boolean;
}

/**
 * Promise-based confirmation dialog:
 *   const { confirm, dialog } = useConfirm();
 *   if (!(await confirm({ title: "Delete?", danger: true }))) return;
 *   …render {dialog} once in the component tree.
 */
export function useConfirm() {
  const [state, setState] = useState<{ opts: ConfirmOptions; resolve: (v: boolean) => void } | null>(null);

  const confirm = useCallback(
    (opts: ConfirmOptions) => new Promise<boolean>((resolve) => setState({ opts, resolve })),
    []
  );

  const close = (value: boolean) => {
    state?.resolve(value);
    setState(null);
  };

  const dialog = state ? (
    <Dialog
      size="sm"
      title={state.opts.title}
      description={state.opts.description}
      onClose={() => close(false)}
      footer={
        <>
          <Button onClick={() => close(false)}>Cancel</Button>
          <Button
            variant="primary"
            className={state.opts.danger ? "!bg-red-600 hover:!bg-red-700 !text-white" : undefined}
            onClick={() => close(true)}
            autoFocus
          >
            {state.opts.confirmLabel ?? "Confirm"}
          </Button>
        </>
      }
    >
      {null}
    </Dialog>
  ) : null;

  return { confirm, dialog };
}
