"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useEditor, EditorContent, type Editor } from "@tiptap/react";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCursor from "@tiptap/extension-collaboration-cursor";
import Placeholder from "@tiptap/extension-placeholder";
import { Trash2 } from "lucide-react";
import * as Y from "yjs";
import { imageFiles, pastedImages } from "@/components/shared/ImageAttachments";
import { useConfirm } from "@/components/ui";
import { cn } from "@/lib/utils";
import { matchCommands, type InsertCommand } from "./commands";
import type { CollabProvider } from "./DocEditor";
import { docExtensions } from "./extensions";

interface PageEditorProps {
  pageId: string;
  isFirst: boolean;
  doc: Y.Doc;
  provider: CollabProvider;
  currentUser: { name: string; color: string };
  initialHtml: string;
  /** `mine` is false when the change came from someone else on the page. */
  onUpdate: (pageId: string, html: string, mine: boolean) => void;
  onFocus: (editor: Editor) => void;
  /** The editor once it exists, and null when it goes. */
  onEditor: (pageId: string, editor: Editor | null) => void;
  onImages: (editor: Editor, files: File[]) => void;
  onPickImage: (editor: Editor) => void;
  onDelete: (pageId: string) => void;
}

type Slash = { from: number; to: number; query: string; left: number; top: number; up: boolean };

/** "/tab" being typed at the start of a line or after a space, and where on screen it is. */
function slashAt(editor: Editor): Slash | null {
  const { selection } = editor.state;
  const { $from } = selection;
  if (!selection.empty || !$from.parent.isTextblock || $from.parent.type.name === "codeBlock") return null;
  const before = $from.parent.textBetween(0, $from.parentOffset, undefined, "\ufffc");
  const m = /(?:^|\s)\/([a-z0-9 ]{0,20})$/i.exec(before);
  if (!m || / $/.test(m[1]!)) return null;
  const from = $from.pos - m[1]!.length - 1;
  const at = editor.view.coordsAtPos(from);
  const up = at.bottom + 300 > window.innerHeight && at.top > 300;
  return { from, to: $from.pos, query: m[1]!, left: Math.min(at.left, window.innerWidth - 270), top: up ? at.top - 6 : at.bottom + 6, up };
}

export default function PageEditor({ pageId, isFirst, doc, provider, currentUser, initialHtml, onUpdate, onFocus, onEditor, onImages, onPickImage, onDelete }: PageEditorProps) {
  const { confirm: ask, dialog: confirmDialog } = useConfirm();
  const [slash, setSlash] = useState<Slash | null>(null);
  const [index, setIndex] = useState(0);
  /** Escape hides the menu for this "/" until it's typed again. */
  const dismissed = useRef<number | null>(null);
  const items = slash ? matchCommands(slash.query) : [];
  const editorRef = useRef<Editor | null>(null);

  const choose = useCallback(
    (c: InsertCommand, s: Slash) => {
      const editor = editorRef.current;
      if (!editor) return;
      setSlash(null);
      editor.chain().focus().deleteRange({ from: s.from, to: s.to }).run();
      c.run(editor, () => onPickImage(editor));
    },
    [onPickImage],
  );
  const onKey = (e: KeyboardEvent): boolean => {
    if (!slash || items.length === 0) return false;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      setIndex((i) => (i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length);
      return true;
    }
    if (e.key === "Enter" || e.key === "Tab") {
      choose(items[index] ?? items[0]!, slash);
      return true;
    }
    if (e.key === "Escape") {
      dismissed.current = slash.from;
      setSlash(null);
      return true;
    }
    return false;
  };
  const onKeyRef = useRef(onKey);
  onKeyRef.current = onKey;
  const onImagesRef = useRef(onImages);
  onImagesRef.current = onImages;

  const trackSlash = (editor: Editor) => {
    const next = editor.isFocused ? slashAt(editor) : null;
    if (!next) dismissed.current = null;
    setSlash(next && dismissed.current !== next.from ? next : null);
  };

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      ...docExtensions({ history: false }),
      Placeholder.configure({ placeholder: ({ node }) => (node.type.name === "heading" ? "Heading" : "Write something, or type / to insert") }),
      Collaboration.configure({ document: doc, field: pageId }),
      CollaborationCursor.configure({ provider, user: { name: currentUser.name, color: currentUser.color } }),
    ],
    editorProps: {
      attributes: { class: "doc-body prose focus:outline-none max-w-none w-full min-h-[45vh]", "aria-label": "Page text" },
      handleKeyDown: (_view, e) => onKeyRef.current(e),
      handlePaste: (_view, e) => {
        const files = pastedImages(e.clipboardData);
        if (files.length === 0 || !editorRef.current) return false;
        onImagesRef.current(editorRef.current, files);
        return true;
      },
      handleDrop: (view, e) => {
        const files = imageFiles(e.dataTransfer?.files);
        if (files.length === 0 || !editorRef.current) return false;
        e.preventDefault();
        const at = view.posAtCoords({ left: e.clientX, top: e.clientY });
        if (at) editorRef.current.commands.setTextSelection(at.pos);
        onImagesRef.current(editorRef.current, files);
        return true;
      },
    },
    onUpdate: ({ editor, transaction }) => {
      // Undo also arrives through the shared document, but it is this person's own change.
      const sync = transaction.getMeta("y-sync$") as { isChangeOrigin?: boolean; isUndoRedoOperation?: boolean } | undefined;
      onUpdate(pageId, editor.getHTML(), !sync?.isChangeOrigin || !!sync.isUndoRedoOperation);
      trackSlash(editor);
    },
    onSelectionUpdate: ({ editor }) => trackSlash(editor),
    onFocus: ({ editor }) => onFocus(editor),
    onBlur: () => setSlash(null),
  });
  editorRef.current = editor;
  useEffect(() => setIndex(0), [slash?.query]);
  // The menu is placed on screen, so scrolling the page would leave it behind.
  const slashOpen = slash !== null;
  useEffect(() => {
    if (!slashOpen) return;
    const hide = (e: Event) => !(e.target instanceof HTMLElement && e.target.closest("[data-slash-menu]")) && setSlash(null);
    window.addEventListener("scroll", hide, true);
    return () => window.removeEventListener("scroll", hide, true);
  }, [slashOpen]);

  // Seed from the saved HTML once, only when the shared document has nothing for this page yet
  // (e.g. a page created before live collaboration was switched on). Only the first person
  // on the page does it; anyone already here would have seeded it, and two seeds would duplicate the text.
  const seeded = useRef(false);
  useEffect(() => {
    if (!editor || seeded.current) return;
    seeded.current = true;
    const aw = provider.awareness;
    const othersHere = aw ? [...aw.getStates().keys()].some((id) => id !== aw.clientID) : false;
    if (initialHtml && !othersHere && doc.getXmlFragment(pageId).length === 0) editor.commands.setContent(initialHtml);
  }, [editor, doc, pageId, initialHtml, provider]);

  useEffect(() => {
    if (!editor) return;
    onEditor(pageId, editor);
    return () => onEditor(pageId, null);
  }, [editor, pageId, onEditor]);

  const handleDelete = async () => {
    if (!editor) return;
    if (editor.getText().trim() || editor.getHTML().includes("<img")) {
      const ok = await ask({ title: "Delete this sheet?", description: "It has content. This can't be undone.", confirmLabel: "Delete sheet", danger: true });
      if (!ok) return;
    }
    onDelete(pageId);
  };

  return (
    <div className={cn("relative group/sheet", !isFirst && "mt-10 pt-10 border-t border-surface-border")}>
      {!isFirst && (
        <button
          type="button"
          onClick={handleDelete}
          className="absolute top-3 right-0 p-1.5 text-muted-foreground hover:text-danger hover:bg-red-500/10 rounded-md opacity-0 group-hover/sheet:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity"
          title="Delete this sheet"
          aria-label="Delete this sheet"
        >
          <Trash2 size={16} />
        </button>
      )}
      <EditorContent editor={editor} />
      {slash && items.length > 0 && (
        <div
          data-slash-menu
          role="listbox"
          aria-label="Insert"
          style={{ left: slash.left, top: slash.top }}
          className={cn("fixed z-dropdown w-64 max-h-72 overflow-y-auto rounded-xl border border-surface-border bg-popover p-1.5 shadow-pop", slash.up && "-translate-y-full")}
        >
          {items.map((c, i) => (
            <button
              key={c.id}
              type="button"
              role="option"
              aria-selected={i === index}
              ref={i === index ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(c, slash);
              }}
              onMouseEnter={() => setIndex(i)}
              className={cn("w-full flex items-center gap-2.5 px-2 py-1.5 rounded-md text-left", i === index && "bg-surface-hover")}
            >
              <span className="h-8 w-8 shrink-0 rounded-md border border-surface-border bg-surface-elevated flex items-center justify-center text-muted-foreground">{c.icon}</span>
              <span className="min-w-0">
                <span className="block text-sm text-foreground">{c.label}</span>
                <span className="block text-xs text-muted-foreground truncate">{c.hint}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      {confirmDialog}
    </div>
  );
}
