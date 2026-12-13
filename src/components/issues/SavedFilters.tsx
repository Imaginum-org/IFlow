"use client";

/**
 * Saved filters for a list (W3): apply one, save the current view (privately or for the team),
 * delete your own. Shared filters show to everyone who can open the board.
 */
import { useState } from "react";
import { Bookmark, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { Button, Input, Popover, Spinner } from "@/components/ui";
import { deleteSavedFilter, listSavedFilters, saveFilter, type SavedFilterView } from "@/server/actions/filter.actions";

export function SavedFilters({ boardId, query, onApply }: { boardId: string | null; query: string; onApply: (query: string) => void }) {
  const [items, setItems] = useState<SavedFilterView[] | null>(null);
  const [name, setName] = useState("");
  const [shared, setShared] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const res = await listSavedFilters({ boardId });
    if (res.success) setItems(res.data);
    else toast.error(res.error);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    const res = await saveFilter({ boardId, name: name.trim(), query, shared });
    setBusy(false);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    toast.success(shared ? `Saved "${res.data.name}" for the team` : `Saved "${res.data.name}"`);
    setName("");
    setShared(false);
    setItems((list) => [...(list ?? []), res.data].sort((a, b) => a.name.localeCompare(b.name)));
  };

  const remove = async (f: SavedFilterView) => {
    const res = await deleteSavedFilter({ filterId: f.id });
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    setItems((list) => (list ?? []).filter((x) => x.id !== f.id));
    toast.success(`Deleted "${f.name}"`);
  };

  return (
    <Popover
      label="Saved filters"
      align="end"
      className="w-80 p-2"
      onOpenChange={(open) => open && load()}
      trigger={(p) => (
        <Button {...p} size="sm">
          <Bookmark size={14} />
          Saved filters
        </Button>
      )}
    >
      {items === null ? (
        <div className="py-4 flex justify-center">
          <Spinner />
        </div>
      ) : items.length === 0 ? (
        <p className="px-2 py-2 text-sm text-muted-foreground">No saved filters yet. Set some filters, then save them here.</p>
      ) : (
        <ul className="max-h-64 overflow-y-auto">
          {items.map((f) => (
            <li key={f.id} className="flex items-center gap-1 group">
              <button
                type="button"
                onClick={() => onApply(f.query)}
                className={`flex-1 min-w-0 flex items-center gap-2 px-2 py-1.5 rounded-md text-sm text-left hover:bg-surface-hover ${f.query === query ? "font-medium text-foreground" : "text-foreground"}`}
                title={f.mine ? undefined : `Shared by ${f.ownerName}`}
              >
                <span className="truncate">{f.name}</span>
                {f.shared && <Users size={12} className="flex-shrink-0 text-muted-foreground" aria-label="Shared with the team" />}
                {!f.mine && <span className="ml-auto text-2xs text-muted-foreground truncate">{f.ownerName}</span>}
              </button>
              {f.mine && (
                <button
                  type="button"
                  onClick={() => remove(f)}
                  className="h-7 w-7 flex-shrink-0 flex items-center justify-center rounded-md text-muted-foreground hover:text-red-500 hover:bg-red-500/10"
                  aria-label={`Delete saved filter ${f.name}`}
                >
                  <Trash2 size={13} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={save} className="mt-2 pt-2 border-t border-surface-border space-y-2">
        <label htmlFor="save-filter-name" className="block px-0.5 text-xs text-muted-foreground">
          Save the current filters
        </label>
        <div className="flex gap-1.5">
          <Input id="save-filter-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, e.g. My open bugs" maxLength={60} className="h-8" />
          <Button size="sm" variant="primary" type="submit" loading={busy} disabled={!name.trim()}>
            Save
          </Button>
        </div>
        <label className="flex items-center gap-2 px-0.5 text-sm text-foreground cursor-pointer">
          <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} className="accent-[hsl(var(--primary))]" />
          Share with the team
        </label>
      </form>
    </Popover>
  );
}
