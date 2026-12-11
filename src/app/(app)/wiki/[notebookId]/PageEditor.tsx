"use client";

import { useEditor, EditorContent, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCursor from "@tiptap/extension-collaboration-cursor";
import Placeholder from "@tiptap/extension-placeholder";
import * as Y from "yjs";
import { useEffect, useRef } from "react";
import type { CollabProvider } from "./WikiEditor";

import { Trash2 } from "lucide-react";
import { useConfirm } from "@/components/ui";

interface PageEditorProps {
  pageId: string;
  isFirst: boolean;
  doc: Y.Doc;
  provider: CollabProvider;
  currentUser: { name: string; color: string };
  initialHtml: string;
  onUpdate: (pageId: string, html: string) => void;
  onFocus: (editor: Editor) => void;
  onDelete: (pageId: string) => void;
}

export default function PageEditor({
  pageId,
  isFirst,
  doc,
  provider,
  currentUser,
  initialHtml,
  onUpdate,
  onFocus,
  onDelete,
}: PageEditorProps) {
  const { confirm: ask, dialog: confirmDialog } = useConfirm();

  const editor = useEditor({
    extensions: [
      (StarterKit as any).configure({
        history: false,
      }),
      Placeholder.configure({
        placeholder: "Start writing...",
      }),
      Collaboration.configure({
        document: doc,
        field: pageId,
      }),
      CollaborationCursor.configure({
        provider: provider,
        user: {
          name: currentUser.name,
          color: currentUser.color,
        },
      }),
    ],
    editorProps: {
      attributes: {
        class: "prose prose-sm sm:prose lg:prose-lg xl:prose-xl focus:outline-none max-w-none w-full min-h-[800px]",
      },
    },
    onUpdate: ({ editor }) => {
      onUpdate(pageId, editor.getHTML());
    },
    onFocus: ({ editor }) => {
      onFocus(editor);
    },
  });

  // Seed from the saved HTML once, only when the shared document has nothing for this page yet
  // (e.g. a notebook created before live collaboration was switched on). Only the first person
  // on the page does it; anyone already here would have seeded it, and two seeds would duplicate the text.
  const seeded = useRef(false);
  useEffect(() => {
    if (!editor || seeded.current) return;
    seeded.current = true;
    const aw = provider.awareness;
    const othersHere = aw ? [...aw.getStates().keys()].some((id) => id !== aw.clientID) : false;
    if (initialHtml && !othersHere && doc.getXmlFragment(pageId).length === 0) editor.commands.setContent(initialHtml);
  }, [editor, doc, pageId, initialHtml, provider]);

  // To set the initial active editor when the first page loads
  useEffect(() => {
    if (editor && isFirst && !editor.isFocused) {
      // Just pass it up so toolbar has something by default
      onFocus(editor);
    }
  }, [editor, isFirst, onFocus]);

  const handleDelete = async () => {
    if (!editor) return;
    const text = editor.getText().trim();
    if (text.length > 0) {
      const ok = await ask({
        title: "Delete this page?",
        description: "It has content. This can't be undone.",
        confirmLabel: "Delete page",
        danger: true,
      });
      if (!ok) return;
    }
    onDelete(pageId);
  };

  return (
    <div className="bg-surface-elevated shadow-md rounded-xl p-8 sm:p-12 md:p-16 min-h-[800px] border border-surface-border transition-all mb-8 w-full max-w-4xl mx-auto flex-shrink-0 relative group">
      
      {!isFirst && (
        <button 
          onClick={handleDelete}
          className="absolute top-4 right-4 p-2 text-muted-foreground hover:text-red-500 hover:bg-red-500/10 rounded-lg opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity"
          title="Delete page"
          aria-label="Delete page"
        >
          <Trash2 size={18} />
        </button>
      )}

      {editor ? (
        <EditorContent editor={editor} />
      ) : (
        <div className="animate-pulse flex flex-col gap-4">
          <div className="h-10 bg-surface-base rounded w-1/3"></div>
          <div className="h-4 bg-surface-base rounded w-full"></div>
          <div className="h-4 bg-surface-base rounded w-5/6"></div>
          <div className="h-4 bg-surface-base rounded w-4/6"></div>
        </div>
      )}

      {confirmDialog}
    </div>
  );
}
