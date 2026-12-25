"use client";

/** The dialogs that change someone's account, shared by the Admin people table and a person's page. */
import { useState } from "react";
import { toast } from "sonner";
import { deactivateUser, reactivateUser, resetPassword, updateUserRole } from "@/server/actions/user.actions";
import { Button, Dialog, Field, Input } from "@/components/ui";

export type Role = "ADMIN" | "MANAGER" | "MEMBER";
type Person = { id: string; displayName: string };
type Props = { person: Person; onClose: () => void; onDone: () => void };

export function ResetPasswordDialog({ person, onClose, onDone }: Props) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const res = await resetPassword({ userId: person.id, newTempPassword: password });
    setBusy(false);
    if (!res.success) return toast.error(res.error);
    toast.success(`Password reset for ${person.displayName}`, { description: "They’ll be asked to choose a new one at next sign-in." });
    onDone();
  };
  return (
    <Dialog
      size="sm"
      title="Reset password"
      description={`Set a temporary password for ${person.displayName}.`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={password.length < 8} onClick={save}>
            Reset password
          </Button>
        </>
      }
    >
      <Field label="Temporary password" hint="At least 8 characters. They must change it on next sign-in.">
        <Input autoFocus value={password} onChange={(e) => setPassword(e.target.value)} className="font-mono" placeholder="e.g. iflow-2026" onKeyDown={(e) => e.key === "Enter" && password.length >= 8 && !busy && save()} />
      </Field>
    </Dialog>
  );
}

export function DeactivateDialog({ person, onClose, onDone }: Props) {
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const res = await deactivateUser({ userId: person.id });
    setBusy(false);
    if (!res.success) return toast.error(res.error);
    toast.success(`${person.displayName} deactivated`);
    onDone();
  };
  return (
    <Dialog
      size="sm"
      title={`Deactivate ${person.displayName}?`}
      description="They’re signed out and can’t sign in. Their work and history stay intact."
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" className="!bg-red-600 hover:!bg-red-700 !text-white" loading={busy} onClick={save}>
            Deactivate
          </Button>
        </>
      }
    >
      <p className="text-sm text-muted-foreground">Their seat becomes free. You can reactivate them here at any time.</p>
    </Dialog>
  );
}

export function ReactivateDialog({ person, onClose, onDone }: Props) {
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const res = await reactivateUser({ userId: person.id });
    setBusy(false);
    if (!res.success) return toast.error(res.error);
    toast.success(`${person.displayName} can sign in again`);
    onDone();
  };
  return (
    <Dialog
      size="sm"
      title={`Reactivate ${person.displayName}?`}
      description="They can sign in again with the password they had."
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} onClick={save}>
            Reactivate
          </Button>
        </>
      }
    >
      <p className="text-sm text-muted-foreground">They get back the role, boards and tools they had, and take up a seat. If they forgot their password, reset it after this.</p>
    </Dialog>
  );
}

const ROLE_TEXT: Record<Role, string> = {
  ADMIN: "Admins can manage people, tools, environments and projects, and see every board.",
  MANAGER: "Managers can create boards and manage assignments and the Page Tracker.",
  MEMBER: "Members work on issues they can access and the work items assigned to them.",
};

export function RoleDialog({ person, role, onClose, onDone }: Props & { role: Role }) {
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const res = await updateUserRole({ userId: person.id, newRole: role });
    setBusy(false);
    if (!res.success) return toast.error(res.error);
    toast.success(`${person.displayName} is now ${role === "ADMIN" ? "an admin" : `a ${role.toLowerCase()}`}`);
    onDone();
  };
  return (
    <Dialog
      size="sm"
      title="Change role?"
      description={`${person.displayName} will become ${role === "ADMIN" ? "an admin" : `a ${role.toLowerCase()}`}.`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} onClick={save}>
            Change role
          </Button>
        </>
      }
    >
      <p className="text-sm text-muted-foreground">{ROLE_TEXT[role]}</p>
    </Dialog>
  );
}
