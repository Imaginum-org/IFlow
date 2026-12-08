"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Copy, Mail } from "lucide-react";
import { toast } from "sonner";
import { createInvitations, type CreatedInvite, type SkippedInvite } from "@/server/actions/invite.actions";
import { Button, Dialog, Field, Select, Textarea } from "@/components/ui";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseEmails(raw: string): { valid: string[]; invalid: string[] } {
  const parts = raw
    .split(/[\s,;]+/)
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  const unique = Array.from(new Set(parts));
  return { valid: unique.filter((e) => EMAIL_RE.test(e)), invalid: unique.filter((e) => !EMAIL_RE.test(e)) };
}

export function InviteModal({ onClose, seatsFree }: { onClose: () => void; seatsFree: number | null }) {
  const [raw, setRaw] = useState("");
  const [role, setRole] = useState<"MEMBER" | "MANAGER" | "ADMIN">("MEMBER");
  const [department, setDepartment] = useState<"DEV" | "DESIGN" | "MARKETING" | "GENERAL">("GENERAL");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ invited: CreatedInvite[]; skipped: SkippedInvite[] } | null>(null);
  const { valid, invalid } = useMemo(() => parseEmails(raw), [raw]);

  const submit = async () => {
    setError(null);
    if (invalid.length) return setError(`Check these addresses: ${invalid.slice(0, 3).join(", ")}${invalid.length > 3 ? "…" : ""}`);
    if (!valid.length) return setError("Add at least one email.");
    setBusy(true);
    const res = await createInvitations({ emails: valid, role, department });
    setBusy(false);
    if (!res.success) return setError(res.error);
    setResult(res.data);
  };

  if (result) {
    const anyEmailed = result.invited.some((i) => i.emailed);
    return (
      <Dialog size="md" title="Invites ready" onClose={onClose} footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
              <CheckCircle2 size={18} />
            </div>
            <p className="text-[13px] text-muted-foreground leading-relaxed pt-0.5">
              {anyEmailed
                ? "We emailed each person their link. You can also copy a link and send it yourself. Links work for 7 days."
                : "Copy each link and send it to the person (email isn't set up yet, or your own email isn't confirmed). Links work for 7 days."}
            </p>
          </div>
          {result.invited.length > 0 && (
            <ul className="rounded-xl border border-surface-border divide-y divide-surface-border">
              {result.invited.map((i) => (
                <li key={i.email} className="flex items-center gap-3 px-3.5 py-2.5 text-[13px]">
                  {i.emailed && <Mail size={14} className="text-muted-foreground shrink-0" aria-label="Emailed" />}
                  <span className="truncate flex-1">{i.email}</span>
                  <Button
                    size="sm"
                    onClick={() => {
                      navigator.clipboard?.writeText(i.link);
                      toast.success("Invite link copied");
                    }}
                  >
                    <Copy size={13} /> Copy link
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {result.skipped.length > 0 && (
            <div className="text-[12.5px] text-muted-foreground">
              Skipped:{" "}
              {result.skipped.map((s) => (
                <span key={s.email} className="mr-2">
                  {s.email} ({s.reason.toLowerCase()})
                </span>
              ))}
            </div>
          )}
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      size="md"
      title="Invite people"
      description="They'll get a link to create their account and join this workspace."
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} onClick={submit} disabled={!valid.length}>
            {valid.length > 1 ? `Invite ${valid.length} people` : "Send invite"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field
          label="Emails"
          hint={
            seatsFree === null
              ? "Separate with commas or new lines. Up to 50 at a time."
              : `Separate with commas or new lines. ${seatsFree} seat${seatsFree === 1 ? "" : "s"} left on your plan.`
          }
          error={error ?? undefined}
        >
          <Textarea
            autoFocus
            rows={4}
            placeholder={"priya@company.com, alex@company.com"}
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            spellCheck={false}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Role">
            <Select value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
              <option value="MEMBER">Member</option>
              <option value="MANAGER">Manager</option>
              <option value="ADMIN">Admin</option>
            </Select>
          </Field>
          <Field label="Department">
            <Select value={department} onChange={(e) => setDepartment(e.target.value as typeof department)}>
              <option value="GENERAL">General</option>
              <option value="DEV">Dev</option>
              <option value="DESIGN">Design</option>
              <option value="MARKETING">Marketing</option>
            </Select>
          </Field>
        </div>
      </div>
    </Dialog>
  );
}
