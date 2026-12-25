"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Kanban, KeyRound, LayoutGrid, Server, UserCheck, UserRound, UserX } from "lucide-react";
import { Avatar } from "@/components/shared";
import { boardTile } from "@/components/shared/board-tile";
import { Badge, Button, Card, CardHeader, Field, Input, Segmented, Select } from "@/components/ui";
import { setPersonEnvAccess } from "@/server/actions/environment.actions";
import { savePersonTools } from "@/server/actions/tools.actions";
import { updateUserDetails } from "@/server/actions/user.actions";
import { updateUserBoards } from "@/server/actions/user.boards";
import { choiceOf, closedTools, onForRole, TOOLS, type CompanyTools, type PersonTools, type ToolChoice, type ToolKey } from "@/lib/tools";
import { cn } from "@/lib/utils";
import { DeactivateDialog, ReactivateDialog, ResetPasswordDialog, RoleDialog, type Role } from "../../person-dialogs";
import { ToolIcon } from "../../ToolIcon";

type Department = "DEV" | "DESIGN" | "MARKETING" | "GENERAL";
type Level = "none" | "view" | "edit";
type Person = {
  id: string; displayName: string; username: string; email: string | null; role: Role; department: Department; avatarColor: string; isActive: boolean;
};
type Props = {
  person: Person;
  isMe: boolean;
  company: CompanyTools;
  tools: PersonTools;
  projects: { id: string; name: string; boards: { id: string; name: string; key: string }[] }[];
  boardIds: string[];
  environments: { id: string; name: string; project: string; level: Level }[];
};

const ROLE_LABEL: Record<Role, string> = { ADMIN: "Admin", MANAGER: "Manager", MEMBER: "Member" };
const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

export function PersonClient({ person, isMe, company, tools, projects, boardIds, environments }: Props) {
  const router = useRouter();
  const [dialog, setDialog] = useState<"password" | "deactivate" | "reactivate" | Role | null>(null);
  const close = () => setDialog(null);
  const done = () => {
    setDialog(null);
    router.refresh();
  };
  const isAdmin = person.role === "ADMIN";
  const first = person.displayName.split(" ")[0]!;

  return (
    <div className="w-full px-4 sm:px-6 lg:px-10 py-6 max-w-6xl mx-auto space-y-5 animate-fade-in">
      <Link href="/admin" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground rounded focus-visible:outline-none focus-visible:shadow-focus">
        <ArrowLeft size={14} /> Admin
      </Link>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Avatar displayName={person.displayName} avatarColor={person.avatarColor} size="lg" />
        <div className="min-w-0 mr-auto">
          <h1 className="page-title flex flex-wrap items-center gap-2">
            {person.displayName}
            {!person.isActive && <Badge tone="danger" dot>Inactive</Badge>}
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground truncate">
            @{person.username}
            {person.email ? `, ${person.email}` : ""}
          </p>
        </div>
        <Button onClick={() => setDialog("password")}><KeyRound size={14} /> Reset password</Button>
        {!isMe &&
          (person.isActive ? (
            <Button onClick={() => setDialog("deactivate")}><UserX size={14} /> Deactivate</Button>
          ) : (
            <Button variant="primary" onClick={() => setDialog("reactivate")}><UserCheck size={14} /> Reactivate</Button>
          ))}
      </div>

      <DetailsCard person={person} isMe={isMe} onRole={setDialog} />

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <ToolsCard person={person} first={first} company={company} initial={tools} />
        <div className="space-y-5 min-w-0">
          <BoardsCard person={person} first={first} projects={projects} initial={boardIds} />
          <Card className="overflow-hidden">
            <CardHeader title="Environments" description={isAdmin ? "Admins can open and edit all of them" : "Which variables they can open"} icon={<Server size={16} />} />
            {environments.length === 0 ? (
              <p className="px-4 py-4 text-sm text-muted-foreground">There are no environments yet.</p>
            ) : isAdmin ? (
              <p className="px-4 py-4 text-sm text-muted-foreground">{first} is an admin, so {environments.length === 1 ? "the environment is" : `all ${environments.length} environments are`} open to them.</p>
            ) : (
              <ul className="divide-y divide-surface-border">
                {closedTools(person.role, company, tools).includes("environments") && (
                  <li className="px-4 py-2.5 text-xs text-warning">
                    The Environments tool is off for {first}, so nothing here opens for them until you turn it on.
                  </li>
                )}
                {environments.map((e) => <EnvironmentRow key={e.id} userId={person.id} env={e} />)}
              </ul>
            )}
          </Card>
        </div>
      </div>

      {dialog === "password" && <ResetPasswordDialog person={person} onClose={close} onDone={done} />}
      {dialog === "deactivate" && <DeactivateDialog person={person} onClose={close} onDone={done} />}
      {dialog === "reactivate" && <ReactivateDialog person={person} onClose={close} onDone={done} />}
      {(dialog === "ADMIN" || dialog === "MANAGER" || dialog === "MEMBER") && <RoleDialog person={person} role={dialog} onClose={close} onDone={done} />}
    </div>
  );
}

function DetailsCard({ person, isMe, onRole }: { person: Person; isMe: boolean; onRole: (r: Role) => void }) {
  const router = useRouter();
  const [name, setName] = useState(person.displayName);
  const [department, setDepartment] = useState(person.department);
  const [busy, setBusy] = useState(false);
  const dirty = name.trim() !== person.displayName || department !== person.department;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await updateUserDetails({ userId: person.id, displayName: name.trim(), department });
    setBusy(false);
    if (!res.success) return toast.error(res.error);
    setName(res.data.displayName);
    toast.success("Details saved");
    router.refresh();
  };

  return (
    <Card>
      <CardHeader title="Details" description="Shown to everyone in the workspace" icon={<UserRound size={16} />} />
      <form onSubmit={save} className="p-4 grid gap-4 sm:grid-cols-[1.4fr_1fr_1fr_auto] sm:items-end">
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={50} required />
        </Field>
        <Field label="Department">
          <Select value={department} onChange={(e) => setDepartment(e.target.value as Department)}>
            <option value="DEV">Dev</option>
            <option value="DESIGN">Design</option>
            <option value="MARKETING">Marketing</option>
            <option value="GENERAL">General</option>
          </Select>
        </Field>
        <Field label="Role">
          <Select value={person.role} disabled={isMe} title={isMe ? "Another admin has to change your role" : undefined} onChange={(e) => onRole(e.target.value as Role)}>
            {(["MEMBER", "MANAGER", "ADMIN"] as const).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </Select>
        </Field>
        <Button type="submit" variant="primary" loading={busy} disabled={!dirty || !name.trim()}>Save</Button>
      </form>
    </Card>
  );
}

function ToolsCard({ person, first, company, initial }: { person: Person; first: string; company: CompanyTools; initial: PersonTools }) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const dirty = !sameSet(value.on, saved.on) || !sameSet(value.off, saved.off);
  const isAdmin = person.role === "ADMIN";

  const choose = (tool: ToolKey, choice: ToolChoice) =>
    setValue((v) => ({
      on: [...v.on.filter((k) => k !== tool), ...(choice === "on" ? [tool] : [])],
      off: [...v.off.filter((k) => k !== tool), ...(choice === "off" ? [tool] : [])],
    }));

  const save = async () => {
    setBusy(true);
    const res = await savePersonTools({ userId: person.id, ...value });
    setBusy(false);
    if (!res.success) return toast.error(res.error);
    setValue(res.data);
    setSaved(res.data);
    toast.success(`${first}’s tools saved`, { description: "They see the change on the next page they open, within half a minute." });
    router.refresh();
  };

  return (
    <Card id="tools" className="overflow-hidden scroll-mt-4">
      <CardHeader title="Tools" description={isAdmin ? "Admins always have every tool" : "What they see in the sidebar and can open"} icon={<LayoutGrid size={16} />} />
      {isAdmin ? (
        <p className="px-4 py-4 text-sm text-muted-foreground">To give {first} fewer tools, change their role to Member or Manager first.</p>
      ) : (
        <>
          <ul className="divide-y divide-surface-border">
            {TOOLS.map((t) => {
              const byRole = onForRole(t.key, person.role, company);
              const choice = choiceOf(t.key, value);
              const companyOff = company.company.includes(t.key);
              const on = !companyOff && (choice === "role" ? byRole : choice === "on");
              return (
                <li key={t.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
                  <span className={cn("flex min-w-0 flex-1 basis-36 items-center gap-2.5", !on && "opacity-55")}>
                    <ToolIcon tool={t.key} />
                    <span className={cn("text-sm font-medium text-foreground", !on && "line-through decoration-foreground/40")}>{t.label}</span>
                    <span className="sr-only">{on ? "on" : "off"}</span>
                  </span>
                  {companyOff ? (
                    <Link href="/admin/tools" className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground">Off for everyone</Link>
                  ) : (
                    <Segmented<ToolChoice>
                      aria-label={`${t.label} for ${person.displayName}`}
                      value={choice}
                      onChange={(c) => choose(t.key, c)}
                      options={[
                        { value: "role", label: `Role: ${byRole ? "on" : "off"}` },
                        { value: "on", label: "On" },
                        { value: "off", label: "Off" },
                      ]}
                    />
                  )}
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-3 border-t border-surface-border px-4 py-3">
            <p className="flex-1 basis-48 text-xs text-muted-foreground">
              “Role” follows what{" "}
              <Link href="/admin/tools" className="underline underline-offset-2 hover:text-foreground">{ROLE_LABEL[person.role]}s get</Link>. Overview, My Tasks and their boards always stay.
            </p>
            {dirty && <Button onClick={() => setValue(saved)}>Undo</Button>}
            <Button variant="primary" onClick={save} loading={busy} disabled={!dirty}>Save tools</Button>
          </div>
        </>
      )}
    </Card>
  );
}

function BoardsCard({ person, first, projects, initial }: { person: Person; first: string; projects: Props["projects"]; initial: string[] }) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const dirty = !sameSet(value, saved);
  const flip = (id: string) => setValue((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id]));

  const save = async () => {
    setBusy(true);
    const res = await updateUserBoards({ userId: person.id, boardIds: value });
    setBusy(false);
    if (!res.success) return toast.error(res.error ?? "Couldn't save their boards");
    setSaved(value);
    toast.success(`${first}’s boards saved`);
    router.refresh();
  };

  return (
    <Card className="overflow-hidden">
      <CardHeader title="Boards" description={person.role === "ADMIN" ? "Admins see every board" : "Which boards they can open"} icon={<Kanban size={16} />} />
      {person.role === "ADMIN" ? (
        <p className="px-4 py-4 text-sm text-muted-foreground">{first} is an admin, so every board is open to them.</p>
      ) : projects.length === 0 ? (
        <p className="px-4 py-4 text-sm text-muted-foreground">There are no boards yet.</p>
      ) : (
        <>
          <div className="px-4 py-3 space-y-3 max-h-80 overflow-y-auto custom-scrollbar">
            {projects.map((p) => (
              <fieldset key={p.id}>
                <legend className="text-xs font-medium text-muted-foreground mb-1">{p.name}</legend>
                {p.boards.map((b) => (
                  <label key={b.id} className="flex items-center gap-2.5 rounded-md px-1.5 min-h-9 text-sm text-foreground cursor-pointer hover:bg-surface-hover">
                    <input type="checkbox" checked={value.includes(b.id)} onChange={() => flip(b.id)} className="accent-primary w-4 h-4" />
                    <span className={cn("w-3.5 h-3.5 shrink-0 rounded", boardTile(b.id))} aria-hidden="true" />
                    <span className="truncate">{b.name}</span>
                    <span className="ml-auto text-xs text-muted-foreground">{b.key}</span>
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
          <div className="flex justify-end gap-3 border-t border-surface-border px-4 py-3">
            {dirty && <Button onClick={() => setValue(saved)}>Undo</Button>}
            <Button variant="primary" onClick={save} loading={busy} disabled={!dirty}>Save boards</Button>
          </div>
        </>
      )}
    </Card>
  );
}

/** One environment. Saved as soon as it is chosen. */
function EnvironmentRow({ userId, env }: { userId: string; env: Props["environments"][number] }) {
  const [level, setLevel] = useState(env.level);
  const [busy, setBusy] = useState(false);
  const change = async (next: Level) => {
    const before = level;
    setLevel(next);
    setBusy(true);
    const res = await setPersonEnvAccess({ userId, environmentId: env.id, level: next });
    setBusy(false);
    if (!res.success) {
      setLevel(before);
      return toast.error(res.error);
    }
    toast.success(`${env.name}: ${next === "none" ? "no access" : next === "view" ? "can view" : "can edit"}`);
  };
  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-foreground truncate">{env.name}</span>
        <span className="block text-xs text-muted-foreground truncate">{env.project}</span>
      </span>
      <Select value={level} disabled={busy} onChange={(e) => void change(e.target.value as Level)} className="!w-auto" aria-label={`Access to ${env.name}`}>
        <option value="none">No access</option>
        <option value="view">Can view</option>
        <option value="edit">Can edit</option>
      </Select>
    </li>
  );
}
