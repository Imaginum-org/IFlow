"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckSquare, LogOut, MoreHorizontal, Pencil, Trash2, UserMinus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "@/components/shared/Avatar";
import { Button, EmptyState, IconButton, Menu, MenuItem, MenuSeparator, useConfirm } from "@/components/ui";
import { PriorityIcon, TypeIcon } from "@/components/shared/StatusGlyphs";
import type { TeamRights } from "@/lib/teams";
import { deleteTeam, joinTeam, removeTeamMember } from "@/server/actions/team.actions";
import { AddPeopleDialog, TeamDialog, type Person } from "./TeamForms";
import { TeamMark } from "./TeamsHome";

export type TeamIssue = {
  id: string;
  key: string;
  title: string;
  type: "EPIC" | "STORY" | "TASK" | "BUG" | "SUBTASK";
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  status: string;
  href: string;
  people: Person[];
};
type Props = {
  team: { id: string; name: string; description: string | null; openToJoin: boolean; createdBy: string | null };
  members: (Person & { department: string; open: number })[];
  others: Person[];
  issues: TeamIssue[];
  issueCount: number;
  rights: TeamRights;
  meId: string;
};

export function TeamView({ team, members, others, issues, issueCount, rights, meId }: Props) {
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const isMember = members.some((m) => m.id === meId);

  const act = async (run: () => Promise<{ success: true } | { success: false; error: string }>, done: string, to?: string) => {
    setBusy(true);
    const res = await run().catch(() => ({ success: false as const, error: "Couldn't reach the server. Please try again." }));
    setBusy(false);
    if (!res.success) return void toast.error(res.error);
    toast.success(done);
    if (to) router.push(to);
    router.refresh();
  };
  const leave = async () => {
    const back = team.openToJoin ? "You can join again whenever you like." : "Someone in the team will have to add you if you want to come back.";
    if (await confirm({ title: `Leave ${team.name}?`, description: back, confirmLabel: "Leave" })) await act(() => removeTeamMember({ teamId: team.id, userId: meId }), `You left ${team.name}`);
  };
  const remove = async (p: Person) => {
    if (await confirm({ title: `Remove ${p.displayName} from ${team.name}?`, description: "Their account and work stay as they are.", confirmLabel: "Remove", danger: true })) await act(() => removeTeamMember({ teamId: team.id, userId: p.id }), `${p.displayName} removed`);
  };
  const del = async () => {
    if (await confirm({ title: `Delete ${team.name}?`, description: "The people and their work stay; only the team goes. This can't be undone.", confirmLabel: "Delete team", danger: true })) await act(() => deleteTeam({ teamId: team.id }), "Team deleted", "/teams");
  };

  return (
    <div className="px-4 sm:px-6 lg:px-10 py-6 max-w-[1200px] mx-auto w-full pb-24">
      <Link href="/teams" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground rounded focus-visible:outline-none focus-visible:shadow-focus"><ArrowLeft size={15} /> All teams</Link>
      <header className="mt-4 flex flex-wrap items-start gap-4">
        <TeamMark id={team.id} name={team.name} size={56} />
        <div className="flex-1 min-w-52">
          <h2 className="page-title break-words">{team.name}</h2>
          <p className="text-sm text-muted-foreground mt-0.5 whitespace-pre-line">{team.description || (team.createdBy ? `Created by ${team.createdBy}` : "")}</p>
        </div>
        <div className="flex items-center gap-2">
          {rights.join && <Button variant="primary" loading={busy} onClick={() => void act(() => joinTeam({ teamId: team.id }), `You joined ${team.name}`)}>Join team</Button>}
          {rights.edit && <Button onClick={() => setAdding(true)}><UserPlus size={15} /> Add people</Button>}
          {(rights.edit || isMember) && (
            <Menu label="Team actions" align="end" trigger={(p) => <IconButton {...p} label="Team actions"><MoreHorizontal size={16} /></IconButton>}>
              {rights.edit && <MenuItem icon={<Pencil size={15} />} onSelect={() => setEditing(true)}>Edit team</MenuItem>}
              {isMember && <MenuItem icon={<LogOut size={15} />} onSelect={() => void leave()}>Leave team</MenuItem>}
              {rights.manage && (
                <>
                  <MenuSeparator />
                  <MenuItem danger icon={<Trash2 size={15} />} onSelect={() => void del()}>Delete team</MenuItem>
                </>
              )}
            </Menu>
          )}
        </div>
      </header>

      <div className="mt-7 grid gap-6 lg:grid-cols-[320px_1fr] items-start">
        <section aria-labelledby="team-people-h">
          <h3 id="team-people-h" className="text-sm font-semibold text-foreground mb-2.5">People <span className="font-normal text-muted-foreground">{members.length}</span></h3>
          {members.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nobody is in this team.</p>
          ) : (
            <ul className="surface-card divide-y divide-surface-border">
              {members.map((m) => (
                <li key={m.id} className="flex items-center gap-3 px-3.5 py-2.5">
                  <Avatar displayName={m.displayName} avatarColor={m.avatarColor} size="sm" />
                  <div className="flex-1 min-w-0">
                    <Link href={`/people/${m.id}`} className="block truncate text-sm font-medium text-foreground hover:underline">{m.displayName}{m.id === meId && <span className="font-normal text-muted-foreground"> (you)</span>}</Link>
                    <p className="text-xs text-muted-foreground"><span className="capitalize">{m.department.toLowerCase()}</span> · {m.open} open</p>
                  </div>
                  {rights.manage && m.id !== meId && <IconButton label={`Remove ${m.displayName}`} onClick={() => void remove(m)}><UserMinus size={15} /></IconButton>}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="team-work-h" className="min-w-0">
          <h3 id="team-work-h" className="text-sm font-semibold text-foreground mb-2.5">Open issues <span className="font-normal text-muted-foreground">{issueCount}</span></h3>
          {issues.length === 0 ? (
            <EmptyState icon={<CheckSquare />} title="Nothing open" description="Issues assigned to people in this team, on boards you can open, show up here." />
          ) : (
            <>
              <ul className="surface-card divide-y divide-surface-border">
                {issues.map((i) => (
                  <li key={i.id} className="relative flex items-center gap-3 px-3.5 py-2.5 hover:bg-surface-hover">
                    <TypeIcon type={i.type} />
                    <div className="flex-1 min-w-0">
                      <Link href={i.href} className="block truncate text-sm text-foreground after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:shadow-focus">{i.title}</Link>
                      <p className="text-xs text-muted-foreground truncate">{i.key} · {i.status}</p>
                    </div>
                    <PriorityIcon priority={i.priority} />
                    <span className="flex -space-x-1.5">
                      {i.people.map((p) => (
                        <span key={p.id} title={p.displayName} className="relative rounded-full ring-2 ring-surface-elevated"><Avatar displayName={p.displayName} avatarColor={p.avatarColor} size="xs" /></span>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
              {issueCount > issues.length && <p className="text-xs text-muted-foreground mt-2">Showing the {issues.length} most recently updated.</p>}
            </>
          )}
        </section>
      </div>
      {editing && <TeamDialog team={team} onClose={() => setEditing(false)} />}
      {adding && <AddPeopleDialog teamId={team.id} teamName={team.name} people={others} onClose={() => setAdding(false)} />}
      {dialog}
    </div>
  );
}
