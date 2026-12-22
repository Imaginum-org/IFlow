"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { X } from "lucide-react";
import type { Priority } from "@prisma/client";
import { createTicket } from "@/server/actions/ticket.actions";
import { getCreateIssueOptions, type CreateIssueOptions } from "@/server/actions/create-issue.actions";
import { ImageTextarea } from "@/components/shared/ImageAttachments";
import { Button, Dialog, Field, Input, Select, hasOpenOverlay } from "@/components/ui";
import { PRIORITY_LABEL, TYPE_LABEL, TypeIcon } from "@/components/shared/StatusGlyphs";
import { avatarTextColor } from "@/components/shared/avatar-text";
import { STANDALONE_TICKET_TYPES, type StandaloneTicketType } from "@/lib/board/issue-types";
import { cn } from "@/lib/utils";

/**
 * Dispatch on window to open the Create dialog; detail may preset
 * { boardId, columnId, title, description, onCreated } (chat uses the last three).
 */
export const CREATE_ISSUE_EVENT = "iflow:create-issue";
export type CreateIssuePreset = {
  boardId?: string;
  columnId?: string;
  title?: string;
  description?: string;
  /** Called once the issue exists (e.g. to note it in the chat thread it came from). */
  onCreated?: (issue: { id: string; key: string }) => void;
};

export type CreateBoardChoice = { id: string; name: string; key: string; projectId: string; projectName: string };
type IssueType = StandaloneTicketType;

const LAST_BOARD_KEY = "iflow:create-board";
const PRIORITIES: Priority[] = ["LOW", "MEDIUM", "HIGH", "URGENT"];

/** True while someone is typing somewhere, so single-key shortcuts must not fire. */
function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
}

/**
 * Jira's global Create, IFlow style: opened from the top bar's Create button, the C key
 * or ⌘K → "Create issue". Mounted once in the top bar.
 */
export function CreateIssueHost({ boards, activeProjectId }: { boards: CreateBoardChoice[]; activeProjectId: string }) {
  const [preset, setPreset] = useState<CreateIssuePreset | null>(null);

  useEffect(() => {
    const onOpen = (e: Event) => setPreset((e as CustomEvent<CreateIssuePreset>).detail ?? {});
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "c" && e.key !== "C") return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || isTyping(e.target) || hasOpenOverlay()) return;
      e.preventDefault();
      setPreset({});
    };
    window.addEventListener(CREATE_ISSUE_EVENT, onOpen);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(CREATE_ISSUE_EVENT, onOpen);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  if (!preset) return null;
  return <CreateIssueDialog boards={boards} activeProjectId={activeProjectId} preset={preset} onClose={() => setPreset(null)} />;
}

function CreateIssueDialog({
  boards,
  activeProjectId,
  preset,
  onClose,
}: {
  boards: CreateBoardChoice[];
  activeProjectId: string;
  preset: CreateIssuePreset;
  onClose: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const ids = useId();
  const titleRef = useRef<HTMLInputElement>(null);

  // Board: the one asked for, else the board on screen, else the last one used, else the
  // first board of the current project.
  const initialBoardId = useMemo(() => {
    const has = (id: string | null | undefined) => !!id && boards.some((b) => b.id === id);
    const onScreen = pathname.startsWith("/board/") ? pathname.split("/")[2] : null;
    let last: string | null = null;
    try {
      last = window.localStorage.getItem(LAST_BOARD_KEY);
    } catch {}
    if (has(preset.boardId)) return preset.boardId!;
    if (has(onScreen)) return onScreen!;
    if (has(last)) return last!;
    return boards.find((b) => b.projectId === activeProjectId)?.id ?? boards[0]?.id ?? "";
  }, [boards, pathname, preset.boardId, activeProjectId]);

  const [boardId, setBoardId] = useState(initialBoardId);
  const [options, setOptions] = useState<CreateIssueOptions | null>(null);
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const [type, setType] = useState<IssueType>("TASK");
  const [title, setTitle] = useState(preset.title ?? "");
  const [description, setDescription] = useState(preset.description ?? "");
  const [columnId, setColumnId] = useState<string>("");
  const [priority, setPriority] = useState<Priority>("MEDIUM");
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [labelIds, setLabelIds] = useState<string[]>([]);
  const [due, setDue] = useState("");
  const [epicId, setEpicId] = useState("");
  const [another, setAnother] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Columns, people and labels for the chosen board. Picks made for another board are dropped.
  useEffect(() => {
    if (!boardId) return;
    let live = true;
    setOptions(null);
    setOptionsError(null);
    getCreateIssueOptions({ boardId })
      .then((res) => {
        if (!live) return;
        if (!res.success) return setOptionsError(res.error);
        setOptions(res.data);
        const presetColumn = boardId === preset.boardId && res.data.columns.some((c) => c.id === preset.columnId) ? preset.columnId! : null;
        setColumnId(presetColumn ?? res.data.defaultColumnId ?? res.data.columns[0]?.id ?? "");
        setAssigneeIds((cur) => cur.filter((id) => res.data.people.some((p) => p.id === id)));
        setEpicId((cur) => (res.data.epics.some((e) => e.id === cur) ? cur : ""));
      })
      .catch(() => live && setOptionsError("Couldn't load this board. Check your connection."));
    return () => {
      live = false;
    };
  }, [boardId, preset.boardId, preset.columnId]);

  useEffect(() => titleRef.current?.focus(), []);

  const board = boards.find((b) => b.id === boardId);
  const projectsInOrder = useMemo(() => {
    const groups = new Map<string, { name: string; boards: CreateBoardChoice[] }>();
    for (const b of boards) {
      const g = groups.get(b.projectId) ?? { name: b.projectName, boards: [] };
      g.boards.push(b);
      groups.set(b.projectId, g);
    }
    return [...groups.entries()].sort(([a], [b]) => (a === activeProjectId ? -1 : b === activeProjectId ? 1 : 0));
  }, [boards, activeProjectId]);

  const people = options?.people ?? [];
  const unpicked = people.filter((p) => !assigneeIds.includes(p.id));

  const submit = useCallback(async () => {
    if (busy) return;
    setError(null);
    if (!boardId) return setError("Pick a board");
    if (!title.trim()) {
      titleRef.current?.focus();
      return setError("Give the issue a title");
    }
    setBusy(true);
    const res = await createTicket({
      boardId,
      columnId: columnId || undefined,
      title: title.trim(),
      type,
      parentId: type !== "EPIC" && epicId ? epicId : null,
      description: description.trim() || undefined,
      priority,
      assigneeIds,
      labelIds,
      // Noon local time, as the issue panel does: the day can't shift across time zones.
      dueDate: due ? new Date(`${due}T12:00:00`).toISOString() : null,
    }).catch(() => ({ success: false as const, error: "Couldn't reach IFlow. Check your connection." }));
    setBusy(false);
    if (!res.success) return setError(res.error);

    try {
      window.localStorage.setItem(LAST_BOARD_KEY, boardId);
    } catch {}
    const key = res.data.key;
    preset.onCreated?.({ id: res.data.id, key });
    toast.success(`${key} created`, {
      description: res.data.title,
      action: { label: "Open", onClick: () => router.push(`/browse/${key}`) },
    });
    router.refresh();
    if (another) {
      setTitle("");
      setDescription("");
      titleRef.current?.focus();
    } else {
      onClose();
    }
  }, [busy, boardId, title, columnId, type, epicId, description, priority, assigneeIds, labelIds, due, another, router, onClose, preset]);

  if (boards.length === 0) {
    return (
      <Dialog size="sm" title="Create issue" onClose={onClose} footer={<Button onClick={onClose}>Close</Button>}>
        <p className="text-sm text-muted-foreground leading-relaxed">
          You can&apos;t open any board yet, so there&apos;s nowhere to put an issue. An admin can add you to a board in People → Manage access.
        </p>
      </Dialog>
    );
  }

  return (
    <Dialog
      size="lg"
      title="Create issue"
      description={board ? `On ${board.name}. It gets the next ${board.key} number.` : undefined}
      onClose={onClose}
      footer={
        <>
          <label className="mr-auto flex items-center gap-2 text-sm text-muted-foreground cursor-pointer select-none">
            <input type="checkbox" checked={another} onChange={(e) => setAnother(e.target.checked)} className="h-4 w-4 accent-[hsl(var(--primary))]" />
            Create another
          </label>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} onClick={submit} disabled={!options}>
            Create issue
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        onKeyDown={(e) => {
          // ⌘/Ctrl+Enter creates from anywhere in the form, the description included.
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            submit();
          }
        }}
      >
        <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
          <Field label="Board">
            <Select value={boardId} onChange={(e) => setBoardId(e.target.value)}>
              {projectsInOrder.map(([pid, g]) => (
                <optgroup key={pid} label={g.name}>
                  {g.boards.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.key})
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </Field>
          <fieldset>
            <legend className="block text-sm font-medium text-foreground mb-1.5">Type</legend>
            <div className="inline-flex p-0.5 rounded-lg bg-foreground/[0.05] border border-surface-border" role="radiogroup" aria-label="Issue type">
              {STANDALONE_TICKET_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={type === t}
                  onClick={() => setType(t)}
                  className={cn(
                    "h-8 px-2.5 rounded-md text-sm font-medium flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:shadow-focus",
                    type === t ? "bg-surface-elevated text-foreground shadow-sm ring-1 ring-surface-border" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <TypeIcon type={t} />
                  {TYPE_LABEL[t]}
                </button>
              ))}
            </div>
          </fieldset>
        </div>

        <Field label="Title">
          <Input
            ref={titleRef}
            value={title}
            maxLength={200}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={type === "BUG" ? "What's broken, and where?" : "What needs doing?"}
          />
        </Field>

        <Field label="Description" hint="Optional. ⌘/Ctrl + Enter creates the issue.">
          <ImageTextarea
            value={description}
            maxLength={5000}
            onValueChange={setDescription}
            placeholder={type === "BUG" ? "Steps to reproduce, what you expected, what happened" : "Details, links, acceptance criteria"}
          />
        </Field>

        {optionsError ? (
          <p className="text-sm text-danger">{optionsError}</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Status">
              <Select value={columnId} onChange={(e) => setColumnId(e.target.value)} disabled={!options}>
                {!options && <option>Loading…</option>}
                {options?.columns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Priority">
              <Select value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_LABEL[p]}
                  </option>
                ))}
              </Select>
            </Field>

            <div className="sm:col-span-2">
              {/* Not a Field: Field wires its label to a single child, and here that's the chip row. */}
              <label htmlFor={`${ids}-assignee`} className="block text-sm font-medium text-foreground mb-1.5">
                Assignees
              </label>
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {assigneeIds.map((id) => {
                    const p = people.find((x) => x.id === id);
                    if (!p) return null;
                    return (
                      <span key={id} className="inline-flex items-center gap-1.5 h-7 pl-1 pr-1 rounded-full bg-secondary text-sm text-foreground">
                        <span
                          className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-semibold"
                          style={{ background: p.avatarColor, color: avatarTextColor(p.avatarColor) }}
                          aria-hidden="true"
                        >
                          {p.displayName.slice(0, 1).toUpperCase()}
                        </span>
                        {p.displayName}
                        <button
                          type="button"
                          onClick={() => setAssigneeIds((cur) => cur.filter((x) => x !== id))}
                          className="h-5 w-5 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-foreground/10"
                          aria-label={`Remove ${p.displayName}`}
                        >
                          <X size={12} />
                        </button>
                      </span>
                    );
                  })}
                  {unpicked.length > 0 && assigneeIds.length < 10 && (
                    <Select
                      id={`${ids}-assignee`}
                      value=""
                      onChange={(e) => e.target.value && setAssigneeIds((cur) => [...cur, e.target.value])}
                      className="w-auto min-w-[11rem]"
                      disabled={!options}
                    >
                      <option value="">{assigneeIds.length ? "Add someone…" : "Unassigned. Add someone…"}</option>
                      {unpicked.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.displayName}
                        </option>
                      ))}
                    </Select>
                  )}
                </div>
                {options && people.length === 0 && <p className="text-xs text-muted-foreground mt-1.5">Nobody can be assigned on this board yet.</p>}
              </div>
            </div>

            <Field label="Due date">
              <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
            </Field>

            {type !== "EPIC" && (
              <Field label="Epic">
                <Select value={epicId} onChange={(e) => setEpicId(e.target.value)} disabled={!options || options.epics.length === 0}>
                  <option value="">{!options ? "Loading…" : options.epics.length ? "None" : "No epics on this board"}</option>
                  {options?.epics.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.key}: {e.title.length > 60 ? `${e.title.slice(0, 59)}…` : e.title}
                    </option>
                  ))}
                </Select>
              </Field>
            )}

            {options && options.labels.length > 0 && (
              <fieldset className="sm:col-span-2">
                <legend className="block text-sm font-medium text-foreground mb-1.5">Labels</legend>
                <div className="flex flex-wrap gap-1.5">
                  {options.labels.map((l) => {
                    const on = labelIds.includes(l.id);
                    return (
                      <button
                        key={l.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setLabelIds((cur) => (on ? cur.filter((x) => x !== l.id) : [...cur, l.id]))}
                        className={cn(
                          "h-7 px-2.5 rounded-full text-sm flex items-center gap-1.5 border transition-colors focus-visible:outline-none focus-visible:shadow-focus",
                          on ? "border-foreground/30 bg-secondary text-foreground" : "border-surface-border text-muted-foreground hover:text-foreground"
                        )}
                      >
                        <span className="w-2 h-2 rounded-full" style={{ background: l.color }} aria-hidden="true" />
                        {l.name}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}
          </div>
        )}

        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  );
}
