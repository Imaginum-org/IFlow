"use client";

/** Start, edit and complete a sprint (W4). Board managers only; the server checks again. */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, Dialog, Field, Input, Select, Spinner, Textarea } from "@/components/ui";
import { completeSprint, sprintCompletionPreview, startSprint, updateSprint } from "@/server/actions/sprint.actions";

/** "YYYY-MM-DD" for a date input, in the browser's time zone. */
function dayInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
/** A date input's day as an instant: the start of that day locally (end dates: the end of it). */
function fromDayInput(v: string, endOfDay = false): Date {
  return new Date(`${v}T${endOfDay ? "23:59:00" : "00:00:00"}`);
}

export type SprintLite = {
  id: string;
  name: string;
  goal: string | null;
  state: string;
  startDate: string | Date | null;
  endDate: string | Date | null;
};

/** Start a future sprint (mode "start") or edit an open one (mode "edit"). */
export function SprintFormDialog({
  sprint,
  mode,
  sprintLengthDays,
  issueCount,
  onClose,
}: {
  sprint: SprintLite;
  mode: "start" | "edit";
  sprintLengthDays: number;
  issueCount?: number;
  onClose: () => void;
}) {
  const router = useRouter();
  const today = new Date();
  const start0 = sprint.startDate ? new Date(sprint.startDate) : today;
  // A 14-day sprint starting on the 13th ends at the end of the 26th: 14 days, today included.
  const end0 = sprint.endDate ? new Date(sprint.endDate) : new Date(start0.getTime() + Math.max(0, sprintLengthDays - 1) * 86_400_000);
  const [name, setName] = useState(sprint.name);
  const [goal, setGoal] = useState(sprint.goal ?? "");
  const [start, setStart] = useState(dayInput(start0));
  const [end, setEnd] = useState(dayInput(end0));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const datesKnown = mode === "start" || sprint.state === "ACTIVE" || !!sprint.startDate;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (datesKnown && (!start || !end || fromDayInput(end, true) <= fromDayInput(start))) {
      setError("The end date must be after the start date");
      return;
    }
    setBusy(true);
    const res =
      mode === "start"
        ? await startSprint({ sprintId: sprint.id, name, goal, startDate: fromDayInput(start).toISOString(), endDate: fromDayInput(end, true).toISOString() })
        : await updateSprint({
            sprintId: sprint.id,
            name,
            goal,
            ...(datesKnown ? { startDate: fromDayInput(start).toISOString(), endDate: fromDayInput(end, true).toISOString() } : {}),
          });
    setBusy(false);
    if (!res.success) {
      setError(res.error);
      return;
    }
    toast.success(mode === "start" ? `${name} started` : "Sprint saved");
    onClose();
    router.refresh();
  };

  return (
    <Dialog
      title={mode === "start" ? `Start ${sprint.name}` : `Edit ${sprint.name}`}
      description={mode === "start" ? `${issueCount ?? 0} issue${issueCount === 1 ? "" : "s"} will be in this sprint.` : undefined}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="sprint-form" loading={busy}>
            {mode === "start" ? "Start sprint" : "Save"}
          </Button>
        </>
      }
    >
      <form id="sprint-form" onSubmit={submit} className="space-y-4">
        <Field label="Sprint name">
          <Input id="sprint-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
        </Field>
        {datesKnown && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start date">
              <Input id="sprint-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} required />
            </Field>
            <Field label="End date" hint={mode === "start" ? `Board default: ${sprintLengthDays} days` : undefined}>
              <Input id="sprint-end" type="date" value={end} onChange={(e) => setEnd(e.target.value)} required />
            </Field>
          </div>
        )}
        <Field label="Sprint goal" hint="Optional. What the team wants to achieve.">
          <Textarea id="sprint-goal" value={goal} onChange={(e) => setGoal(e.target.value)} maxLength={500} rows={3} />
        </Field>
        {error && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  );
}

export function CompleteSprintDialog({ sprint, onClose }: { sprint: { id: string; name: string }; onClose: () => void }) {
  const router = useRouter();
  const [preview, setPreview] = useState<{ done: number; open: number; futureSprints: { id: string; name: string }[] } | null>(null);
  const [moveTo, setMoveTo] = useState("backlog");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    sprintCompletionPreview({ sprintId: sprint.id }).then((r) => (r.success ? setPreview(r.data) : setError(r.error)));
  }, [sprint.id]);

  const submit = async () => {
    setBusy(true);
    setError(null);
    const res = await completeSprint({ sprintId: sprint.id, moveTo });
    setBusy(false);
    if (!res.success) {
      setError(res.error);
      return;
    }
    const { moved, movedTo } = res.data;
    toast.success(`${sprint.name} completed`, {
      description: moved ? `${moved} unfinished issue${moved === 1 ? "" : "s"} moved to ${movedTo?.name ?? "the backlog"}.` : "Every issue was done.",
    });
    onClose();
    router.refresh();
  };

  return (
    <Dialog
      title={`Complete ${sprint.name}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={submit} loading={busy} disabled={!preview}>
            Complete sprint
          </Button>
        </>
      }
    >
      {!preview && !error ? (
        <div className="py-6 flex justify-center">
          <Spinner />
        </div>
      ) : preview ? (
        <div className="space-y-4">
          <p className="text-sm text-foreground">
            <strong className="font-semibold tabular-nums">{preview.done}</strong> issue{preview.done === 1 ? " was" : "s were"} done and stay
            {preview.done === 1 ? "s" : ""} in this sprint&apos;s history.{" "}
            {preview.open > 0 ? (
              <>
                <strong className="font-semibold tabular-nums">{preview.open}</strong> {preview.open === 1 ? "isn't" : "aren't"} finished.
              </>
            ) : (
              "Nothing is left over."
            )}
          </p>
          {preview.open > 0 && (
            <Field label="Move unfinished issues to">
              <Select id="complete-move-to" value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
                <option value="backlog">Backlog</option>
                {preview.futureSprints.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
                <option value="new">New sprint</option>
              </Select>
            </Field>
          )}
        </div>
      ) : null}
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </Dialog>
  );
}
