"use client";

import { useState } from "react";
import { Button, Dialog } from "@/components/ui";
import { flip } from "@/lib/nav-prefs";
import type { NavGroup } from "./nav-config";

/** Always in the sidebar: the way home, and the way an admin gets to the settings. */
const FIXED = new Set(["/overview", "/admin"]);

/** Choose which pages the sidebar lists; the rest move under "More". */
export function CustomizeSidebar({ groups, hidden, onSave, onClose }: { groups: NavGroup[]; hidden: string[]; onSave: (hidden: string[]) => void; onClose: () => void }) {
  const [off, setOff] = useState(hidden);
  return (
    <Dialog
      title="Customize sidebar"
      description="Pages you untick move under More. This changes only your own sidebar, in this browser."
      onClose={onClose}
      size="sm"
      footer={
        <>
          <Button className="mr-auto" onClick={() => setOff([])} disabled={off.length === 0}>Show everything</Button>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => onSave(off)}>Save</Button>
        </>
      }
    >
      <div className="space-y-4">
        {groups.map((g) => {
          const items = g.items.filter((i) => !FIXED.has(i.href));
          if (items.length === 0) return null;
          return (
            <fieldset key={g.label ?? "main"}>
              <legend className="text-xs font-medium text-muted-foreground mb-1">{g.label ?? "Everyday"}</legend>
              {items.map((i) => (
                <label key={i.href} className="flex items-center gap-2.5 rounded-md px-1.5 min-h-9 text-sm text-foreground cursor-pointer hover:bg-surface-hover">
                  <input type="checkbox" checked={!off.includes(i.href)} onChange={() => setOff((o) => flip(o, i.href))} className="accent-primary w-4 h-4" />
                  <i.icon size={16} strokeWidth={1.75} className="text-muted-foreground" /> {i.label}
                </label>
              ))}
            </fieldset>
          );
        })}
      </div>
    </Dialog>
  );
}
