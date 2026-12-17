"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { Button, Dialog, Field, Input } from "@/components/ui";
import { cloneTicket } from "@/server/actions/clone.actions";

/** Jira's "Clone": the summary to give the copy, and whether its sub-tasks and sprint come along. */
export function CloneIssueDialog({
  ticketId,
  issueKey,
  title,
  childCount,
  sprintName,
  onClose,
  onCloned,
}: {
  ticketId: string;
  issueKey: string;
  title: string;
  childCount: number;
  /** The open sprint the issue is in, if any. */
  sprintName: string | null;
  onClose: () => void;
  onCloned: (r: { id: string; key: string; subtasks: number }) => void;
}) {
  const [summary, setSummary] = useState(`CLONE - ${title}`.slice(0, 200));
  const [withSubtasks, setWithSubtasks] = useState(childCount > 0);
  const [keepSprint, setKeepSprint] = useState(!!sprintName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!summary.trim() || busy) return;
    setBusy(true);
    setError(null);
    const res = await cloneTicket({ ticketId, title: summary, withSubtasks, keepSprint }).catch(() => null);
    setBusy(false);
    if (!res?.success) {
      setError(res && !res.success ? res.error : "Couldn't clone the issue. Check your connection and try again.");
      return;
    }
    onCloned(res.data);
  };

  return (
    <Dialog
      title={`Clone ${issueKey}`}
      description="A copy on the same board, starting in its first column. Type, epic, description, priority, points, labels, assignees and due date are copied."
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => submit()} loading={busy} disabled={!summary.trim()}>
            <Copy size={14} />
            Clone
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Summary" htmlFor="clone-summary" error={error ?? undefined}>
          <Input id="clone-summary" value={summary} maxLength={200} onChange={(e) => setSummary(e.target.value)} autoFocus />
        </Field>
        {(childCount > 0 || sprintName) && (
          <fieldset className="space-y-2.5">
            <legend className="text-sm font-medium text-foreground mb-1.5">Also copy</legend>
            {childCount > 0 && (
              <label className="flex items-center gap-2.5 text-sm text-foreground cursor-pointer">
                <input type="checkbox" className="w-4 h-4 accent-[hsl(var(--primary))]" checked={withSubtasks} onChange={(e) => setWithSubtasks(e.target.checked)} />
                Its {childCount} sub-task{childCount === 1 ? "" : "s"}
              </label>
            )}
            {sprintName && (
              <label className="flex items-center gap-2.5 text-sm text-foreground cursor-pointer">
                <input type="checkbox" className="w-4 h-4 accent-[hsl(var(--primary))]" checked={keepSprint} onChange={(e) => setKeepSprint(e.target.checked)} />
                Its sprint ({sprintName})
              </label>
            )}
          </fieldset>
        )}
      </form>
    </Dialog>
  );
}
