"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button, Card, Field, Input, SectionLabel } from "@/components/ui";
import { cancelWorkspaceDeletion, deleteWorkspaceNow, scheduleWorkspaceDeletion } from "@/server/platform/actions";
import { DELETION_GRACE_DAYS } from "@/lib/platform/deletion";

type Props = {
  org: { id: string; name: string; slug: string };
  stage: "none" | "scheduled" | "due";
  deleteAfter: string | null;
  daysLeft: number;
  /** The signed-in staff member belongs to this workspace (it can't be deleted from inside). */
  ownWorkspace: boolean;
};

const fmtDate = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(iso));

/**
 * Staff: delete a workspace with 30 days' grace. Scheduling closes it at once; it can be
 * cancelled until the date, then it's deleted by the daily clean-up or with "Delete now".
 */
export function DeleteWorkspaceCard({ org, stage, deleteAfter, daysLeft, ownWorkspace }: Props) {
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const matches = typed.trim() === org.slug;

  const schedule = async () => {
    setBusy(true);
    const res = await scheduleWorkspaceDeletion({ orgId: org.id, confirm: typed, notifyAdmins: notify });
    setBusy(false);
    if (!res.success) return toast.error(res.error);
    toast.success(`${org.name} is closed and will be deleted on ${fmtDate(res.data.deleteAfter)}${res.data.emailed ? `. Emailed ${res.data.emailed} admin${res.data.emailed === 1 ? "" : "s"}.` : ""}`);
    setTyped("");
    router.refresh();
  };

  const cancel = async () => {
    setBusy(true);
    const res = await cancelWorkspaceDeletion({ orgId: org.id });
    setBusy(false);
    if (!res.success) return toast.error(res.error);
    toast.success(`${org.name} won't be deleted, and is open again`);
    router.refresh();
  };

  const purge = async () => {
    setBusy(true);
    const res = await deleteWorkspaceNow({ orgId: org.id, confirm: typed });
    setBusy(false);
    if (!res.success) return toast.error(res.error);
    toast.success(`${org.name} was deleted`);
    router.push("/platform");
  };

  return (
    <Card className="p-4 space-y-3 border-danger/40">
      <SectionLabel>Delete workspace</SectionLabel>
      {stage === "none" && (
        <>
          <p className="text-[12.5px] text-muted-foreground leading-relaxed">
            Closes the workspace now (nobody can sign in) and deletes all of its data for good after {DELETION_GRACE_DAYS} days. You
            can cancel until then.
          </p>
          {ownWorkspace ? (
            <p className="text-[12.5px] text-muted-foreground">You can&apos;t delete the workspace you&apos;re signed in to.</p>
          ) : (
            <>
              <Field label={`Type ${org.slug} to confirm`}>
                <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />
              </Field>
              <label className="flex items-center gap-2 text-[12.5px]">
                <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
                Email its admins about it
              </label>
              <Button variant="danger" size="sm" disabled={!matches} loading={busy} onClick={schedule}>
                <Trash2 size={13} /> Schedule deletion
              </Button>
            </>
          )}
        </>
      )}
      {stage !== "none" && deleteAfter && (
        <>
          <p className="text-[12.5px] leading-relaxed">
            {stage === "scheduled" ? (
              <>
                Closed. Will be deleted on <strong>{fmtDate(deleteAfter)}</strong> ({daysLeft} day{daysLeft === 1 ? "" : "s"} left).
              </>
            ) : (
              <>
                Its {DELETION_GRACE_DAYS} days ended on <strong>{fmtDate(deleteAfter)}</strong>. The daily clean-up deletes it, or delete
                it now.
              </>
            )}
          </p>
          <Button variant="secondary" size="sm" loading={busy} onClick={cancel}>
            Cancel deletion and reopen
          </Button>
          {stage === "due" && (
            <div className="space-y-2 pt-2 border-t border-surface-border">
              <Field label={`Type ${org.slug} to delete it now`}>
                <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />
              </Field>
              <Button variant="danger" size="sm" disabled={!matches} loading={busy} onClick={purge}>
                <Trash2 size={13} /> Delete now, for good
              </Button>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
