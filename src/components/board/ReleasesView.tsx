"use client";

/**
 * The Releases tab (Jira's versions): each release with its dates and progress, its issues on
 * demand, and (for admins and managers) create, edit, release, archive and delete.
 */
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, ChevronDown, ChevronRight, Loader2, MoreHorizontal, Pencil, Plus, Rocket, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button, Dialog, EmptyState, Field, Input, Menu, MenuItem, Select, Textarea, useConfirm } from "@/components/ui";
import { Avatar } from "@/components/shared/Avatar";
import { TypeIcon } from "@/components/shared/StatusGlyphs";
import { createVersion, deleteVersion, getVersionIssues, releaseVersion, setVersionStatus, updateVersion, type VersionIssue } from "@/server/actions/version.actions";
import { cn } from "@/lib/utils";

export type ReleaseRow = {
  id: string;
  name: string;
  description: string | null;
  startDate: string | null;
  releaseDate: string | null;
  status: "UNRELEASED" | "RELEASED" | "ARCHIVED";
  releasedAt: string | null;
  done: number;
  inProgress: number;
  toDo: number;
};

type Tab = "UNRELEASED" | "RELEASED" | "ARCHIVED";
const TABS: { key: Tab; label: string }[] = [
  { key: "UNRELEASED", label: "Unreleased" },
  { key: "RELEASED", label: "Released" },
  { key: "ARCHIVED", label: "Archived" },
];

const day = (iso: string | null) => (iso ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(new Date(iso)) : "—");
const toInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const fromInput = (v: string) => (v ? new Date(`${v}T12:00:00`).toISOString() : null);

function StatusPill({ status, late }: { status: ReleaseRow["status"]; late: boolean }) {
  const map = {
    UNRELEASED: late ? ["Late", "bg-red-500/12 text-red-600 dark:text-red-400"] : ["Unreleased", "bg-foreground/[0.07] text-muted-foreground"],
    RELEASED: ["Released", "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400"],
    ARCHIVED: ["Archived", "bg-foreground/[0.07] text-muted-foreground"],
  } as const;
  const [label, cls] = map[status];
  return <span className={cn("inline-flex items-center h-5 px-2 rounded-full text-2xs font-semibold uppercase tracking-[0.04em]", cls)}>{label}</span>;
}

function Progress({ r }: { r: ReleaseRow }) {
  const total = r.done + r.inProgress + r.toDo;
  const pct = (n: number) => (total ? (n * 100) / total : 0);
  return (
    <div className="min-w-[160px]">
      <div className="flex h-2 rounded-full overflow-hidden bg-foreground/[0.08]" role="img" aria-label={`${r.done} done, ${r.inProgress} in progress, ${r.toDo} to do`}>
        <span className="bg-emerald-500" style={{ width: `${pct(r.done)}%` }} />
        <span className="bg-blue-500" style={{ width: `${pct(r.inProgress)}%` }} />
      </div>
      <p className="mt-1 text-2xs text-muted-foreground tabular-nums">{total ? `${r.done} of ${total} done` : "No issues yet"}</p>
    </div>
  );
}

export function ReleasesView({ boardId, releases, canManage }: { boardId: string; releases: ReleaseRow[]; canManage: boolean }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("UNRELEASED");
  const [editing, setEditing] = useState<ReleaseRow | "new" | null>(null);
  const [releasing, setReleasing] = useState<ReleaseRow | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [issues, setIssues] = useState<Record<string, VersionIssue[] | "loading">>({});
  const { confirm, dialog } = useConfirm();
  const shown = useMemo(() => releases.filter((r) => r.status === tab), [releases, tab]);
  const now = Date.now();

  const toggle = async (r: ReleaseRow) => {
    if (open === r.id) return setOpen(null);
    setOpen(r.id);
    if (issues[r.id] && issues[r.id] !== "loading") return;
    setIssues((m) => ({ ...m, [r.id]: "loading" }));
    const res = await getVersionIssues({ versionId: r.id });
    if (!res.success) {
      toast.error(res.error);
      setIssues((m) => {
        const next = { ...m };
        delete next[r.id];
        return next;
      });
      return;
    }
    setIssues((m) => ({ ...m, [r.id]: res.data }));
  };

  const run = async (p: Promise<{ success: boolean; error?: string }>, ok: string) => {
    const res = await p.catch(() => ({ success: false, error: "Check your connection and try again." }));
    if (!res.success) return toast.error(res.error ?? "Something went wrong");
    toast.success(ok);
    router.refresh();
  };

  return (
    <div className="flex-1 overflow-y-auto">
      {dialog}
      <div className="px-4 sm:px-6 py-4 space-y-4 animate-fade-in">
        <div className="flex flex-wrap items-center gap-2">
          <div role="tablist" aria-label="Releases" className="inline-flex p-0.5 rounded-lg bg-surface-base">
            {TABS.map((t) => {
              const n = releases.filter((r) => r.status === t.key).length;
              return (
                <button
                  key={t.key}
                  role="tab"
                  aria-selected={tab === t.key}
                  onClick={() => setTab(t.key)}
                  className={cn(
                    "h-8 px-3 rounded-md text-sm transition-colors",
                    tab === t.key ? "bg-surface-elevated text-foreground font-medium shadow-raised" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {t.label}
                  {n > 0 && <span className="ml-1.5 text-xs text-muted-foreground tabular-nums">{n}</span>}
                </button>
              );
            })}
          </div>
          {canManage && (
            <Button variant="primary" size="sm" className="ml-auto" onClick={() => setEditing("new")}>
              <Plus size={14} /> Create release
            </Button>
          )}
        </div>

        {shown.length === 0 ? (
          <EmptyState
            icon={<Rocket size={20} />}
            title={tab === "UNRELEASED" ? "No releases planned" : tab === "RELEASED" ? "Nothing released yet" : "No archived releases"}
            description={
              tab === "UNRELEASED"
                ? canManage
                  ? "Create a release, then pick it in an issue's Release field to plan what ships when."
                  : "Admins and managers create releases. Then issues can be put in one from the issue's Release field."
                : undefined
            }
          />
        ) : (
          <div className="rounded-xl bg-surface-base p-1.5">
            <div className="hidden md:grid grid-cols-[minmax(0,1.6fr)_110px_minmax(170px,1fr)_120px_120px_40px] gap-4 px-3 py-2 text-2xs font-semibold uppercase tracking-[0.05em] text-muted-foreground">
              <span>Release</span>
              <span>Status</span>
              <span>Progress</span>
              <span>Start</span>
              <span>Release date</span>
              <span />
            </div>
            <ul className="rounded-lg shadow-raised bg-surface-elevated divide-y divide-surface-border/70">
              {shown.map((r) => {
                const late = r.status === "UNRELEASED" && !!r.releaseDate && new Date(r.releaseDate).getTime() < now - 86_400_000;
                const list = issues[r.id];
                return (
                  <li key={r.id}>
                    <div className="grid md:grid-cols-[minmax(0,1.6fr)_110px_minmax(170px,1fr)_120px_120px_40px] gap-x-4 gap-y-2 items-center px-3 py-3">
                      <button type="button" onClick={() => toggle(r)} className="flex items-start gap-2 text-left min-w-0" aria-expanded={open === r.id}>
                        {open === r.id ? <ChevronDown size={15} className="mt-0.5 shrink-0 text-muted-foreground" /> : <ChevronRight size={15} className="mt-0.5 shrink-0 text-muted-foreground" />}
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-foreground truncate">{r.name}</span>
                          {r.description && <span className="block text-xs text-muted-foreground truncate">{r.description}</span>}
                        </span>
                      </button>
                      <span><StatusPill status={r.status} late={late} /></span>
                      <Progress r={r} />
                      <span className="text-sm text-muted-foreground tabular-nums">{day(r.startDate)}</span>
                      <span className={cn("text-sm tabular-nums", late ? "text-danger font-medium" : "text-muted-foreground")}>
                        {r.status === "RELEASED" ? day(r.releasedAt ?? r.releaseDate) : day(r.releaseDate)}
                      </span>
                      {canManage ? (
                        <Menu
                          label={`${r.name} actions`}
                          className="w-52"
                          trigger={(p) => (
                            <button {...p} type="button" className="h-8 w-8 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-hover" aria-label={`${r.name} actions`}>
                              <MoreHorizontal size={16} />
                            </button>
                          )}
                        >
                          <MenuItem icon={<Pencil size={14} />} onSelect={() => setEditing(r)}>Edit</MenuItem>
                          {r.status === "UNRELEASED" && <MenuItem icon={<Rocket size={14} />} onSelect={() => setReleasing(r)}>Release</MenuItem>}
                          {r.status === "RELEASED" && (
                            <MenuItem icon={<Undo2 size={14} />} onSelect={() => run(setVersionStatus({ versionId: r.id, status: "UNRELEASED" }), `${r.name} is unreleased again`)}>
                              Unrelease
                            </MenuItem>
                          )}
                          {r.status !== "ARCHIVED" ? (
                            <MenuItem icon={<Archive size={14} />} onSelect={() => run(setVersionStatus({ versionId: r.id, status: "ARCHIVED" }), `Archived ${r.name}`)}>Archive</MenuItem>
                          ) : (
                            <MenuItem icon={<ArchiveRestore size={14} />} onSelect={() => run(setVersionStatus({ versionId: r.id, status: "UNRELEASED" }), `Restored ${r.name}`)}>Restore</MenuItem>
                          )}
                          <MenuItem
                            icon={<Trash2 size={14} />}
                            onSelect={async () => {
                              const total = r.done + r.inProgress + r.toDo;
                              const ok = await confirm({
                                title: `Delete ${r.name}?`,
                                description: total ? `Its ${total} issue${total === 1 ? "" : "s"} stay on the board, without a release. This can't be undone.` : "This can't be undone.",
                                confirmLabel: "Delete",
                                danger: true,
                              });
                              if (ok) run(deleteVersion({ versionId: r.id }), `Deleted ${r.name}`);
                            }}
                          >
                            Delete
                          </MenuItem>
                        </Menu>
                      ) : (
                        <span />
                      )}
                    </div>
                    {open === r.id && (
                      <div className="px-3 pb-3 pl-9">
                        {list === "loading" || !list ? (
                          <p className="flex items-center gap-2 text-sm text-muted-foreground py-2">
                            <Loader2 size={14} className="animate-spin" /> Loading issues…
                          </p>
                        ) : list.length === 0 ? (
                          <p className="text-sm text-muted-foreground py-2">No issues in this release yet. Pick it in an issue&apos;s Release field.</p>
                        ) : (
                          <ul className="rounded-lg bg-surface-base divide-y divide-surface-border/60">
                            {list.map((i) => (
                              <li key={i.id}>
                                <Link href={`/browse/${i.key}`} className="flex items-center gap-2.5 px-3 h-10 text-sm hover:bg-surface-hover/60 transition-colors">
                                  <TypeIcon type={i.type as "TASK"} size={13} />
                                  <span className={cn("font-medium tabular-nums text-muted-foreground shrink-0", i.category === "DONE" && "line-through")}>{i.key}</span>
                                  <span className="flex-1 truncate text-foreground">{i.title}</span>
                                  <span className="text-xs text-muted-foreground shrink-0">{i.status}</span>
                                  {i.assignee ? <Avatar displayName={i.assignee.displayName} avatarColor={i.assignee.avatarColor} size="xs" /> : <span className="w-5" />}
                                </Link>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      {editing && (
        <ReleaseDialog
          boardId={boardId}
          release={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(name, created) => {
            setEditing(null);
            toast.success(created ? `Created ${name}` : `Saved ${name}`);
            router.refresh();
          }}
        />
      )}
      {releasing && (
        <ReleaseNowDialog
          release={releasing}
          others={releases.filter((r) => r.status === "UNRELEASED" && r.id !== releasing.id)}
          onClose={() => setReleasing(null)}
          onDone={(moved) => {
            const name = releasing.name;
            setReleasing(null);
            toast.success(`Released ${name}${moved ? `; ${moved} unfinished issue${moved === 1 ? "" : "s"} moved` : ""}`);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

function ReleaseDialog({ boardId, release, onClose, onSaved }: { boardId: string; release: ReleaseRow | null; onClose: () => void; onSaved: (name: string, created: boolean) => void }) {
  const [name, setName] = useState(release?.name ?? "");
  const [description, setDescription] = useState(release?.description ?? "");
  const [start, setStart] = useState(toInput(release?.startDate ?? null));
  const [end, setEnd] = useState(toInput(release?.releaseDate ?? null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    setBusy(true);
    setError(null);
    const common = { name, description: description.trim() || null, startDate: fromInput(start), releaseDate: fromInput(end) };
    const res = await (release ? updateVersion({ versionId: release.id, ...common }) : createVersion({ boardId, ...common })).catch(() => null);
    setBusy(false);
    if (!res?.success) return setError(res && !res.success ? res.error : "Couldn't save. Try again.");
    onSaved(name.trim(), !release);
  };
  return (
    <Dialog
      title={release ? `Edit ${release.name}` : "Create release"}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" onClick={submit} loading={busy} disabled={!name.trim()}>{release ? "Save" : "Create"}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Name" htmlFor="rel-name" error={error ?? undefined}>
          <Input id="rel-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="e.g. v2.4 or Spring launch" autoFocus />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Start date" htmlFor="rel-start">
            <Input id="rel-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label="Release date" htmlFor="rel-end">
            <Input id="rel-end" type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>
        <Field label="Description" htmlFor="rel-desc">
          <Textarea id="rel-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} rows={3} placeholder="Optional: what this release is about" />
        </Field>
      </div>
    </Dialog>
  );
}

function ReleaseNowDialog({ release, others, onClose, onDone }: { release: ReleaseRow; others: ReleaseRow[]; onClose: () => void; onDone: (moved: number) => void }) {
  const unfinished = release.inProgress + release.toDo;
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    setBusy(true);
    setError(null);
    const res = await releaseVersion({ versionId: release.id, moveUnfinishedTo: target || null }).catch(() => null);
    setBusy(false);
    if (!res?.success) return setError(res && !res.success ? res.error : "Couldn't release it. Try again.");
    onDone(res.data.moved);
  };
  return (
    <Dialog
      title={`Release ${release.name}`}
      description={unfinished ? `${unfinished} issue${unfinished === 1 ? " isn't" : "s aren't"} done yet.` : "Every issue in it is done."}
      size="sm"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" onClick={submit} loading={busy}>
            <Rocket size={14} /> Release
          </Button>
        </>
      }
    >
      {unfinished > 0 ? (
        <Field label="Unfinished issues" htmlFor="rel-move" error={error ?? undefined}>
          <Select id="rel-move" value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Keep them in {release.name}</option>
            {others.map((o) => (
              <option key={o.id} value={o.id}>
                Move them to {o.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : (
        error && <p className="text-sm text-danger">{error}</p>
      )}
    </Dialog>
  );
}
