"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ExternalLink, FilePlus2, FolderInput, Link2, MoreHorizontal, Pencil, SmilePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, Dialog, Field, IconButton, Input, Menu, MenuItem, MenuSeparator, useConfirm } from "@/components/ui";
import { DOC_ICONS, MAX_DOC_TITLE } from "@/lib/docs/rules";
import type { DocRow } from "@/lib/docs/select";
import { deleteDoc, updateDoc } from "@/server/actions/doc.actions";
import { cn } from "@/lib/utils";
import { CreateDialog, ParentSelect, type CreateKind } from "./CreateDoc";

type Me = { id: string; role: string };
type Ctx = {
  docs: DocRow[];
  me: Me;
  create: (kind: CreateKind, parentId?: string | null) => void;
  edit: (doc: DocRow) => void;
  move: (doc: DocRow) => void;
  remove: (doc: DocRow) => void;
};
const DocsContext = createContext<Ctx | null>(null);
export const useDocs = () => useContext(DocsContext)!;

/** The project's documents and what can be done with them, for the tree, the list and the open page. */
export function DocsProvider({ docs, projectId, me, children }: { docs: DocRow[]; projectId: string; me: Me; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { confirm, dialog } = useConfirm();
  const [creating, setCreating] = useState<{ kind: CreateKind; parentId: string | null } | null>(null);
  const [editing, setEditing] = useState<DocRow | null>(null);
  const [moving, setMoving] = useState<DocRow | null>(null);

  const remove = useCallback(
    async (doc: DocRow) => {
      const children = docs.filter((d) => d.parentId === doc.id).length;
      const what = doc.kind === "LINK" ? "Only the link is removed; the document itself stays where it is." : doc.kind === "FILE" ? "The uploaded file is deleted for everyone." : "The page and its history are deleted for everyone.";
      const ok = await confirm({
        title: doc.kind === "LINK" ? `Remove “${doc.title}”?` : `Delete “${doc.title}”?`,
        description: `${what}${doc.kind === "LINK" ? "" : " This can't be undone."}${children ? ` The ${children === 1 ? "document" : `${children} documents`} under it will move up a level.` : ""}`,
        confirmLabel: doc.kind === "LINK" ? "Remove" : "Delete",
        danger: true,
      });
      if (!ok) return;
      const res = await deleteDoc({ id: doc.id }).catch(() => ({ success: false as const, error: "Couldn't reach the server. Please try again." }));
      if (!res.success) return void toast.error(res.error);
      toast.success(doc.kind === "LINK" ? "Link removed" : "Deleted");
      if (pathname === `/docs/${doc.id}`) router.push(doc.parentId ? `/docs/${doc.parentId}` : "/docs");
      router.refresh();
    },
    [docs, confirm, pathname, router],
  );

  const value = useMemo<Ctx>(
    () => ({ docs, me, create: (kind, parentId = null) => setCreating({ kind, parentId }), edit: setEditing, move: setMoving, remove: (d) => void remove(d) }),
    [docs, me, remove],
  );
  return (
    <DocsContext.Provider value={value}>
      {children}
      {creating && <CreateDialog request={creating} projectId={projectId} docs={docs} onClose={() => setCreating(null)} />}
      {editing && <EditDialog doc={editing} onClose={() => setEditing(null)} />}
      {moving && <MoveDialog doc={moving} docs={docs} onClose={() => setMoving(null)} />}
      {dialog}
    </DocsContext.Provider>
  );
}

function useSave(onClose: () => void) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (input: Parameters<typeof updateDoc>[0]) => {
    setBusy(true);
    const res = await updateDoc(input).catch(() => ({ success: false as const, error: "Couldn't reach the server. Please try again." }));
    setBusy(false);
    if (!res.success) return setError(res.error);
    router.refresh();
    onClose();
  };
  return { busy, error, save };
}

function EditDialog({ doc, onClose }: { doc: DocRow; onClose: () => void }) {
  const [title, setTitle] = useState(doc.title);
  const [icon, setIcon] = useState(doc.icon);
  const [url, setUrl] = useState(doc.url ?? "");
  const { busy, error, save } = useSave(onClose);
  const submit = () => void save({ id: doc.id, title, icon: icon as (typeof DOC_ICONS)[number] | null, ...(doc.kind === "LINK" && url !== doc.url ? { url } : {}) });
  return (
    <Dialog
      title="Title and icon"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={!title.trim()} onClick={submit}>Save</Button>
        </>
      }
    >
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (title.trim() && !busy) submit(); }}>
        <Field label="Title" htmlFor="edit-title">
          <Input id="edit-title" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} maxLength={MAX_DOC_TITLE} />
        </Field>
        {doc.kind === "LINK" && (
          <Field label="Web address" htmlFor="edit-url">
            <Input id="edit-url" value={url} onChange={(e) => setUrl(e.target.value)} maxLength={2000} />
          </Field>
        )}
        <div>
          <p className="text-sm font-medium text-foreground mb-1.5">Icon</p>
          <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Icon">
            {[null, ...DOC_ICONS].map((i) => (
              <button
                key={i ?? "none"}
                type="button"
                role="radio"
                aria-checked={icon === i}
                aria-label={i ?? "No icon"}
                onClick={() => setIcon(i)}
                className={cn("h-9 min-w-9 px-1 rounded-md text-lg focus-visible:outline-none focus-visible:shadow-focus", icon === i ? "bg-primary/15 ring-1 ring-primary" : "hover:bg-surface-hover")}
              >
                {i ?? <span className="text-xs text-muted-foreground px-1">None</span>}
              </button>
            ))}
          </div>
        </div>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}

function MoveDialog({ doc, docs, onClose }: { doc: DocRow; docs: DocRow[]; onClose: () => void }) {
  const [parentId, setParentId] = useState(doc.parentId);
  const { busy, error, save } = useSave(onClose);
  return (
    <Dialog
      title={`Move “${doc.title}”`}
      description="Everything under it moves along."
      onClose={onClose}
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} onClick={() => void save({ id: doc.id, parentId })}>Move</Button>
        </>
      }
    >
      <Field label="Location" htmlFor="move-parent">
        <ParentSelect id="move-parent" docs={docs} movingId={doc.id} value={parentId} onChange={setParentId} />
      </Field>
      {error && <p role="alert" className="text-sm text-danger mt-3">{error}</p>}
    </Dialog>
  );
}

/** The ⋯ menu of one document. `extra` goes on top (what only the open page can do). */
export function DocMenu({ doc, extra, className }: { doc: DocRow; extra?: React.ReactNode; className?: string }) {
  const { me, create, edit, move, remove } = useDocs();
  const canDelete = doc.createdById === me.id || me.role !== "MEMBER";
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}/docs/${doc.id}`);
      toast.success("Link copied");
    } catch {
      toast.error("Your browser didn't allow copying");
    }
  };
  return (
    <Menu
      label={`Actions for ${doc.title}`}
      align="end"
      trigger={(p) => (
        <IconButton {...p} label={`Actions for ${doc.title}`} className={className}>
          <MoreHorizontal size={16} />
        </IconButton>
      )}
    >
      {extra}
      {doc.url && (
        <MenuItem icon={<ExternalLink size={15} />} onSelect={() => window.open(doc.url!, "_blank", "noopener,noreferrer")}>
          {doc.kind === "FILE" ? "Open the file" : "Open the original"}
        </MenuItem>
      )}
      <MenuItem icon={<FilePlus2 size={15} />} onSelect={() => create("blank", doc.id)}>Add a page under it</MenuItem>
      <MenuItem icon={doc.icon ? <Pencil size={15} /> : <SmilePlus size={15} />} onSelect={() => edit(doc)}>Title and icon</MenuItem>
      <MenuItem icon={<FolderInput size={15} />} onSelect={() => move(doc)}>Move</MenuItem>
      <MenuItem icon={<Link2 size={15} />} onSelect={() => void copyLink()}>Copy link</MenuItem>
      {canDelete && (
        <>
          <MenuSeparator />
          <MenuItem danger icon={<Trash2 size={15} />} onSelect={() => remove(doc)}>{doc.kind === "LINK" ? "Remove" : "Delete"}</MenuItem>
        </>
      )}
    </Menu>
  );
}
