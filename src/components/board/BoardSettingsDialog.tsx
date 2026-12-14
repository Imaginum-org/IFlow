"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Link from "next/link";
import { ArrowDown, ArrowUp, Trash2, Upload } from "lucide-react";
import type { ColumnCategory } from "@prisma/client";
import { createColumn, deleteColumn, reorderColumn, updateBoard, updateColumn } from "@/server/actions/board.actions";
import { COLUMN_CATEGORIES, guessColumnCategory } from "@/lib/columns";
import { BOARD_KEY_RULES, isValidBoardKey, issueKey, normalizeBoardKey } from "@/lib/board/keys";
import { Button, Dialog, Field, IconButton, Input, Segmented, Select } from "@/components/ui";
import { StageIcon, stageOf } from "@/components/shared/StatusGlyphs";
import { cn } from "@/lib/utils";

export type SettingsColumn = { id: string; name: string; category: ColumnCategory; wipLimit: number | null; order: number; count: number };

/**
 * Board settings (Admins, or Managers who can open the board): the board's name and key,
 * and its columns: add, rename, set what each counts as and its WIP limit, reorder, delete.
 * Every change saves on its own and refreshes the board behind the dialog.
 */
type SettingsBoard = { id: string; name: string; key: string; description: string | null; type?: string; sprintLengthDays?: number; githubMoveOnMerge?: boolean };

export function BoardSettingsDialog({
  board,
  columns,
  focusColumnId,
  onClose,
}: {
  board: SettingsBoard;
  columns: SettingsColumn[];
  focusColumnId?: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const refresh = () => startRefresh(() => router.refresh());
  const sorted = [...columns].sort((a, b) => a.order - b.order);

  return (
    <Dialog size="lg" title="Board settings" description={`The name, key, way of working and columns of ${board.name}.`} onClose={onClose} footer={<Button onClick={onClose}>Done</Button>}>
      <div className="space-y-8">
        <BoardSection board={board} onSaved={refresh} />
        <WorkflowSection board={board} onSaved={refresh} />
        <section aria-labelledby="board-settings-columns">
          <div className="flex items-baseline justify-between gap-3 mb-1">
            <h3 id="board-settings-columns" className="text-sm font-semibold text-foreground">
              Columns
            </h3>
            {refreshing && <span className="text-xs text-muted-foreground">Updating the board…</span>}
          </div>
          <p className="text-xs text-muted-foreground mb-3 leading-relaxed">
            Top to bottom here is left to right on the board. A column is a status: what it counts as decides reports, My Tasks and completion dates, whatever it is called.
          </p>
          <ol className="rounded-xl border border-surface-border divide-y divide-surface-border bg-surface-base">
            {sorted.map((c, i) => (
              <ColumnRow
                key={c.id}
                column={c}
                index={i}
                total={sorted.length}
                others={sorted.filter((o) => o.id !== c.id)}
                focus={c.id === focusColumnId}
                busy={refreshing}
                onChanged={refresh}
              />
            ))}
          </ol>
          <AddColumn boardId={board.id} full={sorted.length >= 15} onAdded={refresh} />
        </section>
      </div>
    </Dialog>
  );
}

function BoardSection({ board, onSaved }: { board: SettingsBoard; onSaved: () => void }) {
  const [name, setName] = useState(board.name);
  const [key, setKey] = useState(board.key);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cleanKey = normalizeBoardKey(key);
  const keyChanged = cleanKey !== board.key;
  const dirty = name.trim() !== board.name || keyChanged;
  const keyOk = isValidBoardKey(cleanKey);

  const save = async () => {
    setError(null);
    if (!name.trim()) return setError("The board needs a name");
    if (!keyOk) return setError(`The key must be ${BOARD_KEY_RULES}`);
    setBusy(true);
    const res = await updateBoard({ boardId: board.id, name: name.trim(), key: cleanKey }).catch(() => ({ success: false as const, error: "Couldn't reach IFlow. Check your connection." }));
    setBusy(false);
    if (!res.success) return setError(res.error);
    setKey(res.data.key);
    toast.success(keyChanged ? `Board saved. Issues are now ${res.data.key}-1, ${res.data.key}-2…` : "Board saved");
    onSaved();
  };

  return (
    <section aria-labelledby="board-settings-board">
      <h3 id="board-settings-board" className="text-sm font-semibold text-foreground mb-3">
        Board
      </h3>
      <form
        className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]"
        onSubmit={(e) => {
          e.preventDefault();
          if (dirty) save();
        }}
      >
        <Field label="Name">
          <Input value={name} maxLength={50} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Key">
          <Input
            value={key}
            maxLength={12}
            onChange={(e) => setKey(e.target.value.toUpperCase())}
            spellCheck={false}
            autoCapitalize="characters"
            className="uppercase tracking-wide"
          />
        </Field>
        <div className="sm:col-span-2 -mt-1 flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className={cn("text-xs leading-relaxed flex-1 min-w-[16rem]", keyOk ? "text-muted-foreground" : "text-danger")}>
            {!keyOk
              ? `The key must be ${BOARD_KEY_RULES}.`
              : keyChanged
                ? `Issues will be renamed, ${issueKey(board.key, 12)} becoming ${issueKey(cleanKey, 12)}. Links with ${board.key} keep working.`
                : `Issues on this board are numbered ${issueKey(board.key, 1)}, ${issueKey(board.key, 2)} and so on.`}
          </p>
          {dirty && (
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setName(board.name);
                  setKey(board.key);
                  setError(null);
                }}
              >
                Revert
              </Button>
              <Button type="submit" size="sm" variant="primary" loading={busy} disabled={!keyOk || !name.trim()}>
                Save board
              </Button>
            </div>
          )}
        </div>
        {error && (
          <p className="sm:col-span-2 text-sm text-danger" role="alert">
            {error}
          </p>
        )}
      </form>
    </section>
  );
}

/** Kanban or Scrum, and the default sprint length (W4). Each change saves on its own. */
function WorkflowSection({ board, onSaved }: { board: SettingsBoard; onSaved: () => void }) {
  const [type, setType] = useState<"KANBAN" | "SCRUM">(board.type === "SCRUM" ? "SCRUM" : "KANBAN");
  const [length, setLength] = useState(String(board.sprintLengthDays ?? 14));
  const [moveOnMerge, setMoveOnMerge] = useState(board.githubMoveOnMerge ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (patch: { type?: "KANBAN" | "SCRUM"; sprintLengthDays?: number; githubMoveOnMerge?: boolean }) => {
    setError(null);
    setBusy(true);
    const res = await updateBoard({ boardId: board.id, name: board.name, key: board.key, ...patch }).catch(() => ({
      success: false as const,
      error: "Couldn't reach IFlow. Check your connection.",
    }));
    setBusy(false);
    if (!res.success) {
      setError(res.error);
      return false;
    }
    onSaved();
    return true;
  };

  return (
    <section aria-labelledby="board-settings-workflow">
      <h3 id="board-settings-workflow" className="text-sm font-semibold text-foreground mb-1">
        Way of working
      </h3>
      <p className="text-xs text-muted-foreground mb-3 leading-relaxed">
        {type === "SCRUM"
          ? "Scrum: the team plans work into sprints in the backlog, and the board shows the running sprint. Reports show burndown and velocity."
          : "Kanban: the board shows every issue as it flows through the columns. Switch to Scrum to plan in sprints."}
      </p>
      <div className="flex flex-wrap items-end gap-4">
        <Segmented
          aria-label="Board type"
          value={type}
          onChange={async (v) => {
            if (v === type || busy) return;
            const prev = type;
            setType(v);
            if (await save({ type: v })) toast.success(v === "SCRUM" ? "Now a Scrum board. Plan a sprint in the Backlog tab." : "Now a Kanban board");
            else setType(prev);
          }}
          options={[
            { value: "KANBAN", label: "Kanban" },
            { value: "SCRUM", label: "Scrum" },
          ]}
        />
        {type === "SCRUM" && (
          <form
            className="flex items-end gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const n = Number(length);
              if (!Number.isInteger(n) || n < 1 || n > 60) return setError("Sprint length is 1 to 60 days");
              if (await save({ sprintLengthDays: n })) toast.success(`New sprints run ${n} day${n === 1 ? "" : "s"}`);
            }}
          >
            <Field label="Sprint length (days)" className="w-40">
              <Input type="number" min={1} max={60} step={1} value={length} onChange={(e) => setLength(e.target.value)} />
            </Field>
            {Number(length) !== (board.sprintLengthDays ?? 14) && (
              <Button type="submit" size="sm" variant="primary" loading={busy}>
                Save
              </Button>
            )}
          </form>
        )}
      </div>
      <label className="mt-4 flex items-start gap-2.5 text-sm text-foreground cursor-pointer">
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]"
          checked={moveOnMerge}
          disabled={busy}
          onChange={async (e) => {
            const next = e.target.checked;
            setMoveOnMerge(next);
            if (await save({ githubMoveOnMerge: next })) toast.success(next ? "Merged pull requests now move issues to Done" : "Merged pull requests no longer move issues");
            else setMoveOnMerge(!next);
          }}
        />
        <span>
          Move issues to Done when their GitHub pull request is merged
          <span className="block text-xs text-muted-foreground">Works once an admin connects GitHub (Admin → GitHub).</span>
        </span>
      </label>
      <Link href={`/import?board=${board.id}`} className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
        <Upload size={14} /> Import issues from Jira or Trello
      </Link>
      {error && (
        <p className="mt-2 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function ColumnRow({
  column,
  index,
  total,
  others,
  focus,
  busy,
  onChanged,
}: {
  column: SettingsColumn;
  index: number;
  total: number;
  others: SettingsColumn[];
  focus: boolean;
  busy: boolean;
  onChanged: () => void;
}) {
  const [name, setName] = useState(column.name);
  const [category, setCategory] = useState<ColumnCategory>(column.category);
  const [wip, setWip] = useState(column.wipLimit ? String(column.wipLimit) : "");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [moveTo, setMoveTo] = useState(() => (others.find((o) => o.category === column.category) ?? others[0])?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  // A refresh brought new values (someone else saved, or a reorder): follow them.
  useEffect(() => {
    setName(column.name);
    setCategory(column.category);
    setWip(column.wipLimit ? String(column.wipLimit) : "");
  }, [column.name, column.category, column.wipLimit]);

  useEffect(() => {
    if (focus) {
      nameRef.current?.focus();
      nameRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [focus]);

  const wipValue = wip.trim() === "" ? null : Number(wip);
  const dirty = name.trim() !== column.name || category !== column.category || wipValue !== column.wipLimit;

  const fail = (res: { success: false; error: string }) => setError(res.error);
  const offline = { success: false as const, error: "Couldn't reach IFlow. Check your connection." };

  const save = async () => {
    setError(null);
    if (!name.trim()) return setError("The column needs a name");
    if (wipValue !== null && (!Number.isInteger(wipValue) || wipValue < 1)) return setError("WIP limit must be a whole number, 1 or more");
    setSaving(true);
    const res = await updateColumn({ columnId: column.id, name: name.trim(), category, wipLimit: wipValue }).catch(() => offline);
    setSaving(false);
    if (!res.success) return fail(res);
    toast.success(`Saved ${name.trim()}`);
    onChanged();
  };

  const move = async (toOrder: number) => {
    setError(null);
    setSaving(true);
    const res = await reorderColumn({ columnId: column.id, toOrder }).catch(() => offline);
    setSaving(false);
    if (!res.success) return fail(res);
    onChanged();
  };

  const remove = async () => {
    setError(null);
    setSaving(true);
    const res = await deleteColumn({ columnId: column.id, moveToColumnId: column.count > 0 ? moveTo : undefined }).catch(() => offline);
    setSaving(false);
    if (!res.success) return fail(res);
    const target = others.find((o) => o.id === moveTo);
    toast.success(res.data.moved > 0 && target ? `Deleted ${column.name}. ${res.data.moved} moved to ${target.name}.` : `Deleted ${column.name}`);
    setDeleting(false);
    onChanged();
  };

  const locked = saving || busy;
  return (
    <li className="px-3 py-3">
      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
        <span className="w-5 flex justify-center shrink-0" title={COLUMN_CATEGORIES.find((c) => c.value === category)?.label}>
          <StageIcon stage={stageOf({ name, category })} />
        </span>
        <Input
          ref={nameRef}
          value={name}
          maxLength={50}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && dirty) {
              e.preventDefault();
              save();
            }
          }}
          aria-label={`Name of column ${index + 1}`}
          className="flex-1 min-w-[8rem]"
        />
        <Select
          value={category}
          onChange={(e) => setCategory(e.target.value as ColumnCategory)}
          aria-label={`What ${column.name} counts as`}
          className="w-[9.5rem] shrink-0"
        >
          {COLUMN_CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </Select>
        <Input
          inputMode="numeric"
          value={wip}
          onChange={(e) => setWip(e.target.value.replace(/[^0-9]/g, ""))}
          placeholder="No limit"
          aria-label={`WIP limit of ${column.name}`}
          title="WIP limit: the count turns amber when the column holds more"
          className="w-[5.5rem] shrink-0"
        />
        <span className="flex items-center shrink-0 ml-auto sm:ml-0">
          <IconButton label={`Move ${column.name} up`} onClick={() => move(index - 1)} disabled={locked || index === 0}>
            <ArrowUp size={14} />
          </IconButton>
          <IconButton label={`Move ${column.name} down`} onClick={() => move(index + 1)} disabled={locked || index === total - 1}>
            <ArrowDown size={14} />
          </IconButton>
          <IconButton label={`Delete ${column.name}`} onClick={() => setDeleting((d) => !d)} disabled={locked || total <= 1} className="hover:!text-danger">
            <Trash2 size={14} />
          </IconButton>
        </span>
      </div>

      <div className="pl-7 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-xs text-muted-foreground mt-1.5">
          {column.count === 0 ? "Empty" : `${column.count} issue${column.count === 1 ? "" : "s"}`}
        </span>
        {dirty && (
          <span className="flex gap-2 mt-1.5 ml-auto">
            <Button
              size="sm"
              onClick={() => {
                setName(column.name);
                setCategory(column.category);
                setWip(column.wipLimit ? String(column.wipLimit) : "");
                setError(null);
              }}
            >
              Revert
            </Button>
            <Button size="sm" variant="primary" loading={saving} onClick={save}>
              Save column
            </Button>
          </span>
        )}
      </div>

      {deleting && (
        <div className="mt-3 ml-7 rounded-lg border border-red-500/30 bg-red-500/[0.06] px-3 py-3 space-y-3">
          {column.count > 0 ? (
            <div className="flex flex-wrap items-center gap-2 text-sm text-foreground">
              <span>
                Delete {column.name}? Its {column.count} issue{column.count === 1 ? "" : "s"} move to
              </span>
              <Select value={moveTo} onChange={(e) => setMoveTo(e.target.value)} className="w-auto" aria-label="Move its issues to">
                {others.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </Select>
            </div>
          ) : (
            <p className="text-sm text-foreground">Delete {column.name}? It holds no issues.</p>
          )}
          <div className="flex gap-2">
            <Button size="sm" onClick={() => setDeleting(false)}>
              Keep it
            </Button>
            <Button size="sm" variant="primary" className="!bg-red-600 !text-white" loading={saving} onClick={remove}>
              Delete column
            </Button>
          </div>
        </div>
      )}

      {error && (
        <p className="mt-2 ml-7 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

function AddColumn({ boardId, full, onAdded }: { boardId: string; full: boolean; onAdded: () => void }) {
  const [name, setName] = useState("");
  const [category, setCategory] = useState<ColumnCategory | "">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const guessed = guessColumnCategory(name);

  const add = async () => {
    setError(null);
    if (!name.trim()) return setError("Name the new column");
    setBusy(true);
    const res = await createColumn({ boardId, name: name.trim(), category: category || guessed }).catch(() => ({
      success: false as const,
      error: "Couldn't reach IFlow. Check your connection.",
    }));
    setBusy(false);
    if (!res.success) return setError(res.error);
    toast.success(`Added ${res.data.name}`);
    setName("");
    setCategory("");
    onAdded();
  };

  if (full) return <p className="mt-3 text-xs text-muted-foreground">This board has 15 columns, the most a board can have.</p>;
  return (
    <form
      className="mt-3"
      onSubmit={(e) => {
        e.preventDefault();
        add();
      }}
    >
      <div className="flex flex-wrap sm:flex-nowrap items-end gap-2">
        <Field label="New column" className="flex-1 min-w-[10rem]">
          <Input value={name} maxLength={50} onChange={(e) => setName(e.target.value)} placeholder="For example QA or Blocked" />
        </Field>
        <Field label="Counts as" className="w-[9.5rem] shrink-0">
          <Select value={category || guessed} onChange={(e) => setCategory(e.target.value as ColumnCategory)}>
            {COLUMN_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Select>
        </Field>
        <Button type="submit" loading={busy}>
          Add column
        </Button>
      </div>
      {error && (
        <p className="mt-2 text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
