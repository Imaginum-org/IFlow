"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronRight, LayoutGrid, UserCog } from "lucide-react";
import { Avatar } from "@/components/shared";
import { personOptions } from "@/components/shared/option-lists";
import { Badge, Button, Card, CardHeader, EmptyState, SelectMenu, Switch } from "@/components/ui";
import { saveCompanyTools } from "@/server/actions/tools.actions";
import { TOOLS, toolLabel, type CompanyTools, type PersonTools, type ToolKey } from "@/lib/tools";
import { cn } from "@/lib/utils";
import { ToolIcon } from "../ToolIcon";

type Person = { id: string; displayName: string; avatarColor: string; role: "ADMIN" | "MANAGER" | "MEMBER" } & PersonTools;
const COLUMNS = [
  { key: "company", label: "Everyone" },
  { key: "member", label: "Members" },
  { key: "manager", label: "Managers" },
] as const;
const same = (a: readonly ToolKey[], b: readonly ToolKey[]) => a.length === b.length && a.every((k) => b.includes(k));

export function ToolsClient({ initial, people }: { initial: CompanyTools; people: Person[] }) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const dirty = COLUMNS.some((c) => !same(value[c.key], saved[c.key]));

  const flip = (column: keyof CompanyTools, tool: ToolKey) =>
    setValue((v) => ({ ...v, [column]: v[column].includes(tool) ? v[column].filter((k) => k !== tool) : [...v[column], tool] }));

  const save = async () => {
    setBusy(true);
    const res = await saveCompanyTools(value);
    setBusy(false);
    if (!res.success) return toast.error(res.error);
    setValue(res.data);
    setSaved(res.data);
    toast.success("Tools saved", { description: "People see the change on the next page they open, within half a minute." });
    router.refresh();
  };

  const special = people.filter((p) => p.on.length + p.off.length > 0);

  return (
    <>
      <Card className="overflow-hidden">
        <CardHeader title="What each role has" description="Off means closed, not just hidden" icon={<LayoutGrid size={16} />} />
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-surface-border bg-surface-base/60 text-xs font-medium text-muted-foreground">
              <th scope="col" className="px-4 py-2.5 text-left font-medium">Tool</th>
              {COLUMNS.map((c) => (
                <th key={c.key} scope="col" className="w-[72px] sm:w-28 px-1 py-2.5 text-center font-medium">{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-border">
            {TOOLS.map((t) => {
              const closed = value.company.includes(t.key);
              return (
                <tr key={t.key}>
                  <th scope="row" className="px-4 py-2.5 text-left font-normal">
                    <span className={cn("flex items-center gap-3", closed && "opacity-60")}>
                      <span className="max-sm:hidden"><ToolIcon tool={t.key} /></span>
                      <span className="min-w-0">
                        <span className="block font-medium text-foreground">{t.label}</span>
                        <span className="block text-xs text-muted-foreground max-sm:hidden">{t.about}</span>
                      </span>
                    </span>
                  </th>
                  {COLUMNS.map((c) => (
                    <td key={c.key} className="px-1 py-2.5 text-center">
                      <Switch
                        label={`${t.label} for ${c.label.toLowerCase()}`}
                        checked={!value[c.key].includes(t.key) && (c.key === "company" || !closed)}
                        disabled={c.key !== "company" && closed}
                        onChange={() => flip(c.key, t.key)}
                      />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="flex flex-wrap items-center gap-3 border-t border-surface-border px-4 py-3">
          <p className="flex-1 basis-64 text-xs text-muted-foreground">
            Admins always have every tool. Overview, My Tasks and each person’s boards always stay open.
          </p>
          {dirty && <Button onClick={() => setValue(saved)}>Undo changes</Button>}
          <Button variant="primary" onClick={save} loading={busy} disabled={!dirty}>
            Save
          </Button>
        </div>
      </Card>

      <Card>
        <CardHeader title="Exceptions for one person" description="Give someone fewer or more tools than their role" icon={<UserCog size={16} />} />
        <div className="p-4 space-y-4">
          {people.length > 0 ? (
            <SelectMenu
              value=""
              onChange={(id) => router.push(`/admin/people/${id}#tools`)}
              options={personOptions(people)}
              placeholder="Choose a person"
              className="sm:max-w-xs"
              aria-label="Choose a person"
            />
          ) : (
            <EmptyState sketch="people" title="Only admins here so far" description="Add Members or Managers, then choose their tools here." />
          )}
          {special.length > 0 && (
            <ul className="divide-y divide-surface-border border-t border-surface-border -mx-4 -mb-4">
              {special.map((p) => (
                <li key={p.id} className="relative flex items-center gap-3 px-4 py-3 hover:bg-surface-hover/60 transition-colors">
                  <Avatar displayName={p.displayName} avatarColor={p.avatarColor} size="sm" />
                  <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <Link href={`/admin/people/${p.id}#tools`} className="text-sm font-semibold text-foreground after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:shadow-focus">
                      {p.displayName}
                    </Link>
                    <span className="flex flex-wrap gap-1.5">
                      {p.off.map((k) => <Badge key={k} tone="warning">{toolLabel(k)} off</Badge>)}
                      {p.on.map((k) => <Badge key={k} tone="success">{toolLabel(k)} on</Badge>)}
                    </span>
                  </div>
                  <ChevronRight size={16} className="shrink-0 text-muted-foreground" />
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </>
  );
}
