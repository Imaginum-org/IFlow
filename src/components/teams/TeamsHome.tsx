"use client";

import { PageHeader } from "@/components/ui/PageHeader";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "@/components/shared/Avatar";
import { Button, EmptyState, Input } from "@/components/ui";
import { teamColor } from "@/lib/teams";
import { joinTeam } from "@/server/actions/team.actions";
import { TeamDialog, type Person } from "./TeamForms";

export type TeamCard = { id: string; name: string; description: string | null; people: Person[]; mine: boolean; canJoin: boolean };

export function TeamMark({ id, name, size = 40 }: { id: string; name: string; size?: number }) {
  return (
    <span aria-hidden className="shrink-0 inline-flex items-center justify-center rounded-lg font-semibold text-white" style={{ width: size, height: size, fontSize: size * 0.42, background: teamColor(id) }}>
      {([...name.trim()][0] ?? "?").toUpperCase()}
    </span>
  );
}

export function TeamsHome({ teams, people }: { teams: TeamCard[]; people: Person[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState<string | null>(null);
  const q = query.trim().toLowerCase();
  const shown = teams.filter((t) => t.name.toLowerCase().includes(q));
  const join = async (team: TeamCard) => {
    setJoining(team.id);
    const res = await joinTeam({ teamId: team.id }).catch(() => ({ success: false as const, error: "Couldn't reach the server. Please try again." }));
    setJoining(null);
    if (!res.success) return void toast.error(res.error);
    toast.success(`You joined ${team.name}`);
    router.refresh();
  };

  const group = (title: string, list: TeamCard[]) =>
    list.length > 0 && (
      <section aria-label={title}>
        <h2 className="text-sm font-semibold text-foreground mb-2.5">{title}</h2>
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((t) => (
            <li key={t.id} className="surface-card relative p-4 flex flex-col gap-3 transition-shadow hover:shadow-raised-hover">
              <div className="flex items-center gap-3 min-w-0">
                <TeamMark id={t.id} name={t.name} />
                <div className="min-w-0">
                  <Link href={`/teams/${t.id}`} className="block truncate text-base font-semibold text-foreground after:absolute after:inset-0 after:rounded-[inherit] focus-visible:outline-none focus-visible:after:shadow-focus">{t.name}</Link>
                  <p className="text-xs text-muted-foreground">{t.people.length} {t.people.length === 1 ? "person" : "people"}</p>
                </div>
              </div>
              {t.description && <p className="text-sm text-muted-foreground line-clamp-2">{t.description}</p>}
              <div className="mt-auto flex items-center justify-between min-h-8">
                <div className="flex -space-x-1" aria-hidden>
                  {t.people.slice(0, 6).map((p) => (
                    <span key={p.id} className="rounded-full ring-2 ring-surface-elevated"><Avatar displayName={p.displayName} avatarColor={p.avatarColor} size="xs" /></span>
                  ))}
                  {t.people.length > 6 && <span className="pl-3 text-xs text-muted-foreground self-center">+{t.people.length - 6}</span>}
                </div>
                {t.canJoin && !t.mine && (
                  <Button size="sm" className="relative" loading={joining === t.id} onClick={() => void join(t)}>Join</Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>
    );

  return (
    <div className="px-4 sm:px-6 lg:px-10 py-6 max-w-[1440px] mx-auto w-full pb-24 space-y-6">
      <PageHeader sketch={teams.length ? "people" : undefined} title="Teams" description="Groups of people who work together, and everything they have open.">
        <div className="relative w-full sm:w-64">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search teams" aria-label="Search teams" className="!pl-9" />
        </div>
        <Button variant="primary" onClick={() => setCreating(true)}><Plus size={15} /> Create team</Button>
      </PageHeader>
      {teams.length === 0 ? (
        <EmptyState sketch="people" title="No teams yet" description="Group the people who work together, and see everything they have open in one place." action={<Button variant="primary" onClick={() => setCreating(true)}>Create the first team</Button>} />
      ) : shown.length === 0 ? (
        <EmptyState sketch="search" title="No team by that name" action={<Button onClick={() => setQuery("")}>Show all teams</Button>} />
      ) : (
        <>
          {group("Your teams", shown.filter((t) => t.mine))}
          {group(teams.some((t) => t.mine) ? "Other teams" : "All teams", shown.filter((t) => !t.mine))}
        </>
      )}
      {creating && <TeamDialog people={people} onClose={() => setCreating(false)} />}
    </div>
  );
}
