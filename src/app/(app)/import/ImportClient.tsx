"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, CheckCircle2, FileUp, Info, Upload } from "lucide-react";
import { Badge, Button, buttonStyles, Card, CardHeader, Field, Progress, Segmented, Select } from "@/components/ui";
import { ImportFileError, parseImportFile, type ImportSource, type ParsedImport } from "@/lib/import/parse";
import { guessColumn, guessMember, type ImportMember } from "@/lib/import/mapping";
import { finishImport, importIssuesBatch, type ImportBatchIssue, type ImportTarget } from "@/server/actions/import.actions";

const BATCH = 50;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const MAX_FILE = 20 * 1024 * 1024;

const HOW: Record<ImportSource, { title: string; steps: string[]; accept: string }> = {
  jira: {
    title: "From Jira",
    accept: ".csv,text/csv",
    steps: [
      "In Jira, open Filters → View all issues and search for the issues to move (for example project = WEB).",
      "Choose Export → Export CSV (all fields), with comma as the delimiter.",
      "Pick that file here. Epics, stories, tasks, bugs and sub-tasks keep their hierarchy; comments, labels, due dates and story points come along.",
    ],
  },
  trello: {
    title: "From Trello",
    accept: ".json,application/json",
    steps: [
      "On the Trello board, open the board menu → Print, export and share → Export as JSON.",
      "Save the file, then pick it here.",
      "Each list becomes a status you map to a column. Members, labels, due dates, checklists and comments come along; archived cards are left out.",
    ],
  },
};

type Phase = { step: "pick" } | { step: "map"; parsed: ParsedImport; fileName: string } | { step: "run"; parsed: ParsedImport; done: number; created: number; skipped: number } | { step: "done"; created: number; skipped: number; boardId: string };

/**
 * Import from Jira or Trello: pick a file (read here, in the browser), choose the board, map
 * statuses to its columns and people to members, then import in batches of 50.
 */
export function ImportClient({ boards, members, initialBoardId }: { boards: ImportTarget[]; members: ImportMember[]; initialBoardId: string | null }) {
  const [source, setSource] = useState<ImportSource>("jira");
  const [phase, setPhase] = useState<Phase>({ step: "pick" });
  const [boardId, setBoardId] = useState(initialBoardId ?? boards[0]?.id ?? "");
  const [statusMap, setStatusMap] = useState<Record<string, string>>({});
  const [peopleMap, setPeopleMap] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const board = boards.find((b) => b.id === boardId) ?? null;

  const guessStatuses = (parsed: ParsedImport, target: ImportTarget | null) => {
    const m: Record<string, string> = {};
    for (const s of parsed.statuses) m[s.name] = (target && guessColumn(s, target.columns)) ?? "";
    setStatusMap(m);
  };

  const readFile = async (file: File) => {
    setError(null);
    if (file.size > MAX_FILE) return setError("That file is over 20 MB. Export fewer issues at a time.");
    try {
      const parsed = parseImportFile(file.name, await file.text());
      if (parsed.source !== source) setSource(parsed.source);
      guessStatuses(parsed, board);
      const people: Record<string, string> = {};
      for (const p of parsed.people) people[p.name] = guessMember(p.name, members) ?? "";
      setPeopleMap(people);
      setPhase({ step: "map", parsed, fileName: file.name });
    } catch (e) {
      setError(e instanceof ImportFileError ? e.message : "Couldn't read that file. Is it a Jira CSV or Trello JSON export?");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const run = async (parsed: ParsedImport) => {
    if (!board) return;
    const unmapped = parsed.statuses.filter((s) => !statusMap[s.name]);
    if (unmapped.length) return setError(`Choose a column for: ${unmapped.map((s) => s.name).join(", ")}`);
    setError(null);
    const rows: ImportBatchIssue[] = parsed.issues.map((i) => ({
      ref: i.ref,
      title: i.title,
      description: i.description,
      type: i.type,
      priority: i.priority,
      columnId: statusMap[i.status]!,
      assigneeId: (i.assignee && peopleMap[i.assignee]) || null,
      labels: i.labels.slice(0, 20),
      dueDate: i.dueDate,
      storyPoints: i.storyPoints,
      parentRef: i.parentRef,
      comments: i.comments.slice(0, 200),
      createdAt: i.createdAt,
      resolvedAt: i.resolvedAt,
    }));
    let created = 0;
    let skipped = 0;
    setPhase({ step: "run", parsed, done: 0, created, skipped });
    for (let at = 0; at < rows.length; at += BATCH) {
      const res = await importIssuesBatch({ boardId: board.id, source: parsed.source, issues: rows.slice(at, at + BATCH) }).catch(() => ({
        success: false as const,
        error: "Couldn't reach IFlow. Check your connection, then import the same file again: what's already in is skipped.",
      }));
      if (!res.success) {
        setError(res.error);
        if (created > 0) await finishImport({ boardId: board.id, source: parsed.source, created, skipped }).catch(() => undefined);
        setPhase({ step: "map", parsed, fileName: "" });
        toast.error(created ? `Stopped after ${created} issues` : "Import failed");
        return;
      }
      created += res.data.created;
      skipped += res.data.skipped;
      setPhase({ step: "run", parsed, done: Math.min(rows.length, at + BATCH), created, skipped });
    }
    await finishImport({ boardId: board.id, source: parsed.source, created, skipped }).catch(() => undefined);
    setPhase({ step: "done", created, skipped, boardId: board.id });
  };

  return (
    <div className="w-full px-4 sm:px-6 lg:px-10 py-6 max-w-4xl mx-auto space-y-5 animate-fade-in">
      <div>
        <Link href={initialBoardId ? `/board/${initialBoardId}` : "/admin"} className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft size={13} /> {initialBoardId ? "Board" : "Admin"}
        </Link>
        <h1 className="page-title mt-2">Import issues</h1>
        <p className="text-sm text-muted-foreground mt-1">Bring your work over from Jira or Trello. Importing the same file twice skips what&apos;s already in.</p>
      </div>

      {boards.length === 0 ? (
        <Card className="p-6 text-sm text-muted-foreground">There&apos;s no board you can import into yet. Create a board first.</Card>
      ) : phase.step === "pick" ? (
        <Card>
          <CardHeader title="1. Choose the file" icon={<FileUp size={16} />} />
          <div className="p-4 space-y-4">
            <Segmented
              aria-label="Import from"
              value={source}
              onChange={(v) => setSource(v)}
              options={[
                { value: "jira", label: "Jira" },
                { value: "trello", label: "Trello" },
              ]}
            />
            <ol className="list-decimal pl-5 space-y-1.5 text-sm text-foreground/90">
              {HOW[source].steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
            <input ref={fileRef} type="file" accept={HOW[source].accept} className="sr-only" id="import-file" onChange={(e) => e.target.files?.[0] && readFile(e.target.files[0])} />
            <label htmlFor="import-file" className={buttonStyles("primary", "md", "cursor-pointer")}>
              <Upload size={15} /> Choose {source === "jira" ? "CSV" : "JSON"} file
            </label>
            <p className="text-xs text-muted-foreground">The file is read in your browser. Only the issues you import are sent to IFlow.</p>
            {error && (
              <p className="text-sm text-danger" role="alert">
                {error}
              </p>
            )}
          </div>
        </Card>
      ) : phase.step === "map" ? (
        <MapStep
          phase={phase}
          boards={boards}
          board={board}
          members={members}
          statusMap={statusMap}
          peopleMap={peopleMap}
          error={error}
          onBoard={(id) => {
            setBoardId(id);
            guessStatuses(phase.parsed, boards.find((b) => b.id === id) ?? null);
          }}
          onStatus={(name, col) => setStatusMap((m) => ({ ...m, [name]: col }))}
          onPerson={(name, id) => setPeopleMap((m) => ({ ...m, [name]: id }))}
          onBack={() => {
            setError(null);
            setPhase({ step: "pick" });
          }}
          onImport={() => run(phase.parsed)}
        />
      ) : phase.step === "run" ? (
        <Card className="p-6 space-y-3">
          <p className="text-sm font-medium">
            Importing {phase.done} of {phase.parsed.issues.length}…
          </p>
          <Progress value={(phase.done / phase.parsed.issues.length) * 100} />
          <p className="text-xs text-muted-foreground">Keep this page open until it finishes.</p>
        </Card>
      ) : (
        <Card className="p-6 space-y-3">
          <p className="flex items-center gap-2 text-base font-semibold">
            <CheckCircle2 size={18} className="text-emerald-500" /> Import finished
          </p>
          <p className="text-sm text-muted-foreground">
            {phase.created} issue{phase.created === 1 ? "" : "s"} imported
            {phase.skipped ? `, ${phase.skipped} skipped because they were already imported` : ""}.
          </p>
          <div className="flex gap-2">
            <Link href={`/board/${phase.boardId}`} className={buttonStyles("primary", "sm")}>
              Open the board <ArrowRight size={14} />
            </Link>
            <Button size="sm" variant="secondary" onClick={() => setPhase({ step: "pick" })}>
              Import another file
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}

function MapStep({
  phase,
  boards,
  board,
  members,
  statusMap,
  peopleMap,
  error,
  onBoard,
  onStatus,
  onPerson,
  onBack,
  onImport,
}: {
  phase: { parsed: ParsedImport; fileName: string };
  boards: ImportTarget[];
  board: ImportTarget | null;
  members: ImportMember[];
  statusMap: Record<string, string>;
  peopleMap: Record<string, string>;
  error: string | null;
  onBoard: (id: string) => void;
  onStatus: (name: string, columnId: string) => void;
  onPerson: (name: string, userId: string) => void;
  onBack: () => void;
  onImport: () => void;
}) {
  const { parsed } = phase;
  const projects = useMemo(() => [...new Set(boards.map((b) => b.projectName))], [boards]);
  const counts = useMemo(() => {
    const c = { epics: 0, subtasks: 0, comments: 0 };
    for (const i of parsed.issues) {
      if (i.type === "EPIC") c.epics++;
      if (i.type === "SUBTASK") c.subtasks++;
      c.comments += i.comments.length;
    }
    return c;
  }, [parsed]);
  const sourceName = parsed.source === "jira" ? "Jira" : "Trello";

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader title={`2. Check what's in it`} description={phase.fileName || undefined} icon={<Info size={16} />} />
        <div className="p-4 space-y-3 text-sm">
          <p>
            <strong>{parsed.issues.length}</strong> {parsed.source === "jira" ? "issues" : "cards"} from {sourceName}
            {parsed.name ? ` (${parsed.name})` : ""}
            {counts.epics ? `, ${plural(counts.epics, "epic")}` : ""}
            {counts.subtasks ? `, ${plural(counts.subtasks, "sub-task")}` : ""}
            {counts.comments ? `, ${plural(counts.comments, "comment")}` : ""}.
          </p>
          {parsed.notes.length > 0 && (
            <ul className="list-disc pl-5 text-xs text-muted-foreground space-y-1">
              {parsed.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
          <ul className="divide-y divide-surface-border rounded-lg border border-surface-border text-xs">
            {parsed.issues.slice(0, 5).map((i) => (
              <li key={i.ref} className="flex items-center gap-2 px-3 py-1.5 min-w-0">
                {i.label && <span className="font-mono text-muted-foreground shrink-0">{i.label}</span>}
                <span className="truncate">{i.title}</span>
                <Badge tone="neutral" className="ml-auto shrink-0">
                  {i.status}
                </Badge>
              </li>
            ))}
            {parsed.issues.length > 5 && <li className="px-3 py-1.5 text-muted-foreground">and {parsed.issues.length - 5} more</li>}
          </ul>
        </div>
      </Card>

      <Card>
        <CardHeader title="3. Choose where they go" />
        <div className="p-4 space-y-4">
          <Field label="Board">
            <Select value={board?.id ?? ""} onChange={(e) => onBoard(e.target.value)}>
              {projects.map((p) => (
                <optgroup key={p} label={p}>
                  {boards
                    .filter((b) => b.projectName === p)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.key})
                      </option>
                    ))}
                </optgroup>
              ))}
            </Select>
          </Field>
          {board?.type === "SCRUM" && <p className="text-xs text-muted-foreground">On a Scrum board, imported issues go to the backlog; plan them into sprints after.</p>}
          {board && (
            <div>
              <h3 className="text-xs font-semibold text-muted-foreground mb-2">{parsed.source === "jira" ? "Statuses" : "Lists"} → columns</h3>
              <div className="space-y-2">
                {parsed.statuses.map((s) => (
                  <div key={s.name} className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-sm">
                    <span className="truncate">
                      {s.name} <span className="text-xs text-muted-foreground">({s.count})</span>
                    </span>
                    <ArrowRight size={14} className="text-muted-foreground" />
                    <Select aria-label={`Column for ${s.name}`} value={statusMap[s.name] ?? ""} onChange={(e) => onStatus(s.name, e.target.value)}>
                      <option value="">Choose a column…</option>
                      {board.columns.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                ))}
              </div>
            </div>
          )}
          {parsed.people.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-muted-foreground mb-2">People → members</h3>
              <div className="space-y-2">
                {parsed.people.map((p) => (
                  <div key={p.name} className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-sm">
                    <span className="truncate">
                      {p.name} <span className="text-xs text-muted-foreground">({p.count})</span>
                    </span>
                    <ArrowRight size={14} className="text-muted-foreground" />
                    <Select aria-label={`Member for ${p.name}`} value={peopleMap[p.name] ?? ""} onChange={(e) => onPerson(p.name, e.target.value)}>
                      <option value="">Leave unassigned</option>
                      {members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.displayName}
                          {m.email ? ` (${m.email})` : ""}
                        </option>
                      ))}
                    </Select>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">Invite missing people first if you want issues assigned to them. Comments keep their original author&apos;s name in the text.</p>
            </div>
          )}
        </div>
      </Card>

      {error && (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      )}
      <div className="flex items-center gap-2">
        <Button variant="secondary" onClick={onBack}>
          Back
        </Button>
        <Button variant="primary" onClick={onImport} disabled={!board}>
          Import {parsed.issues.length} {parsed.source === "jira" ? "issues" : "cards"}
        </Button>
      </div>
    </div>
  );
}
