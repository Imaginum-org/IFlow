"use client";

/**
 * Issue panel pieces from the "Jira basics" set: the flag banner, attachments, the start date,
 * time tracking with "Log work", and the release an issue ships in. Each saves on its own and
 * tells the panel what changed.
 */
import { useRef, useState } from "react";
import { AlertTriangle, ChevronDown, Download, File as FileIcon, FileText, Flag, Loader2, Paperclip, Plus, Rocket, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button, Dialog, Field, Input, Textarea, useConfirm } from "@/components/ui";
import { RelativeTime } from "@/components/shared";
import { addAttachment, deleteAttachment, getAttachmentUploadSignature, type AttachmentRow } from "@/server/actions/attachment.actions";
import { deleteWorkLog, logWork, setFixVersion, setStartDate, setTimeEstimate } from "@/server/actions/planning.actions";
import { attachmentProblem, formatBytes, resourceTypeFor } from "@/lib/attachments";
import { formatDuration, parseDuration, timeTracking } from "@/lib/time-tracking";
import { cn } from "@/lib/utils";

type Role = "ADMIN" | "MANAGER" | "MEMBER";

// ── Flag ─────────────────────────────────────────────────────────────────────────────────────

export function FlagBanner({ onUnflag, canEdit }: { onUnflag: () => void; canEdit: boolean }) {
  return (
    <div className="flex items-center gap-2.5 -mb-4 px-3 py-2 rounded-lg bg-amber-500/12 text-sm text-amber-800 dark:text-amber-300">
      <Flag size={14} className="fill-current shrink-0" />
      <span className="flex-1">Flagged: this issue is blocked or needs attention.</span>
      {canEdit && (
        <button type="button" onClick={onUnflag} className="text-xs font-semibold underline-offset-2 hover:underline">
          Remove flag
        </button>
      )}
    </div>
  );
}

// ── Attachments ──────────────────────────────────────────────────────────────────────────────

const isImage = (a: { resourceType: string; contentType: string | null }) => a.resourceType === "image" || !!a.contentType?.startsWith("image/");
/** A small preview from Cloudinary (images only). */
const thumb = (url: string) => url.replace("/image/upload/", "/image/upload/c_fill,w_240,h_160,q_auto,f_auto/");

async function uploadToCloudinary(file: File, ticketId: string): Promise<AttachmentRow> {
  const problem = attachmentProblem(file);
  if (problem) throw new Error(problem);
  const sig = await getAttachmentUploadSignature({ ticketId });
  if (!sig.success) throw new Error(sig.error);
  const { cloudName, apiKey, timestamp, signature, folder, allowedFormats } = sig.data;
  const body = new FormData();
  body.append("file", file);
  body.append("api_key", apiKey);
  body.append("timestamp", String(timestamp));
  body.append("signature", signature);
  body.append("folder", folder);
  body.append("allowed_formats", allowedFormats);
  const type = resourceTypeFor(file.name);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/${type}/upload`, { method: "POST", body });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.secure_url) throw new Error(json?.error?.message ? `${file.name}: ${json.error.message}` : `${file.name} didn't upload. Try again.`);
  const saved = await addAttachment({
    ticketId,
    name: file.name.slice(0, 200),
    url: json.secure_url,
    publicId: json.public_id,
    resourceType: json.resource_type,
    bytes: json.bytes ?? file.size,
    contentType: file.type || null,
  });
  if (!saved.success) throw new Error(saved.error);
  return saved.data;
}

export function AttachmentsSection({
  ticketId,
  attachments,
  canEdit,
  currentUserId,
  currentUserRole,
  onChange,
}: {
  ticketId: string;
  attachments: AttachmentRow[];
  canEdit: boolean;
  currentUserId: string;
  currentUserRole: Role;
  onChange: (next: AttachmentRow[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<string[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const { confirm, dialog } = useConfirm();
  const listRef = useRef(attachments);
  listRef.current = attachments;

  const upload = async (files: File[]) => {
    for (const file of files) {
      setUploading((u) => [...u, file.name]);
      try {
        const row = await uploadToCloudinary(file, ticketId);
        onChange([...listRef.current, row]);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : `${file.name} didn't upload`);
      } finally {
        setUploading((u) => u.filter((n, i) => i !== u.indexOf(file.name)));
      }
    }
  };

  const remove = async (a: AttachmentRow) => {
    const ok = await confirm({ title: `Remove ${a.name}?`, description: "The file is deleted for everyone. This can't be undone.", confirmLabel: "Remove", danger: true });
    if (!ok) return;
    const before = listRef.current;
    onChange(before.filter((x) => x.id !== a.id));
    const res = await deleteAttachment({ attachmentId: a.id });
    if (!res.success) {
      onChange(before);
      toast.error(res.error);
    }
  };

  if (!canEdit && attachments.length === 0) return null;
  return (
    <section
      onDragOver={(e) => {
        if (!canEdit || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        if (!canEdit) return;
        e.preventDefault();
        setDragOver(false);
        upload(Array.from(e.dataTransfer.files));
      }}
      className={cn("rounded-xl transition-colors", dragOver && "bg-primary/[0.06] ring-1 ring-primary/40")}
    >
      {dialog}
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
          Attachments
          {attachments.length > 0 && <span className="text-xs font-normal text-muted-foreground tabular-nums">{attachments.length}</span>}
        </h2>
        {canEdit && (
          <button type="button" onClick={() => inputRef.current?.click()} className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
            <Plus size={13} /> Add file
          </button>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          upload(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      {attachments.length === 0 && uploading.length === 0 ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="w-full h-14 rounded-lg border border-dashed border-foreground/15 text-sm text-muted-foreground hover:text-foreground hover:border-foreground/30 flex items-center justify-center gap-2 transition-colors"
        >
          <Paperclip size={14} /> Drop files here or browse (up to 10 MB each)
        </button>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5">
          {attachments.map((a) => (
            <li key={a.id} className="group relative rounded-lg bg-surface-base overflow-hidden shadow-raised">
              <a href={a.url} target="_blank" rel="noopener noreferrer" className="block focus-visible:outline-none focus-visible:shadow-focus" title={`Open ${a.name}`}>
                {isImage(a) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={thumb(a.url)} alt={a.name} className="w-full h-24 object-cover bg-foreground/5" loading="lazy" />
                ) : (
                  <span className="w-full h-24 flex items-center justify-center bg-foreground/[0.04] text-muted-foreground">
                    {/pdf|doc|txt|md|rtf|odt/.test(a.name.toLowerCase()) ? <FileText size={28} /> : <FileIcon size={28} />}
                  </span>
                )}
                <span className="block px-2.5 py-1.5">
                  <span className="block text-xs font-medium text-foreground truncate">{a.name}</span>
                  <span className="block text-2xs text-muted-foreground truncate">
                    {formatBytes(a.bytes)} · <RelativeTime date={a.createdAt} />
                  </span>
                </span>
              </a>
              <span className="absolute top-1.5 right-1.5 flex gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                <a href={a.url} download={a.name} target="_blank" rel="noopener noreferrer" className="w-7 h-7 rounded-md bg-surface-elevated/95 shadow-raised flex items-center justify-center text-muted-foreground hover:text-foreground" aria-label={`Download ${a.name}`}>
                  <Download size={13} />
                </a>
                {canEdit && (a.uploader.id === currentUserId || currentUserRole !== "MEMBER") && (
                  <button type="button" onClick={() => remove(a)} className="w-7 h-7 rounded-md bg-surface-elevated/95 shadow-raised flex items-center justify-center text-muted-foreground hover:text-danger" aria-label={`Remove ${a.name}`}>
                    <Trash2 size={13} />
                  </button>
                )}
              </span>
            </li>
          ))}
          {uploading.map((name, i) => (
            <li key={`${name}-${i}`} className="rounded-lg bg-surface-base shadow-raised h-[136px] flex flex-col items-center justify-center gap-2 px-2 text-xs text-muted-foreground">
              <Loader2 size={16} className="animate-spin" />
              <span className="truncate max-w-full">{name}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ── Start date ───────────────────────────────────────────────────────────────────────────────

const toDateInput = (d: Date | string | null) => {
  if (!d) return "";
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};

export function StartDateField({ ticketId, value, canEdit, onChange }: { ticketId: string; value: Date | string | null; canEdit: boolean; onChange: (d: Date | null) => void }) {
  return (
    <div>
      <h2 className="text-xs text-muted-foreground mb-2">Start date</h2>
      <input
        type="date"
        value={toDateInput(value)}
        disabled={!canEdit}
        onChange={async (e) => {
          const val = e.target.value;
          // Noon local time, as the due date: immune to time-zone day shifts.
          const next = val ? new Date(`${val}T12:00:00`) : null;
          const before = value ? new Date(value) : null;
          onChange(next);
          const res = await setStartDate({ ticketId, startDate: next?.toISOString() ?? null });
          if (!res.success) {
            onChange(before);
            toast.error(res.error);
          }
        }}
        className="w-full h-8 px-2.5 rounded-md text-sm text-foreground bg-surface-elevated border border-surface-border outline-none focus:border-primary/60 disabled:opacity-60"
        aria-label="Start date"
      />
    </div>
  );
}

// ── Release ──────────────────────────────────────────────────────────────────────────────────

export type PanelVersion = { id: string; name: string; status: string };

export function ReleaseField({
  ticketId,
  value,
  versions,
  canEdit,
  onChange,
}: {
  ticketId: string;
  value: PanelVersion | null;
  versions: PanelVersion[];
  canEdit: boolean;
  onChange: (v: PanelVersion | null) => void;
}) {
  if (!canEdit && !value) return null;
  return (
    <div className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-2">
      <span className="text-xs text-muted-foreground">Release</span>
      <span className="relative flex items-center">
        <Rocket size={13} className="absolute left-2 pointer-events-none text-muted-foreground" />
        <select
          value={value?.id ?? ""}
          disabled={!canEdit}
          onChange={async (e) => {
            const id = e.target.value || null;
            const before = value;
            const next = id ? versions.find((v) => v.id === id) ?? null : null;
            onChange(next);
            const res = await setFixVersion({ ticketId, versionId: id });
            if (!res.success) {
              onChange(before);
              toast.error(res.error);
            }
          }}
          className="w-full appearance-none h-8 pl-7 pr-7 rounded-md text-sm text-foreground bg-transparent hover:bg-surface-hover border border-transparent hover:border-surface-border outline-none cursor-pointer transition-colors focus-visible:border-primary/60 disabled:cursor-default"
          aria-label="Release"
        >
          <option value="" style={{ background: "hsl(var(--surface-elevated))" }}>
            {versions.length ? "None" : "No releases yet"}
          </option>
          {/* The current release, even if it was archived since. */}
          {value && !versions.some((v) => v.id === value.id) && (
            <option value={value.id} style={{ background: "hsl(var(--surface-elevated))" }}>
              {value.name}
            </option>
          )}
          {versions.map((v) => (
            <option key={v.id} value={v.id} style={{ background: "hsl(var(--surface-elevated))" }}>
              {v.name}
              {v.status === "RELEASED" ? " (released)" : ""}
            </option>
          ))}
        </select>
        <ChevronDown size={13} className="absolute right-2 pointer-events-none text-muted-foreground" />
      </span>
    </div>
  );
}

// ── Time tracking ────────────────────────────────────────────────────────────────────────────

export type PanelWorkLog = { id: string; minutes: number; startedAt: Date | string; note: string | null; user: { id: string; displayName: string; avatarColor: string } };

export function TimeTrackingField({
  ticketId,
  estimate,
  remaining,
  spent,
  workLogs,
  canEdit,
  currentUserId,
  currentUserRole,
  onChange,
}: {
  ticketId: string;
  estimate: number | null;
  remaining: number | null;
  spent: number;
  workLogs: PanelWorkLog[];
  canEdit: boolean;
  currentUserId: string;
  currentUserRole: Role;
  onChange: (next: { estimate?: number | null; remaining?: number | null; spent?: number; workLogs?: PanelWorkLog[] }) => void;
}) {
  const [logging, setLogging] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [estimateText, setEstimateText] = useState(estimate !== null ? formatDuration(estimate) : "");
  const t = timeTracking({ estimate, remaining, spent });

  const saveEstimate = async () => {
    const text = estimateText.trim();
    const minutes = text ? parseDuration(text) : null;
    if (text && minutes === null) {
      toast.error('Write it like "3h 30m", "2d" or "1w"');
      setEstimateText(estimate !== null ? formatDuration(estimate) : "");
      return;
    }
    if (minutes === estimate) return;
    const res = await setTimeEstimate({ ticketId, estimateMinutes: minutes });
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    onChange({ estimate: res.data.estimateMinutes, remaining: res.data.remainingMinutes });
    setEstimateText(minutes !== null ? formatDuration(minutes) : "");
  };

  return (
    <div>
      <h2 className="text-xs text-muted-foreground mb-2 flex items-center justify-between">
        Time tracking
        {canEdit && (
          <button type="button" onClick={() => setLogging(true)} className="text-xs font-medium text-primary hover:underline">
            Log work
          </button>
        )}
      </h2>
      <button type="button" onClick={() => setShowLogs((s) => !s)} className="w-full text-left group" aria-expanded={showLogs} disabled={workLogs.length === 0}>
        <span className="block h-2 rounded-full bg-foreground/[0.08] overflow-hidden">
          <span className={cn("block h-full rounded-full transition-[width] duration-500", t.over ? "bg-amber-500" : "bg-primary")} style={{ width: `${t.spentPct}%` }} />
        </span>
        <span className="mt-1.5 flex justify-between text-xs text-muted-foreground tabular-nums">
          <span>{spent > 0 ? `${formatDuration(spent)} logged` : "No time logged"}</span>
          <span>{t.remaining !== null ? `${formatDuration(t.remaining)} remaining` : ""}</span>
        </span>
      </button>
      <label className="mt-2 grid grid-cols-[72px_minmax(0,1fr)] items-center gap-2">
        <span className="text-xs text-muted-foreground">Estimate</span>
        <input
          value={estimateText}
          disabled={!canEdit}
          onChange={(e) => setEstimateText(e.target.value)}
          onBlur={saveEstimate}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          }}
          placeholder="e.g. 2d 4h"
          className="h-8 px-2 rounded-md text-sm text-foreground bg-transparent hover:bg-surface-hover border border-transparent hover:border-surface-border outline-none focus:border-primary/60 focus:bg-surface-elevated placeholder:text-tertiary"
          aria-label="Original estimate"
        />
      </label>
      {showLogs && workLogs.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {workLogs.map((w) => (
            <li key={w.id} className="group flex items-start gap-2 text-xs">
              <span className="font-medium text-foreground tabular-nums w-12 shrink-0">{formatDuration(w.minutes)}</span>
              <span className="flex-1 min-w-0 text-muted-foreground">
                {w.user.displayName} · <RelativeTime date={w.startedAt} />
                {w.note && <span className="block text-foreground/80 break-words">{w.note}</span>}
              </span>
              {canEdit && (w.user.id === currentUserId || currentUserRole === "ADMIN") && (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await deleteWorkLog({ workLogId: w.id });
                    if (!res.success) return toast.error(res.error);
                    onChange({ spent: res.data.spentMinutes, workLogs: workLogs.filter((x) => x.id !== w.id) });
                  }}
                  className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 text-muted-foreground hover:text-danger"
                  aria-label="Remove this work log"
                >
                  <X size={12} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {logging && (
        <LogWorkDialog
          ticketId={ticketId}
          remaining={t.remaining}
          onClose={() => setLogging(false)}
          onLogged={(r, log) => {
            setLogging(false);
            onChange({ spent: r.spentMinutes, remaining: r.remainingMinutes, workLogs: [log, ...workLogs] });
            toast.success(`Logged ${formatDuration(log.minutes)}`);
          }}
          currentUserId={currentUserId}
        />
      )}
    </div>
  );
}

function LogWorkDialog({
  ticketId,
  remaining,
  onClose,
  onLogged,
  currentUserId,
}: {
  ticketId: string;
  remaining: number | null;
  onClose: () => void;
  onLogged: (r: { spentMinutes: number; remainingMinutes: number | null }, log: PanelWorkLog) => void;
  currentUserId: string;
}) {
  const [spentText, setSpentText] = useState("");
  const [remainingText, setRemainingText] = useState("");
  const [day, setDay] = useState(() => toDateInput(new Date()));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const minutes = parseDuration(spentText);
  const autoRemaining = remaining !== null && minutes !== null ? Math.max(0, remaining - minutes) : null;

  const submit = async () => {
    if (minutes === null || minutes === 0) return setError('Write the time like "2h", "45m" or "1d 2h"');
    let remainingMinutes: number | null | undefined = undefined;
    if (remainingText.trim()) {
      const r = parseDuration(remainingText);
      if (r === null) return setError('Write the remaining time like "3h" or "0m"');
      remainingMinutes = r;
    }
    setBusy(true);
    setError(null);
    const startedAt = new Date(`${day}T12:00:00`);
    const res = await logWork({ ticketId, minutes, startedAt: startedAt.toISOString(), note: note.trim() || undefined, remainingMinutes }).catch(() => null);
    setBusy(false);
    if (!res?.success) return setError(res && !res.success ? res.error : "Couldn't log the work. Try again.");
    onLogged(
      { spentMinutes: res.data.spentMinutes, remainingMinutes: res.data.remainingMinutes },
      { id: res.data.id, minutes, startedAt, note: note.trim() || null, user: { id: currentUserId, displayName: "You", avatarColor: "#5B5FEF" } }
    );
  };

  return (
    <Dialog
      title="Log work"
      description='Time uses Jira notation: 30m, 2h, 1d (8 hours), 1w (5 days).'
      onClose={onClose}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} loading={busy}>
            Log work
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Time spent" htmlFor="log-spent">
            <Input id="log-spent" value={spentText} onChange={(e) => setSpentText(e.target.value)} placeholder="2h 30m" autoFocus />
          </Field>
          <Field label="Time remaining" htmlFor="log-remaining" hint={autoRemaining !== null && !remainingText ? `Will be ${formatDuration(autoRemaining)}` : undefined}>
            <Input id="log-remaining" value={remainingText} onChange={(e) => setRemainingText(e.target.value)} placeholder={remaining !== null ? "Worked out" : "Optional"} />
          </Field>
        </div>
        <Field label="Day" htmlFor="log-day">
          <Input id="log-day" type="date" value={day} max={toDateInput(new Date())} onChange={(e) => setDay(e.target.value)} />
        </Field>
        <Field label="What did you work on?" htmlFor="log-note">
          <Textarea id="log-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} placeholder="Optional" />
        </Field>
        {error && (
          <p className="flex items-center gap-1.5 text-sm text-danger">
            <AlertTriangle size={14} /> {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
