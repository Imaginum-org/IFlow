"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "@/components/shared/Avatar";
import { Button, Dialog, Field, Input, Textarea } from "@/components/ui";
import { MAX_TEAM_DESCRIPTION, MAX_TEAM_NAME } from "@/lib/teams";
import { addTeamMembers, createTeam, updateTeam } from "@/server/actions/team.actions";
import { cn } from "@/lib/utils";

export type Person = { id: string; displayName: string; avatarColor: string };
const OFFLINE = { success: false as const, error: "Couldn't reach the server. Please try again." };

/** Search and tick people. The chosen ones stay visible above the list. */
function PeoplePicker({ people, chosen, onChange, id }: { people: Person[]; chosen: string[]; onChange: (ids: string[]) => void; id: string }) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => people.filter((p) => p.displayName.toLowerCase().includes(query.trim().toLowerCase())), [people, query]);
  const toggle = (pid: string) => onChange(chosen.includes(pid) ? chosen.filter((c) => c !== pid) : [...chosen, pid]);
  return (
    <div>
      {chosen.length > 0 && (
        <ul className="flex flex-wrap gap-1.5 mb-2" aria-label="Chosen people">
          {people.filter((p) => chosen.includes(p.id)).map((p) => (
            <li key={p.id} className="inline-flex items-center gap-1.5 rounded-full border border-surface-border bg-surface-base pl-1 pr-1.5 py-0.5 text-sm text-foreground">
              <Avatar displayName={p.displayName} avatarColor={p.avatarColor} size="xs" /> {p.displayName}
              <button type="button" onClick={() => toggle(p.id)} aria-label={`Leave out ${p.displayName}`} className="rounded-full p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:shadow-focus">
                <X size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
        <Input id={id} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), shown[0] && (toggle(shown[0].id), setQuery("")))} placeholder="Search people" className="!pl-9" autoComplete="off" />
      </div>
      <div className="mt-1.5 max-h-44 overflow-y-auto custom-scrollbar rounded-lg border border-surface-border p-1">
        {shown.length === 0 && <p className="px-2 py-2 text-sm text-muted-foreground">{people.length ? "Nobody by that name." : "Everyone is already here."}</p>}
        {shown.map((p) => {
          const on = chosen.includes(p.id);
          return (
            <button key={p.id} type="button" role="checkbox" aria-checked={on} onClick={() => toggle(p.id)} className={cn("w-full flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-left text-foreground hover:bg-surface-hover focus-visible:outline-none focus-visible:shadow-focus", on && "bg-primary/8")}>
              <Avatar displayName={p.displayName} avatarColor={p.avatarColor} size="xs" />
              <span className="flex-1 truncate">{p.displayName}</span>
              {on && <Check size={15} className="text-primary" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

type Editing = { id: string; name: string; description: string | null; openToJoin: boolean };

/** Create a team, or change one (`team` given). */
export function TeamDialog({ team, people = [], onClose }: { team?: Editing; people?: Person[]; onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = useState(team?.name ?? "");
  const [description, setDescription] = useState(team?.description ?? "");
  const [openToJoin, setOpenToJoin] = useState(team?.openToJoin ?? true);
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (busy) return;
    if (!name.trim()) return setError("Give the team a name");
    setBusy(true);
    const input = { name, description, openToJoin };
    const res = await (team ? updateTeam({ ...input, teamId: team.id }) : createTeam({ ...input, memberIds })).catch(() => OFFLINE);
    if (!res.success) {
      setError(res.error);
      return setBusy(false);
    }
    if (!team) router.push(`/teams/${res.data.id}`);
    router.refresh();
    onClose();
  };

  return (
    <Dialog
      title={team ? "Edit team" : "Create a team"}
      description={team ? undefined : "You're in it from the start. Being in a team doesn't change what anyone can open."}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} onClick={() => void submit()}>{team ? "Save" : "Create team"}</Button>
        </>
      }
    >
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <Field label="Name" htmlFor="team-name">
          <Input id="team-name" autoFocus value={name} onChange={(e) => { setName(e.target.value); setError(null); }} maxLength={MAX_TEAM_NAME} placeholder="Design, Payments, Night shift…" />
        </Field>
        {!team && (
          <Field label="Add people" htmlFor="team-people">
            <PeoplePicker id="team-people" people={people} chosen={memberIds} onChange={setMemberIds} />
          </Field>
        )}
        <Field label="What the team does (optional)" htmlFor="team-about">
          <Textarea id="team-about" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={MAX_TEAM_DESCRIPTION} />
        </Field>
        <fieldset>
          <legend className="text-sm font-medium text-foreground mb-1.5">Who can join</legend>
          {[
            { v: true, l: "Anyone in the workspace" },
            { v: false, l: "Only people the team adds" },
          ].map((o) => (
            <label key={o.l} className="flex items-center gap-2.5 py-1 text-sm text-foreground cursor-pointer">
              <input type="radio" name="team-join" checked={openToJoin === o.v} onChange={() => setOpenToJoin(o.v)} className="accent-primary w-4 h-4" /> {o.l}
            </label>
          ))}
        </fieldset>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}

export function AddPeopleDialog({ teamId, teamName, people, onClose }: { teamId: string; teamName: string; people: Person[]; onClose: () => void }) {
  const router = useRouter();
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    const res = await addTeamMembers({ teamId, userIds: chosen }).catch(() => OFFLINE);
    setBusy(false);
    if (!res.success) return void toast.error(res.error);
    toast.success(res.data.added === 1 ? "1 person added" : `${res.data.added} people added`);
    router.refresh();
    onClose();
  };
  return (
    <Dialog
      title={`Add people to ${teamName}`}
      onClose={onClose}
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={chosen.length === 0} onClick={() => void submit()}>Add</Button>
        </>
      }
    >
      <PeoplePicker id="add-people" people={people} chosen={chosen} onChange={setChosen} />
    </Dialog>
  );
}
