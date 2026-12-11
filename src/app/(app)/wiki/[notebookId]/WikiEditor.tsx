"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { updateNotebookContent } from "@/server/actions/wiki.actions";
import Toolbar from "./Toolbar";
import PageEditor from "./PageEditor";
import { Plus, RotateCw } from "lucide-react";
import { type Editor } from "@tiptap/react";

interface WikiEditorProps {
  notebookId: string;
  initialContent: string;
  currentUser: { id: string; name: string; color: string };
  /** wss:// URL of services/realtime; null = no live collaboration (single editor). */
  realtimeUrl: string | null;
}

/** What the editors need from a provider: cursor/presence state and a way to shut down. */
export type CollabProvider = { awareness: Awareness | null; destroy(): void };

/** Short-lived ticket for this notebook; the app only issues it for notebooks in your company. */
async function fetchRealtimeToken(notebookId: string): Promise<string> {
  const res = await fetch(`/api/realtime/token?notebookId=${encodeURIComponent(notebookId)}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`realtime token: ${res.status}`);
  const { token } = (await res.json()) as { token: string };
  return token;
}

export default function WikiEditor({
  notebookId,
  initialContent,
  currentUser,
  realtimeUrl,
}: WikiEditorProps) {
  const [status, setStatus] = useState<"connecting" | "connected" | "disconnected" | "offline">(realtimeUrl ? "connecting" : "offline");
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  // Save pipeline (FE-12): one request at a time; edits made while saving trigger another
  // save; failures keep the edits dirty and offer a retry.
  const [saveState, setSaveState] = useState<"saved" | "pending" | "saving" | "error">("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const dirtyRef = useRef(false);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);

  const [setup, setSetup] = useState<{ doc: Y.Doc; provider: CollabProvider } | null>(null);
  // Editors are created only after the first sync, so they start from the shared state, not a blank one.
  const [synced, setSynced] = useState(false);
  const [activeEditor, setActiveEditor] = useState<Editor | null>(null);
  
  // We use pageIds to robustly map pages and handle deletions without shifting indexes
  const [pageIds, setPageIds] = useState<string[]>([]);
  const parseInitialContent = (content: string) => {
    try {
      if (content.trim().startsWith("[")) {
        const parsed = JSON.parse(content);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const htmlMap: Record<string, string> = {};
          parsed.forEach((html, i) => htmlMap[`page-${i}`] = typeof html === "string" ? html : "");
          return htmlMap;
        } else if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          // Only accept plain string-valued maps (reject null/arrays/objects)
          const clean: Record<string, string> = {};
          for (const [k, v] of Object.entries(parsed)) {
            if (typeof v === "string") clean[k] = v;
          }
          if (Object.keys(clean).length > 0) return clean;
        }
      } else if (content.trim().startsWith("{")) {
        const parsed = JSON.parse(content);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          const clean: Record<string, string> = {};
          for (const [k, v] of Object.entries(parsed)) {
            if (typeof v === "string") clean[k] = v;
          }
          if (Object.keys(clean).length > 0) return clean;
        }
      }
    } catch (e) {
      // Fallback
    }
    return { "page-0": content || "" };
  };

  const [initialHtmlArray, setInitialHtmlArray] = useState<Record<string, string>>(() => parseInitialContent(initialContent));
  const latestHtmlRef = useRef<Record<string, string>>(initialHtmlArray);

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
      const r = await updateNotebookContent(notebookId, JSON.stringify(latestHtmlRef.current), { live: !!realtimeUrl });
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
  }, [notebookId, realtimeUrl]);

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
    if (typeof window === "undefined") return;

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
          ids = keys.sort((a, b) => {
            const numA = parseInt(a.replace("page-", "") || "0");
            const numB = parseInt(b.replace("page-", "") || "0");
            return numA - numB;
          });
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
        name: `notebook:${notebookId}`,
        document: doc,
        token: () => fetchRealtimeToken(notebookId),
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
      initPageIdsIfEmpty();
      syncPageIds();
      setSynced(true);
    }
    setSetup({ doc, provider });

    return () => {
      // Switching notebooks: send pending edits for this one before tearing down.
      if (dirtyRef.current) void saveNowRef.current();
      metadata.unobserve(syncPageIds);
      provider.destroy();
      doc.destroy();
    };
  }, [notebookId, realtimeUrl]);

  const handleUpdate = useCallback((pageId: string, html: string) => {
    latestHtmlRef.current = {
      ...latestHtmlRef.current,
      [pageId]: html
    };

    dirtyRef.current = true;
    if (!inFlightRef.current) setSaveState((s) => (s === "error" ? s : "pending"));
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(() => void saveNowRef.current(), 2000);
  }, []);

  const handleAddPage = () => {
    if (!setup || pageIds.length >= 5) return;
    const metadata = setup.doc.getMap("metadata");
    const newId = `page-${Date.now()}`;
    metadata.set("pageIds", [...pageIds, newId]);
  };

  const handleDeletePage = (pageId: string) => {
    if (!setup || pageIds.length <= 1) return;
    const metadata = setup.doc.getMap("metadata");
    const newPageIds = pageIds.filter(id => id !== pageId);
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
      <div className="flex-1 overflow-y-auto px-4 md:px-8 py-8 custom-scrollbar">
        {activeEditor && <Toolbar editor={activeEditor} />}
        
        <div className="flex flex-col pb-32 items-center">
          {setup && synced ? (
            pageIds.map((pageId, i) => (
              <PageEditor
                key={pageId}
                pageId={pageId}
                isFirst={i === 0}
                doc={setup.doc}
                provider={setup.provider}
                currentUser={currentUser}
                initialHtml={initialHtmlArray[pageId] || ""}
                onUpdate={handleUpdate}
                onFocus={setActiveEditor}
                onDelete={handleDeletePage}
              />
            ))
          ) : (
            // Loading skeleton
            <div className="bg-surface-elevated shadow-card rounded-xl p-8 sm:p-12 md:p-16 min-h-[800px] border border-surface-border animate-pulse flex flex-col gap-4 w-full max-w-4xl mx-auto">
              <div className="h-10 bg-surface-base rounded w-1/3"></div>
              <div className="h-4 bg-surface-base rounded w-full"></div>
              <div className="h-4 bg-surface-base rounded w-5/6"></div>
              <div className="h-4 bg-surface-base rounded w-4/6"></div>
            </div>
          )}

          {setup && synced && (
            <button
              onClick={handleAddPage}
              disabled={pageIds.length >= 5}
              className={`mt-4 flex items-center justify-center gap-2 px-6 py-3 rounded-xl border border-dashed border-surface-border font-medium transition-all w-full max-w-4xl ${
                pageIds.length >= 5 
                  ? "text-muted-foreground opacity-50 cursor-not-allowed" 
                  : "text-muted-foreground hover:text-foreground hover:border-foreground/20 hover:bg-primary/5 bg-surface-elevated"
              }`}
            >
              <Plus size={18} />
              {pageIds.length >= 5 ? "Maximum of 5 pages reached" : "Add Page"}
            </button>
          )}
        </div>
      </div>
      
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

      {/* CSS for Cursors */}
      <style dangerouslySetInnerHTML={{__html: `
        .collaboration-cursor__caret {
          border-left: 2px solid;
          border-right: 2px solid;
          margin-left: -2px;
          margin-right: -2px;
          pointer-events: none;
          position: relative;
          word-break: normal;
        }
        .collaboration-cursor__label {
          border-radius: 4px 4px 4px 0;
          color: #fff;
          font-size: 11px;
          font-weight: 600;
          left: -2px;
          line-height: normal;
          padding: 2px 6px;
          position: absolute;
          top: -1.8em;
          user-select: none;
          white-space: nowrap;
        }
        .ProseMirror p.is-editor-empty:first-child::before {
          color: #9CA3AF;
          content: attr(data-placeholder);
          float: left;
          height: 0;
          pointer-events: none;
        }
      `}} />
    </div>
  );
}
