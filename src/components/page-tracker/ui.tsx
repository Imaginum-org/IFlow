"use client";

import { Dialog, SelectMenu, buttonStyles, controlCls, type SelectMenuOption } from "@/components/ui";
import { PriorityIcon } from "@/components/shared/StatusGlyphs";
import { dotOptions, personOptions } from "@/components/shared/option-lists";
import {
  PRIORITY_COLOR,
  SEVERITY_COLOR,
  STATUS_COLOR,
  STATUS_LABEL,
  WORKSTREAM_COLOR,
  WORKSTREAM_LABEL,
  type BugSeverity,
  type Priority,
  type Workstream,
  type WorkItemStatus,
} from "@/lib/page-tracker/constants";
import { avatarTextColor } from "@/components/shared/avatar-text";

export interface Person {
  id: string;
  displayName: string;
  avatarColor: string;
}
export interface Member extends Person {
  role: string;
}
export interface Viewer {
  id: string;
  role: "ADMIN" | "MANAGER" | "MEMBER";
}

export const isLeadRole = (v: Viewer) => v.role === "ADMIN" || v.role === "MANAGER";

export const inputCls = controlCls;
export const labelCls = "block text-sm font-medium text-foreground mb-1.5";
export const btnPrimary = buttonStyles("primary", "md");
export const btnGhost = buttonStyles("secondary", "md");
export const btnDanger = buttonStyles("danger", "md");
export const cardCls = "surface-card";

export function Modal({
  title,
  onClose,
  children,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <Dialog title={title} onClose={onClose} size={wide ? "lg" : "md"}>
      {children}
    </Dialog>
  );
}

export function Pill({ color, children, title }: { color: string; children: React.ReactNode; title?: string }) {
  return (
    <span
      title={title}
      className="inline-flex items-center gap-1.5 h-5 px-1.5 rounded-md border border-surface-border bg-surface-elevated text-xs text-foreground/85 whitespace-nowrap"
    >
      <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: color }} />
      {children}
    </span>
  );
}

/**
 * Work-item status glyph — same visual language as the board's status rings:
 * the ring fills as work moves toward Done; Blocked / Changes / Cancelled get distinct marks.
 */
export function WorkItemStatusIcon({ status, size = 14 }: { status: WorkItemStatus; size?: number }) {
  const color = STATUS_COLOR[status];
  const common = { width: size, height: size, viewBox: "0 0 14 14", className: "shrink-0", "aria-hidden": true } as const;
  const r = 3.5;
  const c = 2 * Math.PI * r;
  switch (status) {
    case "DONE":
      return (
        <svg {...common}>
          <circle cx="7" cy="7" r="6.25" fill={color} />
          <path d="M4.3 7.2 6.2 9l3.5-3.8" fill="none" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "BLOCKED":
      return (
        <svg {...common}>
          <circle cx="7" cy="7" r="6" fill="none" stroke={color} strokeWidth="1.5" />
          <path d="M3.2 10.8 10.8 3.2" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case "CHANGES_REQUESTED":
      return (
        <svg {...common}>
          <circle cx="7" cy="7" r="6" fill="none" stroke={color} strokeWidth="1.5" />
          <path d="M7 3.9v3.6" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="7" cy="9.9" r="0.95" fill={color} />
        </svg>
      );
    case "CANCELLED":
      return (
        <svg {...common}>
          <circle cx="7" cy="7" r="6" fill="none" stroke={color} strokeWidth="1.5" strokeDasharray="1.6 1.9" />
          <path d="m5 5 4 4M9 5 5 9" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );
    default: {
      const fill = status === "IN_PROGRESS" ? 0.5 : status === "READY_FOR_REVIEW" ? 0.75 : 0;
      return (
        <svg {...common}>
          <circle cx="7" cy="7" r="6" fill="none" stroke={color} strokeWidth="1.5" />
          {fill > 0 && <circle cx="7" cy="7" r={r} fill="none" stroke={color} strokeWidth={r * 2} strokeDasharray={`${c * fill} ${c}`} transform="rotate(-90 7 7)" />}
        </svg>
      );
    }
  }
}

/** Status as glyph + label — calm, no coloured pill. */
export function StatusBadge({ status }: { status: WorkItemStatus }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-foreground/85 whitespace-nowrap">
      <WorkItemStatusIcon status={status} size={13} />
      {STATUS_LABEL[status]}
    </span>
  );
}
export function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-foreground/85 whitespace-nowrap" title={`Priority: ${priority.toLowerCase()}`}>
      <PriorityIcon priority={priority} size={13} />
      {priority[0] + priority.slice(1).toLowerCase()}
    </span>
  );
}
export function WorkstreamBadge({ ws }: { ws: Workstream }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-foreground/85 whitespace-nowrap">
      <span className="w-2 h-2 rounded-sm shrink-0" style={{ background: WORKSTREAM_COLOR[ws] }} />
      {WORKSTREAM_LABEL[ws]}
    </span>
  );
}

export function UserDot({ user, size = 22 }: { user: Person; size?: number }) {
  return (
    <span
      className="inline-flex items-center justify-center rounded-full text-white font-semibold shrink-0"
      style={{ width: size, height: size, background: user.avatarColor, color: avatarTextColor(user.avatarColor), fontSize: size * 0.45 }}
      title={user.displayName}
    >
      {user.displayName.charAt(0).toUpperCase()}
    </span>
  );
}

export function UserChip({ user, empty = "Unassigned" }: { user: Person | null | undefined; empty?: string }) {
  if (!user) return <span className="text-xs text-muted-foreground italic">{empty}</span>;
  return (
    <span className="inline-flex items-center gap-1.5 min-w-0">
      <UserDot user={user} />
      <span className="text-sm font-medium text-foreground truncate">{user.displayName}</span>
    </span>
  );
}

export const SEVERITY_OPTIONS = dotOptions<BugSeverity>(["CRITICAL", "HIGH", "MEDIUM", "LOW"], (s) => s[0] + s.slice(1).toLowerCase(), SEVERITY_COLOR);

export const PAGE_TYPE_OPTIONS: SelectMenuOption<"PAGE" | "MODULE">[] = [
  { value: "PAGE", label: "Page" },
  { value: "MODULE", label: "Module" },
];

export function UserSelect({
  label,
  users,
  value,
  onChange,
  exclude = [],
  emptyLabel,
  disabled,
}: {
  /** Accessible name, e.g. "Reviewer". */
  label: string;
  users: Person[];
  value: string;
  onChange: (id: string) => void;
  exclude?: (string | null | undefined)[];
  emptyLabel?: string;
  disabled?: boolean;
}) {
  return (
    <SelectMenu
      aria-label={label}
      value={value}
      onChange={onChange}
      disabled={disabled}
      options={[
        ...(emptyLabel !== undefined ? [{ value: "", label: emptyLabel }] : []),
        ...personOptions(users.filter((u) => !exclude.includes(u.id) || u.id === value)),
      ]}
    />
  );
}

// ── Dates ───────────────────────────────────────────────────────────────────

export function dateInputValue(d: Date | string | null | undefined): string {
  if (!d) return "";
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return "";
  const m = String(x.getMonth() + 1).padStart(2, "0");
  const day = String(x.getDate()).padStart(2, "0");
  return `${x.getFullYear()}-${m}-${day}`;
}

/** yyyy-mm-dd (from <input type=date>) → ISO at local noon, so the day never shifts across timezones. */
export function isoFromDateInput(v: string): string | null {
  if (!v) return null;
  const d = new Date(`${v}T12:00:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const x = new Date(d);
  return Number.isNaN(x.getTime()) ? "—" : x.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function fmtDateTime(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const x = new Date(d);
  return Number.isNaN(x.getTime())
    ? "—"
    : x.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

const OPEN: WorkItemStatus[] = ["NOT_STARTED", "IN_PROGRESS", "BLOCKED", "READY_FOR_REVIEW", "CHANGES_REQUESTED"];
export function isOverdue(due: Date | string | null | undefined, status: WorkItemStatus): boolean {
  if (!due || !OPEN.includes(status)) return false;
  const d = new Date(due);
  const end = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59);
  return end.getTime() < Date.now();
}

export function SafeLink({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  // Only http(s) is ever rendered as a link (javascript:/data: are inert text).
  let ok = false;
  try {
    const u = new URL(href);
    ok = u.protocol === "http:" || u.protocol === "https:";
  } catch {
    ok = false;
  }
  if (!ok) return <span className={className}>{children}</span>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow" className={className}>
      {children}
    </a>
  );
}

export function EmptyBlock({ children }: { children: React.ReactNode }) {
  return (
    <div className="border border-dashed border-surface-border rounded-xl py-5 px-4 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

export function Meter({
  done,
  total,
  color,
}: {
  done: number;
  total: number;
  color: string;
}) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="h-1 rounded-full bg-foreground/[0.07] overflow-hidden">
      <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}
