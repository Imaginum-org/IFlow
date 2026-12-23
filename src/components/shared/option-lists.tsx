/** Ready-made SelectMenu options that carry the same marks the boards and lists use. */
import type { ColumnCategory, Ticket } from "@prisma/client";
import type { SelectMenuOption } from "@/components/ui";
import { COLUMN_CATEGORIES } from "@/lib/columns";
import { cn } from "@/lib/utils";
import { avatarTextColor } from "./avatar-text";
import { boardTile } from "./board-tile";
import { PRIORITY_LABEL, PriorityIcon, StageIcon, stageOf, TYPE_LABEL, TypeIcon } from "./StatusGlyphs";

export const PRIORITY_OPTIONS: SelectMenuOption<Ticket["priority"]>[] = (["URGENT", "HIGH", "MEDIUM", "LOW"] as const).map((p) => ({
  value: p,
  label: PRIORITY_LABEL[p],
  icon: <PriorityIcon priority={p} />,
}));

export function typeOptions<T extends Ticket["type"]>(types: readonly T[]): SelectMenuOption<T>[] {
  return types.map((t) => ({ value: t, label: TYPE_LABEL[t], icon: <TypeIcon type={t} /> }));
}

export function columnOptions(columns: readonly { id: string; name: string; category?: ColumnCategory | null }[]): SelectMenuOption[] {
  return columns.map((c) => ({ value: c.id, label: c.name, icon: <StageIcon stage={stageOf(c)} /> }));
}

/** What a column counts as (To do, In progress…). */
export const COLUMN_CATEGORY_OPTIONS: SelectMenuOption<ColumnCategory>[] = COLUMN_CATEGORIES.map((c) => ({
  value: c.value,
  label: c.label,
  icon: <StageIcon stage={stageOf({ name: c.label, category: c.value })} />,
}));

export function personOptions(people: readonly { id: string; displayName: string; avatarColor: string }[]): SelectMenuOption[] {
  return people.map((p) => ({
    value: p.id,
    label: p.displayName,
    icon: (
      <span
        className="w-[18px] h-[18px] shrink-0 rounded-full flex items-center justify-center text-[9px] font-semibold"
        style={{ background: p.avatarColor, color: avatarTextColor(p.avatarColor) }}
        aria-hidden="true"
      >
        {p.displayName.charAt(0).toUpperCase()}
      </span>
    ),
  }));
}

/** Boards under their project, with the colour the sidebar gives each one. */
export function boardOptions(boards: readonly { id: string; name: string; key?: string; projectName?: string }[]): SelectMenuOption[] {
  return boards.map((b) => ({
    value: b.id,
    label: b.name,
    note: b.key,
    group: b.projectName,
    icon: <span className={cn("w-3.5 h-3.5 shrink-0 rounded", boardTile(b.id))} aria-hidden="true" />,
  }));
}

/** A coloured dot, for values whose colour is their mark (severity, page status, workstream). */
export function dotOptions<T extends string>(values: readonly T[], label: (v: T) => string, color: Record<T, string>): SelectMenuOption<T>[] {
  return values.map((v) => ({
    value: v,
    label: label(v),
    icon: <span className="w-2 h-2 mx-[3px] shrink-0 rounded-full" style={{ background: color[v] }} aria-hidden="true" />,
  }));
}
