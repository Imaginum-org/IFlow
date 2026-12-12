"use client";

/**
 * The issue panel's W2 parts: sub-tasks / issues in an epic, linked issues, the parent field and
 * the Watch button. Related issues the viewer can't open arrive as { key, restricted } from
 * GET /api/tickets/[id] (src/lib/board/relations.ts) and are shown as the key only.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Ticket } from "@prisma/client";
import { Eye, EyeOff, Loader2, Lock, Pencil, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "@/components/shared";
import { Popover, Progress } from "@/components/ui";
import { StageIcon, stageOf, TYPE_LABEL, TypeIcon } from "@/components/shared/StatusGlyphs";
import { allowedChildTypes } from "@/lib/board/hierarchy";
import { LINK_KIND_LABEL, LINK_KINDS, type LinkKind } from "@/lib/board/links";
import type { IssueLinkView, IssueRelations, RelatedIssue } from "@/lib/board/relations";
import { createTicket, setTicketParent } from "@/server/actions/ticket.actions";
import { addTicketLink, findParentCandidates, removeTicketLink, setWatching, type ParentCandidate } from "@/server/actions/issue-relations.actions";
import { searchEverything } from "@/server/actions/search.actions";
import { cn } from "@/lib/utils";

type IssueType = Ticket["type"];
type Base = { id: string; type: IssueType; boardId: string };

const smallBtn =
  "inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors rounded focus-visible:outline-none focus-visible:shadow-focus";
const inputCls =
  "h-8 w-full px-2.5 rounded-md text-sm bg-surface-elevated border border-surface-border outline-none focus:border-primary/60 placeholder:text-tertiary";

// ── One related issue as a row ───────────────────────────────────────────────

function IssueRow({ issue, trailing }: { issue: RelatedIssue; trailing?: React.ReactNode }) {
  if (issue.restricted) {
    return (
      <div className="group/row flex items-center gap-2 h-9 px-2 rounded-md text-sm text-muted-foreground hover:bg-surface-hover">
        <Lock size={13} className="shrink-0" aria-hidden="true" />
        <span className="tabular-nums">{issue.key}</span>
        <span className="text-xs">Restricted: you can&apos;t open this issue</span>
        <span className="ml-auto">{trailing}</span>
      </div>
    );
  }
  const done = issue.status.category === "DONE";
  return (
    <div className="group/row flex items-center gap-2 h-9 px-2 rounded-md hover:bg-surface-hover transition-colors">
      <TypeIcon type={issue.type} size={13} title={TYPE_LABEL[issue.type]} />
      <Link
        href={issue.href}
        className="flex items-center gap-2 min-w-0 flex-1 rounded focus-visible:outline-none focus-visible:shadow-focus"
        title={`${issue.key}: ${issue.title}`}
      >
        <span className={cn("text-xs tabular-nums text-muted-foreground shrink-0", done && "line-through")}>{issue.key}</span>
        <span className="text-sm text-foreground truncate">{issue.title}</span>
      </Link>
      <span className="hidden sm:flex items-center gap-1.5 text-xs text-muted-foreground shrink-0 max-w-[9rem]">
        <StageIcon stage={stageOf(issue.status)} size={12} />
        <span className="truncate">{issue.status.name}</span>
      </span>
      {issue.assignee ? (
        <Avatar displayName={issue.assignee.displayName} avatarColor={issue.assignee.avatarColor ?? "#888888"} size="sm" className="!w-5 !h-5 !text-[9px]" />
      ) : (
        <span className="w-5" aria-hidden="true" />
      )}
      {trailing}
    </div>
  );
}

// ── Sub-tasks, or the issues in an epic ──────────────────────────────────────

export function ChildIssues({
  ticket,
  relations,
  canEdit,
  onChanged,
}: {
  ticket: Base;
  relations: Pick<IssueRelations, "children" | "childProgress">;
  canEdit: boolean;
  onChanged: () => void;
}) {
  const router = useRouter();
  const childTypes = allowedChildTypes(ticket.type);
  const isEpic = ticket.type === "EPIC";
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [type, setType] = useState<IssueType>(isEpic ? "TASK" : "SUBTASK");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  if (childTypes.length === 0) return null;

  const { children, childProgress: p } = relations;
  const heading = isEpic ? "Issues in this epic" : "Sub-tasks";
  const noun = isEpic ? "issue" : "sub-task";

  const submit = async () => {
    const t = title.trim();
    if (!t || busy) return;
    setBusy(true);
    const res = await createTicket({ boardId: ticket.boardId, title: t, type: type as "TASK", parentId: ticket.id });
    setBusy(false);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    toast.success(`${res.data.key} created`);
    setTitle("");
    inputRef.current?.focus();
    onChanged();
    router.refresh();
  };

  return (
    <section aria-labelledby={`children-${ticket.id}`}>
      <div className="flex items-center gap-3 mb-2">
        <h2 id={`children-${ticket.id}`} className="text-sm font-semibold text-foreground">
          {heading}
        </h2>
        {p.total > 0 && (
          <span className="text-xs text-muted-foreground tabular-nums">
            {p.done} of {p.total} done
          </span>
        )}
        {canEdit && !adding && (
          <button className={cn(smallBtn, "ml-auto")} onClick={() => { setAdding(true); requestAnimationFrame(() => inputRef.current?.focus()); }}>
            <Plus size={13} /> Add {noun}
          </button>
        )}
      </div>
      {p.total > 0 && <Progress value={p.pct} tone={p.pct === 100 ? "success" : "primary"} className="mb-2" />}
      {children.length > 0 ? (
        <div className="-mx-2">
          {children.map((c) => (
            <IssueRow key={c.restricted ? c.key : c.id} issue={c} />
          ))}
        </div>
      ) : (
        !adding && (
          <p className="text-sm text-tertiary">
            {isEpic ? "No issues in this epic yet. Add one, or pick this epic as the parent of an existing issue." : "Split this issue into smaller steps with sub-tasks."}
          </p>
        )
      )}
      {p.total > children.length && (
        <p className="text-xs text-muted-foreground mt-1">
          Showing {children.length} of {p.total}.
        </p>
      )}
      {adding && (
        <form
          className="mt-2 flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {isEpic && (
            <select
              value={type}
              onChange={(e) => setType(e.target.value as IssueType)}
              className={cn(inputCls, "w-[6.5rem] shrink-0")}
              aria-label="Type of the new issue"
            >
              {childTypes.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABEL[t]}
                </option>
              ))}
            </select>
          )}
          <input
            ref={inputRef}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                setAdding(false);
                setTitle("");
              }
            }}
            placeholder={isEpic ? "What needs doing in this epic?" : "What's the next step?"}
            maxLength={200}
            className={inputCls}
            aria-label={`New ${noun} title`}
          />
          <button
            type="submit"
            disabled={!title.trim() || busy}
            className="h-8 px-3 rounded-md text-sm font-semibold bg-primary text-primary-foreground disabled:opacity-40 shrink-0 inline-flex items-center gap-1.5"
          >
            {busy && <Loader2 size={13} className="animate-spin" />} Add
          </button>
          <button type="button" onClick={() => { setAdding(false); setTitle(""); }} className="h-8 px-2 text-sm text-muted-foreground hover:text-foreground shrink-0">
            Done
          </button>
        </form>
      )}
    </section>
  );
}

// ── Linked issues ────────────────────────────────────────────────────────────

type Suggestion = { key: string; title: string; boardName: string };

export function LinkedIssues({ ticketId, issueKey, links, onChanged }: { ticketId: string; issueKey: string; links: IssueLinkView[]; onChanged: () => void }) {
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<LinkKind>("RELATES");
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Suggestions from ⌘K search (keys and titles of issues the viewer can open), debounced.
  useEffect(() => {
    if (!adding) return;
    const q = query.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }
    let live = true;
    const timer = setTimeout(async () => {
      const res = await searchEverything({ q });
      if (!live || !res.success) return;
      setSuggestions(res.data.tickets.filter((t) => t.key !== issueKey).slice(0, 6).map((t) => ({ key: t.key, title: t.title, boardName: t.boardName })));
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, adding, issueKey]);

  const groups = useMemo(() => {
    const out: { kind: LinkKind; items: IssueLinkView[] }[] = [];
    for (const l of links) {
      const g = out.find((x) => x.kind === l.kind);
      if (g) g.items.push(l);
      else out.push({ kind: l.kind, items: [l] });
    }
    return out;
  }, [links]);

  const link = async (otherKey: string) => {
    if (!otherKey.trim() || busy) return;
    setBusy(true);
    setError(null);
    const res = await addTicketLink({ ticketId, kind, otherKey: otherKey.trim() });
    setBusy(false);
    if (!res.success) {
      setError(res.error);
      return;
    }
    setQuery("");
    setSuggestions([]);
    onChanged();
    inputRef.current?.focus();
  };

  const remove = async (l: IssueLinkView) => {
    setRemoving(l.linkId);
    const res = await removeTicketLink({ ticketId, linkId: l.linkId });
    setRemoving(null);
    if (!res.success) toast.error(res.error);
    onChanged();
  };

  return (
    <section aria-labelledby={`links-${ticketId}`}>
      <div className="flex items-center gap-3 mb-2">
        <h2 id={`links-${ticketId}`} className="text-sm font-semibold text-foreground">
          Linked issues
        </h2>
        {!adding && (
          <button className={cn(smallBtn, "ml-auto")} onClick={() => { setAdding(true); requestAnimationFrame(() => inputRef.current?.focus()); }}>
            <Plus size={13} /> Link issue
          </button>
        )}
      </div>
      {groups.length === 0 && !adding && <p className="text-sm text-tertiary">Link issues that block this one, duplicate it or relate to it, on any board.</p>}
      {groups.map((g) => (
        <div key={g.kind} className="mb-2">
          <p className="text-xs text-muted-foreground mb-0.5">This issue {LINK_KIND_LABEL[g.kind]}</p>
          <div className="-mx-2">
            {g.items.map((l) => (
              <IssueRow
                key={l.linkId}
                issue={l.issue}
                trailing={
                  <button
                    onClick={() => remove(l)}
                    disabled={removing === l.linkId}
                    className="h-6 w-6 flex items-center justify-center rounded text-muted-foreground opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 hover:text-red-500 transition-opacity disabled:opacity-60"
                    aria-label={`Remove link to ${l.issue.key}`}
                    title="Remove link"
                  >
                    {removing === l.linkId ? <Loader2 size={12} className="animate-spin" /> : <X size={13} />}
                  </button>
                }
              />
            ))}
          </div>
        </div>
      ))}
      {adding && (
        <form
          className="mt-2 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            link(query);
          }}
        >
          <div className="flex items-center gap-2">
            <select value={kind} onChange={(e) => setKind(e.target.value as LinkKind)} className={cn(inputCls, "w-[9.5rem] shrink-0")} aria-label="How they're linked">
              {LINK_KINDS.map((k) => (
                <option key={k} value={k}>
                  {LINK_KIND_LABEL[k]}
                </option>
              ))}
            </select>
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => { setQuery(e.target.value); setError(null); }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  setAdding(false);
                  setQuery("");
                  setError(null);
                }
              }}
              placeholder="Issue key or title, e.g. DEV-12"
              maxLength={120}
              className={inputCls}
              aria-label="Issue to link"
              aria-describedby={error ? `link-error-${ticketId}` : undefined}
            />
            <button
              type="submit"
              disabled={!query.trim() || busy}
              className="h-8 px-3 rounded-md text-sm font-semibold bg-primary text-primary-foreground disabled:opacity-40 shrink-0 inline-flex items-center gap-1.5"
            >
              {busy && <Loader2 size={13} className="animate-spin" />} Link
            </button>
            <button type="button" onClick={() => { setAdding(false); setQuery(""); setError(null); }} className="h-8 px-2 text-sm text-muted-foreground hover:text-foreground shrink-0">
              Done
            </button>
          </div>
          {error && (
            <p id={`link-error-${ticketId}`} className="text-xs text-red-500" role="alert">
              {error}
            </p>
          )}
          {suggestions.length > 0 && (
            <ul className="rounded-lg border border-surface-border bg-surface-elevated p-1" aria-label="Matching issues">
              {suggestions.map((s) => (
                <li key={s.key}>
                  <button
                    type="button"
                    onClick={() => link(s.key)}
                    className="w-full flex items-center gap-2 h-8 px-2 rounded-md text-left hover:bg-surface-hover focus-visible:outline-none focus-visible:bg-surface-hover"
                  >
                    <span className="text-xs tabular-nums text-muted-foreground shrink-0">{s.key}</span>
                    <span className="text-sm text-foreground truncate">{s.title}</span>
                    <span className="ml-auto text-xs text-tertiary truncate max-w-[8rem]">{s.boardName}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </form>
      )}
    </section>
  );
}

// ── Parent field (sidebar) ───────────────────────────────────────────────────

export function ParentField({
  ticket,
  parent,
  canEdit,
  onChanged,
}: {
  ticket: Base;
  parent: RelatedIssue | null;
  canEdit: boolean;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [options, setOptions] = useState<ParentCandidate[] | null>(null);
  const [busy, setBusy] = useState(false);
  const isSubtask = ticket.type === "SUBTASK";

  useEffect(() => {
    if (!open) return;
    let live = true;
    const timer = setTimeout(async () => {
      const res = await findParentCandidates({ ticketId: ticket.id, q });
      if (live) setOptions(res.success ? res.data : []);
    }, q ? 200 : 0);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [open, q, ticket.id]);

  if (ticket.type === "EPIC") return null;

  const choose = async (parentId: string | null) => {
    setBusy(true);
    const res = await setTicketParent({ ticketId: ticket.id, parentId });
    setBusy(false);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    setOpen(false);
    setQ("");
    onChanged();
  };

  const current = parent ? (
    parent.restricted ? (
      <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
        <Lock size={12} /> {parent.key}
      </span>
    ) : (
      <Link href={parent.href} className="inline-flex items-center gap-1.5 min-w-0 text-sm text-foreground hover:underline" title={`${parent.key}: ${parent.title}`}>
        <TypeIcon type={parent.type} size={13} />
        <span className="truncate">{parent.title}</span>
        <span className="sr-only"> ({parent.key})</span>
      </Link>
    )
  ) : (
    <span className="text-sm text-tertiary">{isSubtask ? "None" : "No epic"}</span>
  );

  return (
    <div className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-2">
      <span className="text-xs text-muted-foreground">{isSubtask ? "Parent" : "Epic"}</span>
      <div className="flex items-center gap-1 min-w-0 px-2 h-8">
        <span className="min-w-0 flex-1 flex">{current}</span>
        {canEdit && (
          <Popover
            label={isSubtask ? "Change parent" : "Choose epic"}
            open={open}
            onOpenChange={(v) => { setOpen(v); if (!v) setQ(""); }}
            className="w-72 p-2"
            trigger={(props) => (
              <button
                {...props}
                className="shrink-0 h-6 w-6 flex items-center justify-center rounded text-muted-foreground hover:text-foreground hover:bg-surface-hover focus-visible:outline-none focus-visible:shadow-focus"
                aria-label={isSubtask ? "Change parent" : parent ? "Change epic" : "Choose epic"}
                title={isSubtask ? "Change parent" : parent ? "Change epic" : "Choose epic"}
              >
                {busy ? <Loader2 size={12} className="animate-spin" /> : parent ? <Pencil size={12} /> : <Plus size={13} />}
              </button>
            )}
          >
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={isSubtask ? "Search stories, tasks and bugs" : "Search epics on this board"}
              className={cn(inputCls, "mb-1.5")}
              aria-label={isSubtask ? "Search for a parent" : "Search epics"}
            />
            <div className="max-h-60 overflow-y-auto">
              {options === null ? (
                <p className="px-2 py-2 text-xs text-muted-foreground">Loading…</p>
              ) : options.length === 0 ? (
                <p className="px-2 py-2 text-xs text-muted-foreground">
                  {q ? "Nothing matches." : isSubtask ? "No stories, tasks or bugs on this board yet." : "No epics on this board yet. Create one with the Epic type."}
                </p>
              ) : (
                options.map((o) => (
                  <button
                    key={o.id}
                    onClick={() => choose(o.id)}
                    disabled={busy}
                    className="w-full flex items-center gap-2 h-8 px-2 rounded-md text-left hover:bg-surface-hover focus-visible:outline-none focus-visible:bg-surface-hover"
                  >
                    <TypeIcon type={o.type} size={13} />
                    <span className="text-xs tabular-nums text-muted-foreground shrink-0">{o.key}</span>
                    <span className="text-sm text-foreground truncate">{o.title}</span>
                  </button>
                ))
              )}
            </div>
            {parent && !isSubtask && (
              <button onClick={() => choose(null)} disabled={busy} className="mt-1.5 w-full h-8 px-2 rounded-md text-left text-sm text-red-500 hover:bg-red-500/10">
                Remove from epic
              </button>
            )}
          </Popover>
        )}
      </div>
    </div>
  );
}

// ── Watch button (top bar) ───────────────────────────────────────────────────

export function WatchButton({
  ticketId,
  watching,
  watchers,
  onChanged,
}: {
  ticketId: string;
  watching: boolean;
  watchers: IssueRelations["watchers"];
  onChanged: (watching: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const names = watchers.map((w) => w.displayName);
  const who = names.length === 0 ? "No one is watching" : `Watching: ${names.slice(0, 8).join(", ")}${names.length > 8 ? ` and ${names.length - 8} more` : ""}`;
  const toggle = async () => {
    setBusy(true);
    const next = !watching;
    onChanged(next);
    const res = await setWatching({ ticketId, watching: next });
    setBusy(false);
    if (!res.success) {
      onChanged(!next);
      toast.error(res.error);
      return;
    }
    toast.success(next ? "You'll be told when this issue changes" : "You stopped watching this issue");
  };
  return (
    <button
      onClick={toggle}
      disabled={busy}
      aria-pressed={watching}
      className={cn(
        "h-8 px-2 flex items-center gap-1.5 rounded-lg text-sm transition-colors",
        watching ? "text-primary hover:bg-primary/10" : "text-muted-foreground hover:text-foreground hover:bg-surface-hover",
      )}
      aria-label={watching ? `Stop watching (${who})` : `Watch this issue (${who})`}
      title={`${watching ? "Stop watching" : "Watch: hear about changes"}\n${who}`}
    >
      {watching ? <Eye size={15} /> : <EyeOff size={15} />}
      <span className="tabular-nums text-xs">{watchers.length}</span>
    </button>
  );
}
