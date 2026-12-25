"use client";

import { useState } from "react";
import { toast } from "sonner";
import { LayoutGrid } from "lucide-react";
import type { BoardAccessDefault } from "@prisma/client";
import { Button, Card, CardHeader, Field, Select } from "@/components/ui";
import { ACCESS_DEFAULT_LABEL, type AccessDefaults } from "@/lib/authz/default-access";
import { updateDefaultBoardAccess } from "@/server/actions/workspace-settings.actions";

const OPTIONS: BoardAccessDefault[] = ["ALL", "DEPARTMENT", "NONE"];

/**
 * Admin → Default board access: which boards new people can open when they join, per role.
 * The same rule decides who a new board opens to when its creator picks nobody.
 */
export function DefaultAccessCard({ initial }: { initial: AccessDefaults }) {
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const dirty = value.member !== saved.member || value.manager !== saved.manager;

  const save = async () => {
    setBusy(true);
    const res = await updateDefaultBoardAccess(value);
    setBusy(false);
    if (!res.success) return toast.error(res.error);
    setSaved(res.data);
    toast.success("Default board access saved");
  };

  return (
    <Card>
      <CardHeader
        title="Default board access"
        description="Which boards new people can open when they join"
        icon={<LayoutGrid size={16} />}
      />
      <div className="p-4 grid gap-4 sm:grid-cols-2">
        <p className="text-sm text-muted-foreground sm:col-span-2">
          New boards follow the same rule when their creator doesn&apos;t pick people. People already here keep their boards; change
          those on each person&apos;s page.
        </p>
        <Field label="New Members get">
          <Select value={value.member} onChange={(e) => setValue((v) => ({ ...v, member: e.target.value as BoardAccessDefault }))}>
            {OPTIONS.map((o) => (
              <option key={o} value={o}>
                {ACCESS_DEFAULT_LABEL[o]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="New Managers get">
          <Select value={value.manager} onChange={(e) => setValue((v) => ({ ...v, manager: e.target.value as BoardAccessDefault }))}>
            {OPTIONS.map((o) => (
              <option key={o} value={o}>
                {ACCESS_DEFAULT_LABEL[o]}
              </option>
            ))}
          </Select>
        </Field>
        <p className="text-xs text-muted-foreground sm:col-span-2">
          Admins always see every board. A board&apos;s department is set when it&apos;s created; General boards are for everyone.
        </p>
        <div className="sm:col-span-2 flex justify-end">
          <Button variant="primary" onClick={save} loading={busy} disabled={!dirty}>
            Save
          </Button>
        </div>
      </div>
    </Card>
  );
}
