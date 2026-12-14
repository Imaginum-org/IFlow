/**
 * The Admin audit log (/admin/audit), as pure functions: plain-English sentences for each
 * AuditLog row, the filter categories, and the CSV export. The rows are written by
 * src/lib/audit.ts (admin actions) and by platform code (IFlow staff actions).
 *
 * IFlow staff appear as "IFlow staff": a customer never sees which staff member it was.
 */
export type AuditRow = {
  id: string;
  action: string;
  createdAt: Date;
  actorId: string | null;
  actorName: string | null;
  targetType: string | null;
  targetId: string | null;
  /** Display name of the target person, when the target is a User. */
  targetName: string | null;
  meta: unknown;
};

export const AUDIT_CATEGORIES = {
  people: { label: "People and invites", prefixes: ["member.invite", "member.created", "member.deactivated", "member.password", "member.role", "member.joined"] },
  access: { label: "Board access", prefixes: ["member.board_access", "workspace.default_access"] },
  boards: { label: "Projects and boards", prefixes: ["board.", "project.created"] },
  workspace: { label: "Workspace", prefixes: ["workspace.created", "workspace.updated", "workspace.branding", "workspace.deletion"] },
  integrations: { label: "Integrations", prefixes: ["github.", "project.github"] },
  imports: { label: "Imports", prefixes: ["issues.imported"] },
} as const;
export type AuditCategory = keyof typeof AUDIT_CATEGORIES;

export function isAuditCategory(v: unknown): v is AuditCategory {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(AUDIT_CATEGORIES, v);
}

const ROLE: Record<string, string> = { ADMIN: "Admin", MANAGER: "Manager", MEMBER: "Member" };
const ACCESS: Record<string, string> = { ALL: "every board", DEPARTMENT: "their department's boards", NONE: "no boards" };
const STATUS: Record<string, string> = { TRIAL: "trial", ACTIVE: "active", SUSPENDED: "suspended", CLOSED: "closed" };
const PLAN: Record<string, string> = { FREE: "Free", TEAM: "Team", BUSINESS: "Business", ENTERPRISE: "Enterprise" };
const SOURCE: Record<string, string> = { jira: "Jira", trello: "Trello" };

type Meta = Record<string, unknown>;
const obj = (v: unknown): Meta => (v && typeof v === "object" && !Array.isArray(v) ? (v as Meta) : {});
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const role = (v: unknown) => ROLE[String(v)] ?? String(v ?? "");
const names = (xs: string[], max = 4) => (xs.length <= max ? xs.join(", ") : `${xs.slice(0, max).join(", ")} and ${xs.length - max} more`);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const day = (iso: unknown) => {
  const d = typeof iso === "string" ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "a later date";
};

/** Who did it, as shown to the customer's admins. */
export function auditActor(row: Pick<AuditRow, "actorId" | "actorName" | "meta">): string {
  const m = obj(row.meta);
  if (!row.actorId) return m.staffUserId ? "IFlow staff" : m.via === "github" ? "GitHub" : "IFlow";
  return row.actorName ?? "A removed user";
}

/** What happened, as a sentence without the actor ("invited ana@acme.com as Member"). */
export function auditSentence(row: AuditRow): string {
  const m = obj(row.meta);
  const target = row.targetName ?? "someone";
  switch (row.action) {
    case "member.invited": {
      const emails = list(m.emails);
      return `invited ${emails.length ? names(emails) : "people"} as ${role(m.role)}`;
    }
    case "member.invited_by_staff":
      return `invited ${str(m.email) ?? "someone"} as Admin`;
    case "member.invite_revoked":
      return "revoked an invite";
    case "member.created":
      return `added ${target}${str(m.username) ? ` (${m.username})` : ""} as ${role(m.role)}`;
    case "member.joined":
      return `joined the workspace${m.role ? ` as ${role(m.role)}` : ""}`;
    case "member.deactivated":
      return `deactivated ${target}`;
    case "member.password_reset_by_admin":
      return `reset ${target}'s password`;
    case "member.role_changed":
      return `changed ${target}'s role from ${role(m.from)} to ${role(m.to)}`;
    case "member.board_access_changed": {
      const parts = [];
      const added = list(m.added);
      const removed = list(m.removed);
      if (added.length) parts.push(`added ${names(added)}`);
      if (removed.length) parts.push(`removed ${names(removed)}`);
      return `changed ${target}'s board access: ${parts.join("; ") || "no change"}`;
    }
    case "workspace.created":
      return "created the workspace";
    case "workspace.created_by_staff":
      return "created the workspace";
    case "workspace.updated_by_staff": {
      const before = obj(m.before);
      const after = obj(m.after);
      const parts: string[] = [];
      if (after.plan && after.plan !== before.plan) parts.push(`plan to ${PLAN[String(after.plan)] ?? after.plan}`);
      if (after.status && after.status !== before.status) parts.push(`status to ${STATUS[String(after.status)] ?? after.status}`);
      if ("seatLimit" in after && after.seatLimit !== before.seatLimit) parts.push(after.seatLimit == null ? "seats to unlimited" : `seats to ${after.seatLimit}`);
      if ("trialEndsAt" in after && after.trialEndsAt) parts.push(`trial end to ${day(after.trialEndsAt)}`);
      return parts.length ? `changed the workspace's ${parts.join(", ")}` : "updated the workspace's plan settings";
    }
    case "workspace.branding_changed": {
      const parts: string[] = [];
      if (str(m.nameTo)) parts.push(`renamed the company from ${m.nameFrom} to ${m.nameTo}`);
      if ("colorTo" in m) parts.push(m.colorTo ? `set the company colour to ${m.colorTo}` : "reset the company colour");
      if (m.logo === "uploaded") parts.push("uploaded a new logo");
      if (m.logo === "removed") parts.push("removed the logo");
      return parts.join("; ") || "changed the workspace branding";
    }
    case "workspace.default_access_changed": {
      const parts: string[] = [];
      if (m.member !== m.memberFrom) parts.push(`new Members get ${ACCESS[String(m.member)] ?? m.member}`);
      if (m.manager !== m.managerFrom) parts.push(`new Managers get ${ACCESS[String(m.manager)] ?? m.manager}`);
      return `changed default board access: ${parts.join("; ") || "no change"}`;
    }
    case "workspace.deletion_scheduled":
      return `scheduled this workspace for deletion on ${day(m.deleteAfter)}`;
    case "workspace.deletion_cancelled":
      return "cancelled this workspace's deletion";
    case "board.created":
      return `created the board ${m.name ?? ""}${m.key ? ` (${m.key})` : ""}`;
    case "board.deleted": {
      const n = num(m.issues);
      return `deleted the board ${m.name ?? ""}${m.key ? ` (${m.key})` : ""}${n ? ` and its ${plural(n, "issue")}` : ""}`;
    }
    case "board.settings_changed": {
      const parts: string[] = [];
      if (str(m.nameFrom)) parts.push(`renamed the board ${m.nameFrom} to ${m.name}`);
      if (str(m.keyTo)) parts.push(`changed ${parts.length ? "its" : `${m.name}'s`} key from ${m.keyFrom} to ${m.keyTo}`);
      if (str(m.typeTo)) parts.push(`made ${parts.length ? "it" : m.name} a ${m.typeTo === "SCRUM" ? "Scrum" : "Kanban"} board`);
      return parts.join("; ") || `changed the settings of ${m.name ?? "a board"}`;
    }
    case "project.created":
      return `created the project ${m.name ?? ""}`;
    case "project.github_repo_changed":
      return m.repo ? `set ${m.name ?? "a project"}'s GitHub repository to ${m.repo}` : `removed ${m.name ?? "a project"}'s GitHub repository`;
    case "issues.imported": {
      const created = num(m.created) ?? 0;
      const skipped = num(m.skipped) ?? 0;
      const src = SOURCE[String(m.source)] ?? String(m.source ?? "a file");
      return `imported ${plural(created, "issue")} from ${src} into ${m.board ?? "a board"}${skipped ? ` (${skipped} already there, skipped)` : ""}`;
    }
    case "github.connected":
      return `connected GitHub${m.account ? ` (${m.account})` : ""}`;
    case "github.disconnected":
      return `disconnected GitHub${m.account ? ` (${m.account})` : ""}`;
    case "github.uninstalled":
      return `removed the IFlow app on GitHub${m.account ? ` (${m.account})` : ""}`;
    default:
      return row.action.replace(/[._]/g, " ");
  }
}

const csvCell = (v: string) => {
  // Spreadsheet formula injection: a cell starting with = + - @ is shown as text.
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** CSV of the log (newest first), for Admins to keep or hand to an auditor. */
export function auditCsv(rows: readonly AuditRow[]): string {
  const lines = ["Time (UTC),Who,What,Action"];
  for (const r of rows) {
    lines.push([r.createdAt.toISOString(), auditActor(r), auditSentence(r), r.action].map(csvCell).join(","));
  }
  return lines.join("\r\n") + "\r\n";
}
