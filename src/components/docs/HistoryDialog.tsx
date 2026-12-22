"use client";

import { useEffect, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { format } from "date-fns";
import { toast } from "sonner";
import { Button, Dialog, Spinner } from "@/components/ui";
import { parseDocContent, sheetOrder } from "@/lib/docs/rules";
import { getDocVersion, keepCurrentVersion, listDocVersions, type DocVersionRow } from "@/server/actions/doc.actions";
import { cn } from "@/lib/utils";
import type { DocEditorHandle } from "./DocEditor";
import { docExtensions } from "./extensions";

/** A saved page as one piece of HTML. */
const flat = (content: string) => {
  const pages = parseDocContent(content);
  return sheetOrder(Object.keys(pages)).map((id) => pages[id]).join("<hr>");
};

export default function HistoryDialog({ docId, editor, onClose }: { docId: string; editor: React.RefObject<DocEditorHandle | null>; onClose: () => void }) {
  const [versions, setVersions] = useState<DocVersionRow[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void (async () => {
      await editor.current?.flush();
      const res = await listDocVersions({ id: docId });
      if (!live) return;
      if (!res.success) return setError(res.error);
      setVersions(res.data);
      setSelected(res.data[0]?.id ?? null);
    })().catch(() => live && setError("Couldn't load the history"));
    return () => {
      live = false;
    };
  }, [docId, editor]);

  useEffect(() => {
    if (!selected) return;
    let live = true;
    setHtml(null);
    getDocVersion({ versionId: selected })
      .then((res) => live && (res.success ? setHtml(flat(res.data.content)) : setError(res.error)))
      .catch(() => live && setError("Couldn't load that version"));
    return () => {
      live = false;
    };
  }, [selected]);

  const restore = async () => {
    if (html === null || !editor.current) return;
    setBusy(true);
    try {
      if (!(await editor.current.flush())) throw new Error("The latest edits couldn't be saved, so nothing was changed.");
      const kept = await keepCurrentVersion({ id: docId });
      if (!kept.success) throw new Error(kept.error);
      editor.current.replace(html);
      await editor.current.flush();
      toast.success("Restored. The text it replaced is in the history too.");
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't restore it");
      setBusy(false);
    }
  };

  return (
    <Dialog
      title="Version history"
      description="IFlow keeps the page as it was before each round of edits: the last 30 versions."
      size="xl"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Close</Button>
          {versions && versions.length > 0 && <Button variant="primary" loading={busy} disabled={html === null} onClick={() => void restore()}>Restore this version</Button>}
        </>
      }
    >
      {error && <p role="alert" className="text-sm text-danger mb-3">{error}</p>}
      {!versions && !error && <div className="py-10 flex justify-center"><Spinner /></div>}
      {versions?.length === 0 && <p className="text-sm text-muted-foreground py-6 text-center">No earlier versions yet. The first one is kept when someone edits the page.</p>}
      {versions && versions.length > 0 && (
        <div className="flex flex-col sm:flex-row gap-4">
          <ul className="sm:w-56 shrink-0 max-h-40 sm:max-h-[55vh] overflow-y-auto custom-scrollbar space-y-0.5" aria-label="Versions">
            {versions.map((v) => (
              <li key={v.id}>
                <button type="button" onClick={() => setSelected(v.id)} aria-pressed={selected === v.id} className={cn("w-full text-left px-2.5 py-2 rounded-md focus-visible:outline-none focus-visible:shadow-focus", selected === v.id ? "bg-primary/10" : "hover:bg-surface-hover")}>
                  <span className="block text-sm text-foreground">{format(new Date(v.createdAt), "d MMM yyyy, HH:mm")}</span>
                  <span className="block text-xs text-muted-foreground truncate">{v.editedBy ? `Text by ${v.editedBy.displayName}` : v.title}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="flex-1 min-w-0 sm:max-h-[55vh] overflow-y-auto custom-scrollbar rounded-lg border border-surface-border p-4">{html === null ? <div className="py-10 flex justify-center"><Spinner /></div> : <ReadOnly key={selected} html={html} />}</div>
        </div>
      )}
    </Dialog>
  );
}

function ReadOnly({ html }: { html: string }) {
  const editor = useEditor({
    immediatelyRender: false,
    editable: false,
    extensions: docExtensions({ history: true }),
    content: html,
    editorProps: { attributes: { class: "doc-body prose max-w-none w-full", "aria-label": "Version text" } },
  });
  return <EditorContent editor={editor} />;
}
