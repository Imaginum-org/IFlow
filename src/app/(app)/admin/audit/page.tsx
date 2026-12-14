import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { ArrowLeft, Download, ScrollText } from "lucide-react";
import { getCachedSession, getCachedUsers } from "@/lib/queries";
import { loadAudit, parseAuditFilters } from "@/lib/audit-query";
import { AUDIT_CATEGORIES, auditActor, auditSentence } from "@/lib/audit-view";
import { Avatar } from "@/components/shared";
import { Card, EmptyState, Input, Select } from "@/components/ui";
import { buttonStyles } from "@/components/ui/styles";

export const metadata: Metadata = { title: "Audit log — IFlow" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const PAGE = 50;

/**
 * Admin → Audit log: who changed what in the workspace (people, invites, roles, board access,
 * boards, branding, imports, GitHub), newest first, with filters and a CSV download.
 */
export default async function AuditLogPage({ searchParams }: Props) {
  const [sp, session] = await Promise.all([searchParams, getCachedSession()]);
  if (!session?.user) return null;
  if (session.user.role !== "ADMIN") redirect("/overview");

  const filters = parseAuditFilters(sp);
  const cursor = typeof sp.after === "string" ? sp.after : null;
  const [{ rows, next }, users] = await Promise.all([loadAudit(filters, { cursor, limit: PAGE }), getCachedUsers()]);
  const colorOf = new Map(users.map((u) => [u.id, u.avatarColor]));

  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) if (v) query.set(k, v);
  const filtered = query.size > 0;
  const nextHref = next ? `/admin/audit?${new URLSearchParams([...query, ["after", next]])}` : null;
  const csvHref = `/api/admin/audit${query.size ? `?${query}` : ""}`;

  const fmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

  return (
    <div className="px-4 sm:px-6 lg:px-10 py-6 max-w-6xl mx-auto space-y-5 animate-fade-in">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/admin" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft size={14} /> Admin
        </Link>
        <h1 className="page-title flex items-center gap-2 w-full sm:w-auto sm:order-none order-last">Audit log</h1>
        <a href={csvHref} className={buttonStyles("secondary", "sm", "ml-auto")} download>
          <Download size={14} /> Download CSV
        </a>
      </div>
      <p className="text-sm text-muted-foreground max-w-3xl">
        Changes to people, invites, roles, board access, boards, branding, imports and integrations. Issue changes are in each
        issue&apos;s history.
      </p>

      <form method="get" className="flex flex-wrap items-end gap-2" aria-label="Filter the audit log">
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          What
          <Select name="category" defaultValue={filters.category ?? ""} className="!w-auto min-w-[180px]">
            <option value="">Everything</option>
            {Object.entries(AUDIT_CATEGORIES).map(([k, c]) => (
              <option key={k} value={k}>
                {c.label}
              </option>
            ))}
          </Select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          Who
          <Select name="actor" defaultValue={filters.actor ?? ""} className="!w-auto min-w-[180px]">
            <option value="">Anyone</option>
            <option value="staff">IFlow staff</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.displayName}
              </option>
            ))}
          </Select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          From
          <Input type="date" name="from" defaultValue={filters.from ?? ""} className="!w-auto" />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          To
          <Input type="date" name="to" defaultValue={filters.to ?? ""} className="!w-auto" />
        </label>
        <button type="submit" className={buttonStyles("primary", "md")}>
          Apply
        </button>
        {filtered && (
          <Link href="/admin/audit" className={buttonStyles("ghost", "md")}>
            Clear
          </Link>
        )}
      </form>

      <Card className="overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState
            className="py-12"
            icon={<ScrollText size={20} />}
            title={filtered || cursor ? "Nothing matches" : "Nothing recorded yet"}
            description={filtered || cursor ? "Try other filters." : "Admin changes will appear here."}
          />
        ) : (
          <ul className="divide-y divide-surface-border">
            {rows.map((r) => {
              const who = auditActor(r);
              return (
                <li key={r.id} className="flex items-start gap-3 px-4 py-3">
                  <Avatar displayName={who} avatarColor={(r.actorId && colorOf.get(r.actorId)) || "#64748B"} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-foreground leading-snug">
                      <span className="font-semibold">{who}</span> <span className="text-foreground/85">{auditSentence(r)}</span>
                    </p>
                    <p className="text-xs text-tertiary mt-0.5">
                      <time dateTime={r.createdAt.toISOString()}>{fmt.format(r.createdAt)}</time>
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      {(nextHref || cursor) && (
        <div className="flex justify-between">
          {cursor ? (
            <Link href={`/admin/audit${query.size ? `?${query}` : ""}`} className={buttonStyles("ghost", "sm")}>
              Newest
            </Link>
          ) : (
            <span />
          )}
          {nextHref && (
            <Link href={nextHref} className={buttonStyles("secondary", "sm")}>
              Older
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
