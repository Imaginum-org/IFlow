"use client";

import { NAV_GROUPS } from "@/components/shared/nav-config";
import { TOOLS, type ToolKey } from "@/lib/tools";

const ICONS = new Map(NAV_GROUPS.flatMap((g) => g.items).map((i) => [i.href, i.icon]));

/** A tool's icon, the same one the sidebar shows. */
export function ToolIcon({ tool, size = 16 }: { tool: ToolKey; size?: number }) {
  const Icon = ICONS.get(TOOLS.find((t) => t.key === tool)!.path);
  return Icon ? <Icon size={size} strokeWidth={1.75} className="shrink-0 text-muted-foreground" /> : null;
}
