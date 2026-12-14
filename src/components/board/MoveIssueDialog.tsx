"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRightLeft, Info } from "lucide-react";
import type { ColumnCategory, TicketType } from "@prisma/client";
import { Button, Dialog, Field, Select, Spinner } from "@/components/ui";
import { getMoveTargets, moveIssueToBoard, type MoveTargetBoard } from "@/server/actions/move-issue.actions";
import { landingColumn } from "@/lib/board/move";

/**
 * "Move to another board" (W5). Says up front what happens: the new key, what moves along, and
 * what stays behind. The server applies the same rules (src/lib/board/move.ts).
 */
export function MoveIssueDialog({
  ticketId,
  issueKey,
  boardName,
  type,
  columnCategory,
  parentKey,
  childCount,
  sprintName,
  onClose,
  onMoved,
}: {
  ticketId: string;
  issueKey: string;
  boardName: string;
  type: TicketType;
  columnCategory: ColumnCategory | undefined;
  parentKey: string | null;
  childCount: number;
  sprintName: string | null;
  onClose: () => void;
  onMoved: (r: { key: string; oldKey: string; href: string; moved: number }) => void;
}) {
  const [boards, setBoards] = useState<MoveTargetBoard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [boardId, setBoardId] = useState("");
  const [columnId, setColumnId] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    getMoveTargets({ ticketId }).then((res) => {
      if (!live) return;
      if (!res.success) return setError(res.error);
      setBoards(res.data);
      if (res.data[0]) setBoardId(res.data[0].id);
    });
    return () => {
      live = false;
    };
  }, [ticketId]);

  const board = boards?.find((b) => b.id === boardId) ?? null;
  // Default column: the same kind as now (In progress stays in progress).
  useEffect(() => {
    if (!board) return;
    setColumnId(landingColumn(board.columns, columnCategory ?? "TODO")?.id ?? "");
  }, [board, columnCategory]);

  const projects = useMemo(() => {
    const m = new Map<string, MoveTargetBoard[]>();
    for (const b of boards ?? []) m.set(b.projectName, [...(m.get(b.projectName) ?? []), b]);
    return [...m.entries()];
  }, [boards]);

  const isEpic = type === "EPIC";
  const notes: string[] = [];
  if (board) notes.push(`It gets the next ${board.key} number. ${issueKey} keeps working in links and search.`);
  if (!isEpic && childCount > 0) notes.push(`Its ${childCount} sub-task${childCount === 1 ? "" : "s"} move${childCount === 1 ? "s" : ""} with it.`);
  if (isEpic && childCount > 0) notes.push(`The ${childCount} issue${childCount === 1 ? "" : "s"} in this epic ${childCount === 1 ? "stays" : "stay"} on ${boardName} and ${childCount === 1 ? "leaves" : "leave"} the epic.`);
  if (parentKey) notes.push(`It leaves its epic ${parentKey}, which stays on ${boardName}.`);
  if (sprintName) notes.push(`It leaves ${sprintName} and goes to the new board's backlog.`);

  const submit = async () => {
    if (!board) return;
    setSaving(true);
    setError(null);
    const res = await moveIssueToBoard({ ticketId, toBoardId: board.id, toColumnId: columnId || null });
    setSaving(false);
    if (!res.success) return setError(res.error);
    onMoved(res.data);
  };

  return (
    <Dialog
      title={`Move ${issueKey} to another board`}
      description="Comments, history, links, watchers and attachments come along."
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} loading={saving} disabled={!board || !columnId}>
            <ArrowRightLeft size={14} /> Move issue
          </Button>
        </>
      }
    >
      {boards === null && !error ? (
        <div className="py-6 flex justify-center">
          <Spinner />
        </div>
      ) : boards && boards.length === 0 ? (
        <p className="text-sm text-muted-foreground">There's no other board you can open. Ask an admin for access to the board you want.</p>
      ) : (
        <div className="space-y-4">
          {boards && (
            <>
              <Field label="Board">
                <Select value={boardId} onChange={(e) => setBoardId(e.target.value)}>
                  {projects.map(([project, list]) => (
                    <optgroup key={project} label={project}>
                      {list.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.key})
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </Select>
              </Field>
              {board && (
                <Field label="Column">
                  <Select value={columnId} onChange={(e) => setColumnId(e.target.value)}>
                    {board.columns.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
              {notes.length > 0 && (
                <ul className="rounded-lg border border-surface-border bg-surface-base px-3.5 py-3 space-y-1.5">
                  {notes.map((n) => (
                    <li key={n} className="flex gap-2 text-sm text-muted-foreground">
                      <Info size={14} className="mt-0.5 shrink-0 text-tertiary" aria-hidden="true" />
                      <span>{n}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}
      {error && <p className="mt-3 text-sm text-red-500" role="alert">{error}</p>}
    </Dialog>
  );
}
