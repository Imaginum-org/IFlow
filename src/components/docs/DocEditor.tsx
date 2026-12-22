"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { toast } from "sonner";
import { uploadImage } from "@/components/shared/ImageAttachments";
import { EditorSkeleton } from "@/components/shared/Skeletons";
import { parseDocContent, sheetOrder } from "@/lib/docs/rules";
import { getDocContent, saveDocContent } from "@/server/actions/doc.actions";
import Toolbar from "./Toolbar";
import PageEditor from "./PageEditor";
import { ImagePlus, RotateCw } from "lucide-react";
import { type Editor } from "@tiptap/react";

/** What the page around the editor can ask of it. */
export type DocEditorHandle = {
  /** The whole page as HTML, with the latest edits. */
  html(): string;
  /** Sends unsaved edits now. False when they couldn't be saved. */
  flush(): Promise<boolean>;
  /** Replaces the text for everyone on the page. */
  replace(html: string): void;
};

interface DocEditorProps {
  docId: string;
  initialContent: string;
  currentUser: { id: string; name: string; color: string };
  /** wss:// URL of services/realtime; null = no live collaboration (single editor). */
  realtimeUrl: string | null;
  handleRef: React.RefObject<DocEditorHandle | null>;
  /** Shown above the text: the title. */
  children?: React.ReactNode;
  /** After edits, for the outline. */
  onChanged?: () => void;
}

/** What the editors need from a provider: cursor/presence state and a way to shut down. */
export type CollabProvider = { awareness: Awareness | null; destroy(): void };

/** Short-lived ticket for this page; the app only issues it for pages in your company. */
async function fetchRealtimeToken(docId: string): Promise<string> {
  const res = await fetch(`/api/realtime/token?notebookId=${encodeURIComponent(docId)}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`realtime token: ${res.status}`);
  const { token } = (await res.json()) as { token: string };
  return token;
}

export default function DocEditor({ docId, initialContent, currentUser, realtimeUrl, handleRef, children, onChanged }: DocEditorProps) {
  const [status, setStatus] = useState<"connecting" | "connected" | "disconnected" | "offline">(realtimeUrl ? "connecting" : "offline");
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  // Save pipeline (FE-12): one request at a time; edits made while saving trigger another
  // save; failures keep the edits dirty and offer a retry.
  const [saveState, setSaveState] = useState<"saved" | "pending" | "saving" | "error">("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const backupRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirtyRef = useRef(false);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);

  const [setup, setSetup] = useState<{ doc: Y.Doc; provider: CollabProvider } | null>(null);
  // Editors are created only after the first sync, so they start from the shared state, not a blank one.
  const [synced, setSynced] = useState(false);
  const [activeEditor, setActiveEditor] = useState<Editor | null>(null);
  
  // We use pageIds to robustly map pages and handle deletions without shifting indexes
  const [pageIds, setPageIds] = useState<string[]>([]);
  const [initialHtml, setInitialHtml] = useState<Record<string, string>>(() => parseDocContent(initialContent));
  const editors = useRef(new Map<string, Editor>());
  const [uploading, setUploading] = useState(0);
  const imageInput = useRef<HTMLInputElement>(null);
  const imageTarget = useRef<Editor | null>(null);
  const latestHtmlRef = useRef<Record<string, string>>(initialHtml);

  const setSave = (state: "saved" | "pending" | "saving" | "error", error: string | null = null) => {
    if (!mountedRef.current) return;
    setSaveState(state);
    setSaveError(error);
  };

  /** Write the latest HTML now. Safe to call any time; coalesces with an in-flight save. */
  const saveNow = useCallback(async (): Promise<void> => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }
    if (!dirtyRef.current) return;
    if (inFlightRef.current) return; // the running save re-checks dirtyRef when it finishes
    inFlightRef.current = true;
    dirtyRef.current = false;
    setSave("saving");
    let failed: string | null = null;
    try {
      const r = await saveDocContent({ id: docId, content: JSON.stringify(latestHtmlRef.current) });
      if (!r.success) failed = r.error || "Couldn't save.";
    } catch {
      failed = "You're offline or the server didn't answer.";
    }
    inFlightRef.current = false;
    if (failed) {
      dirtyRef.current = true;
      setSave("error", failed);
      return;
    }
    if (dirtyRef.current) {
      // Edited while the request was running: save again.
      void saveNow();
    } else {
      setSave("saved");
    }
  }, [docId]);

  const saveNowRef = useRef(saveNow);
  saveNowRef.current = saveNow;

  // Flush when the tab is hidden or the page is being left, and warn before unloading with
  // unsaved edits (a request started during unload may not complete).
  useEffect(() => {
    mountedRef.current = true;
    const flush = () => {
      if (dirtyRef.current) void saveNowRef.current();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current || inFlightRef.current) {
        flush();
        e.preventDefault();
        e.returnValue = "";
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", onBeforeUnload);
      // Unmount (client-side navigation): send what's pending; the request outlives the component.
      mountedRef.current = false;
      flush();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const doc = new Y.Doc();
    const metadata = doc.getMap("metadata");

    // The page list starts from the saved HTML only once the shared state has
    // arrived; writing it earlier could overwrite pages added by someone else.
    const initPageIdsIfEmpty = () => {
      let ids = metadata.get("pageIds") as string[];
      if (!ids || ids.length === 0) {
        // Use exact keys stored in our Postgres DB JSON so deleted pages don't resurrect
        const keys = Object.keys(latestHtmlRef.current);
        const legacyCount = metadata.get("pageCount") as number;
        
        if (keys.length > 0) {
          ids = sheetOrder(keys);
        } else if (legacyCount && legacyCount > 0) {
          ids = Array.from({ length: legacyCount }).map((_, i) => `page-${i}`);
        } else {
          ids = ["page-0"];
        }
        
        metadata.set("pageIds", ids);
      }
    };
    const syncPageIds = () => {
      const ids = metadata.get("pageIds") as string[] | undefined;
      if (ids && ids.length) setPageIds([...ids]);
    };
    metadata.observe(syncPageIds);

    let provider: CollabProvider;
    if (realtimeUrl) {
      provider = new HocuspocusProvider({
        url: realtimeUrl,
        name: `notebook:${docId}`,
        document: doc,
        token: () => fetchRealtimeToken(docId),
        onStatus: ({ status }) => setStatus(status as "connecting" | "connected" | "disconnected"),
        onAuthenticationFailed: () => setStatus("disconnected"),
        onSynced: () => {
          initPageIdsIfEmpty();
          syncPageIds();
          setSynced(true);
        },
      });
    } else {
      const awareness = new Awareness(doc);
      provider = { awareness, destroy: () => awareness.destroy() };
      // Coming back to a page within 30 seconds can show the browser's earlier copy of it, and there
      // is no shared state to correct that here: start from what's saved now.
      void getDocContent({ id: docId })
        .catch(() => null)
        .then((res) => {
          if (cancelled) return;
          if (res?.success) {
            const fresh = parseDocContent(res.data.content);
            latestHtmlRef.current = fresh;
            setInitialHtml(fresh);
          }
          initPageIdsIfEmpty();
          syncPageIds();
          setSynced(true);
        });
    }
    setSetup({ doc, provider });

    return () => {
      cancelled = true;
      if (backupRef.current) clearTimeout(backupRef.current);
      // Switching pages: send pending edits for this one before tearing down.
      if (dirtyRef.current) void saveNowRef.current();
      metadata.unobserve(syncPageIds);
      provider.destroy();
      doc.destroy();
    };
  }, [docId, realtimeUrl]);

  const handleUpdate = useCallback((pageId: string, html: string, mine: boolean) => {
    latestHtmlRef.current = {
      ...latestHtmlRef.current,
      [pageId]: html
    };

    onChangedRef.current?.();

    // Someone else's change: their browser saves it, under their name. This one only steps in
    // later, in case theirs couldn't (the server ignores a save that changes nothing).
    if (backupRef.current) clearTimeout(backupRef.current);
    if (!mine && !dirtyRef.current) {
      backupRef.current = setTimeout(() => {
        dirtyRef.current = true;
        void saveNowRef.current();
      }, 10_000);
      return;
    }

    dirtyRef.current = true;
    if (!inFlightRef.current) setSaveState((s) => (s === "error" ? s : "pending"));
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(() => void saveNowRef.current(), 2000);
  }, []);
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;

  const handleEditor = useCallback((pageId: string, editor: Editor | null) => {
    if (editor) editors.current.set(pageId, editor);
    else editors.current.delete(pageId);
    // The toolbar is there from the start, not only after the first click into the text.
    setActiveEditor((current) => (current && !current.isDestroyed && [...editors.current.values()].includes(current) ? current : (editors.current.values().next().value ?? null)));
    onChangedRef.current?.();
  }, []);

  /** Uploads pictures and puts each one where the cursor is by then. */
  const addImages = useCallback(async (editor: Editor, files: File[]) => {
    setUploading((n) => n + files.length);
    for (const file of files) {
      try {
        const src = await uploadImage(file);
        if (!editor.isDestroyed) editor.commands.insertContentAt(editor.state.selection.to, { type: "image", attrs: { src, alt: file.name.replace(/\.[a-z0-9]+$/i, "") } });
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "The image didn't upload");
      }
      if (mountedRef.current) setUploading((n) => n - 1);
    }
  }, []);
  const pickImage = useCallback((editor: Editor) => {
    imageTarget.current = editor;
    imageInput.current?.click();
  }, []);

  const currentHtml = () => pageIds.map((id) => editors.current.get(id)?.getHTML() ?? latestHtmlRef.current[id] ?? "").join("<hr>");
  handleRef.current = {
    html: currentHtml,
    async flush() {
      for (let i = 0; i < 50 && (dirtyRef.current || inFlightRef.current); i++) {
        if (inFlightRef.current) await new Promise((r) => setTimeout(r, 200));
        else {
          await saveNow();
          if (dirtyRef.current && !inFlightRef.current) return false;
        }
      }
      return !dirtyRef.current && !inFlightRef.current;
    },
    replace(html) {
      const [first, ...rest] = pageIds;
      rest.forEach(handleDeletePage);
      if (first) editors.current.get(first)?.commands.setContent(html, true);
    },
  };
  useEffect(() => () => void (handleRef.current = null), [handleRef]);

  const handleDeletePage = (pageId: string) => {
    if (!setup) return;
    const metadata = setup.doc.getMap("metadata");
    const now = (metadata.get("pageIds") as string[] | undefined) ?? pageIds;
    if (now.length <= 1) return;
    const newPageIds = now.filter(id => id !== pageId);
    metadata.set("pageIds", newPageIds);

    // Drop the page's Yjs content too — otherwise the deleted text keeps
    // syncing to peers and can resurrect the page.
    try {
      const frag = setup.doc.getXmlFragment(pageId);
      if (frag.length > 0) frag.delete(0, frag.length);
    } catch {
      // Non-fatal: Postgres + pageIds already reflect the deletion
    }

    // Also remove it from local HTML cache
    const updatedHtml = { ...latestHtmlRef.current };
    delete updatedHtml[pageId];
    latestHtmlRef.current = updatedHtml;

    dirtyRef.current = true;
    void saveNow();
  };

  return (
    <div className="h-full flex flex-col relative">
      <div className="flex-1 overflow-y-auto custom-scrollbar" data-doc-scroll>
        {activeEditor && !activeEditor.isDestroyed ? (
          <Toolbar editor={activeEditor} onPickImage={() => pickImage(activeEditor)} />
        ) : (
          <div className="h-[45px] border-b border-surface-border bg-surface-elevated" aria-hidden />
        )}
        <div className="w-full max-w-3xl mx-auto px-5 sm:px-8 pt-8 pb-32">
          {setup && synced ? (
            <>
              {children}
              {pageIds.map((pageId, i) => (
                <PageEditor
                  key={pageId}
                  pageId={pageId}
                  isFirst={i === 0}
                  doc={setup.doc}
                  provider={setup.provider}
                  currentUser={currentUser}
                  initialHtml={initialHtml[pageId] || ""}
                  onUpdate={handleUpdate}
                  onFocus={setActiveEditor}
                  onEditor={handleEditor}
                  onImages={addImages}
                  onPickImage={pickImage}
                  onDelete={handleDeletePage}
                />
              ))}
            </>
          ) : (
            <EditorSkeleton />
          )}
        </div>
      </div>
      <input
        ref={imageInput}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (imageTarget.current && files.length) void addImages(imageTarget.current, files);
        }}
      />
      {uploading > 0 && (
        <div role="status" className="absolute bottom-14 right-6 flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-full bg-surface-elevated border border-surface-border shadow-sm text-muted-foreground">
          <ImagePlus size={13} /> Uploading {uploading === 1 ? "image" : `${uploading} images`}…
        </div>
      )}

      {/* Save + collaboration status */}
      <div
        className="absolute bottom-4 right-6 flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-full bg-surface-elevated border border-surface-border shadow-sm"
        role="status"
        aria-live="polite"
      >
        {saveState === "error" ? (
          <>
            <span className="w-2 h-2 rounded-full bg-red-500" aria-hidden="true" />
            <span className="text-danger" title={saveError ?? undefined}>
              Not saved
            </span>
            <button
              onClick={() => void saveNow()}
              className="inline-flex items-center gap-1 text-foreground hover:underline focus-visible:outline-none focus-visible:shadow-focus rounded"
            >
              <RotateCw size={11} aria-hidden="true" /> Retry
            </button>
          </>
        ) : (
          <>
            <span
              aria-hidden="true"
              className={`w-2 h-2 rounded-full ${
                saveState !== "saved"
                  ? "bg-amber-500"
                  : status === "connected"
                    ? "bg-emerald-500"
                    : status === "connecting"
                      ? "bg-amber-500"
                      : status === "offline"
                        ? "bg-muted-foreground"
                        : "bg-red-500"
              }`}
            />
            <span className="text-muted-foreground">
              {saveState === "saving"
                ? "Saving…"
                : saveState === "pending"
                  ? "Unsaved changes"
                  : status === "offline"
                    ? "Saved · live editing off"
                    : status === "connected"
                      ? "Saved · Live"
                      : status === "connecting"
                        ? "Saved · Connecting…"
                        : "Saved · Reconnecting…"}
            </span>
          </>
        )}
      </div>

    </div>
  );
}
