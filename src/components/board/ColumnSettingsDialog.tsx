"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { Column, ColumnCategory } from "@prisma/client";
import { updateColumn } from "@/server/actions/board.actions";
import { COLUMN_CATEGORIES } from "@/lib/columns";
import { Button, Dialog, Field, Input, Select } from "@/components/ui";

/** Rename a column, set what it counts as in reports, and its WIP limit. */
export function ColumnSettingsDialog({ column, onClose }: { column: Column; onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = useState(column.name);
  const [category, setCategory] = useState<ColumnCategory>(column.category);
  const [wip, setWip] = useState(column.wipLimit ? String(column.wipLimit) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setError(null);
    const wipLimit = wip.trim() === "" ? null : Number(wip);
    if (wipLimit !== null && (!Number.isInteger(wipLimit) || wipLimit < 1)) return setError("WIP limit must be a whole number, 1 or more");
    setBusy(true);
    const res = await updateColumn({ columnId: column.id, name: name.trim(), category, wipLimit });
    setBusy(false);
    if (!res.success) return setError(res.error);
    toast.success("Column updated");
    onClose();
    router.refresh();
  };

  return (
    <Dialog
      size="sm"
      title="Column settings"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} onClick={save} disabled={!name.trim()}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Name">
          <Input value={name} maxLength={50} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <Field label="Counts as" hint="Used by reports, My Tasks and completion dates, whatever the column is called.">
          <Select value={category} onChange={(e) => setCategory(e.target.value as ColumnCategory)}>
            {COLUMN_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="WIP limit" hint="Optional. The count turns amber when the column holds more." error={error ?? undefined}>
          <Input inputMode="numeric" value={wip} onChange={(e) => setWip(e.target.value.replace(/[^0-9]/g, ""))} placeholder="No limit" />
        </Field>
      </div>
    </Dialog>
  );
}
