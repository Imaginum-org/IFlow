"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, CircleHelp, CornerDownLeft, Folder, History, Kanban, Keyboard, Layers, Loader2, MessagesSquare, Plus, Search, Sparkles, SquareCheckBig, User } from "lucide-react";
import { readRecentIssues } from "@/lib/shortcuts/recent-issues";
import { OPEN_SHORTCUTS_EVENT } from "./KeyboardShortcuts";
import { OPEN_WHATS_NEW_EVENT } from "./HelpMenu";
import { ARTICLES, helpHref } from "@/lib/help/articles";
import { CREATE_ISSUE_EVENT } from "@/components/board/CreateIssueDialog";
import type { Project } from "@prisma/client";
import { setProjectCookie } from "@/app/(app)/actions";
import { searchEverything } from "@/server/actions/search.actions";
import { SEARCH_MIN_LENGTH, type SearchResults } from "@/lib/search";
import { NAV_GROUPS, PALETTE_EXTRAS, canSeeNavItem } from "./nav-config";
import { useViewer } from "./ViewerContext";
import { Kbd, useModalOverlay } from "@/components/ui";
import { cn } from "@/lib/utils";

type Group = "Recent issues" | "Actions" | "Go to" | "Boards" | "Projects" | "Issues" | "People" | "Docs" | "Page Tracker" | "Messages" | "Guides";

interface Command {
  id: string;
  group: Group;
  label: string;
  /** Secondary text, e.g. the board an issue is on. */
  hint?: string;
  icon: React.ElementType;
  run: () => void;
}

const SEARCH_DEBOUNCE_MS = 200;

/** ⌘K / Ctrl+K: jump to any page, board or project, and search issues, people, wiki, Page Tracker and chat messages. */
export function CommandPalette(props: {
  open: boolean;
  onClose: () => void;
  boards: { id: string; name: string }[];
  projects: Project[];
  activeProjectId: string;
}) {
  // Mounted only while open: each opening starts with an empty query, and the overlay
  // hook (focus trap, Escape, scroll lock, focus return) runs once per opening.
  return props.open ? <PaletteDialog {...props} /> : null;
}

function PaletteDialog({
  onClose,
  boards,
  projects,
  activeProjectId,
}: {
  onClose: () => void;
  boards: { id: string; name: string }[];
  projects: Project[];
  activeProjectId: string;
}) {
  const router = useRouter();
  const viewer = useViewer();
  const viewerId = viewer.id;
  const [query, setQuery] = useState("");
  // Read once per opening: the palette is mounted only while open.
  const [recent] = useState(() => readRecentIssues(viewerId));
  const [index, setIndex] = useState(0);
  const [remote, setRemote] = useState<SearchResults | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef(0);
  const listboxId = useId();
  const optionId = (i: number) => `${listboxId}-opt-${i}`;

  // Escape (top-most overlay only), Tab kept inside, page scroll locked, focus returned on close.
  // The palette's only tab stop is the input, so Tab can't leak to a sheet underneath.
  useModalOverlay(dialogRef, onClose);
  useEffect(() => inputRef.current?.focus(), []);

  const commands = useMemo<Command[]>(() => {
    const go = (href: string) => () => {
      onClose();
      router.push(href);
    };
    const actions: Command[] = [
      {
        id: "action:create-issue",
        group: "Actions",
        label: "Create issue",
        hint: "C",
        icon: Plus,
        run: () => {
          onClose();
          // After the palette has closed, so the dialog's focus trap starts clean.
          setTimeout(() => window.dispatchEvent(new CustomEvent(CREATE_ISSUE_EVENT, { detail: {} })), 0);
        },
      },
      {
        id: "action:shortcuts",
        group: "Actions",
        label: "Keyboard shortcuts",
        hint: "?",
        icon: Keyboard,
        run: () => {
          onClose();
          setTimeout(() => window.dispatchEvent(new CustomEvent(OPEN_SHORTCUTS_EVENT)), 0);
        },
      },
      {
        id: "action:whats-new",
        group: "Actions",
        label: "What’s new in IFlow",
        icon: Sparkles,
        run: () => {
          onClose();
          setTimeout(() => window.dispatchEvent(new CustomEvent(OPEN_WHATS_NEW_EVENT)), 0);
        },
      },
    ];
    const recents: Command[] = recent.map((r) => ({
      id: `recent:${r.id}`,
      group: "Recent issues",
      label: r.title,
      hint: r.key,
      icon: History,
      run: go(`/browse/${encodeURIComponent(r.key)}`),
    }));
    const nav: Command[] = [
      ...[...NAV_GROUPS.flatMap((g) => g.items), ...PALETTE_EXTRAS]
        .filter((i) => canSeeNavItem(i, viewer))
        .map((i) => ({ id: `nav:${i.href}`, group: "Go to" as const, label: i.label, icon: i.icon, run: go(i.href) })),
    ];
    const brd: Command[] = boards.map((b) => ({
      id: `board:${b.id}`,
      group: "Boards",
      label: b.name,
      icon: Kanban,
      run: go(`/board/${b.id}`),
    }));
    const prj: Command[] = projects
      .filter((p) => p.id !== activeProjectId)
      .map((p) => ({
        id: `project:${p.id}`,
        group: "Projects",
        label: `Switch to ${p.name}`,
        icon: Folder,
        run: async () => {
          onClose();
          await setProjectCookie(p.id);
          router.refresh();
        },
      }));
    return [...recents, ...actions, ...nav, ...brd, ...prj];
  }, [recent, boards, projects, activeProjectId, viewer, router, onClose]);

  const trimmed = query.trim();
  const canSearch = trimmed.length >= SEARCH_MIN_LENGTH;

  // Server search (issues, people, wiki, tracker), debounced; late answers to older queries are dropped.
  useEffect(() => {
    const id = ++requestRef.current;
    if (!canSearch) {
      setRemote(null);
      setSearching(false);
      setSearchError(null);
      return;
    }
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const res = await searchEverything({ q: trimmed });
        if (id !== requestRef.current) return;
        if (res.success) {
          setRemote(res.data);
          setSearchError(null);
        } else {
          setRemote(null);
          setSearchError(res.error || "Search isn't available right now.");
        }
      } catch {
        if (id === requestRef.current) setSearchError("Search isn't available right now. Check your connection.");
      } finally {
        if (id === requestRef.current) setSearching(false);
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [trimmed, canSearch]);

  const results = useMemo<Command[]>(() => {
    const q = trimmed.toLowerCase();
    // Recent issues match on their key too ("dev-4").
    const local = q ? commands.filter((c) => c.label.toLowerCase().includes(q) || (c.group === "Recent issues" && c.hint?.toLowerCase().includes(q))) : commands;
    // Guides to IFlow itself come last, and only once someone types what they are after.
    const guides: Command[] =
      q.length < SEARCH_MIN_LENGTH
        ? []
        : ARTICLES.filter((a) => `${a.title} ${a.words ?? ""}`.toLowerCase().includes(q))
            .slice(0, 4)
            .map((a) => ({
              id: `guide:${a.slug}`,
              group: "Guides",
              label: a.title,
              hint: "IFlow docs",
              icon: CircleHelp,
              run: () => {
                onClose();
                window.open(helpHref(a.slug), "_blank", "noopener");
              },
            }));
    if (!remote) return [...local, ...guides];
    const go = (href: string) => () => {
      onClose();
      router.push(href);
    };
    return [
      ...local,
      ...remote.tickets.map((t) => ({ id: `ticket:${t.id}`, group: "Issues" as const, label: t.title, hint: `${t.key} in ${t.boardName}`, icon: SquareCheckBig, run: go(t.href) })),
      ...remote.people.map((p) => ({ id: `person:${p.id}`, group: "People" as const, label: p.displayName, hint: p.username ? `@${p.username}` : undefined, icon: User, run: go(p.href) })),
      ...remote.wiki.map((w) => ({ id: `wiki:${w.id}`, group: "Docs" as const, label: w.title, icon: BookOpen, run: go(w.href) })),
      ...remote.tracker.map((p) => ({ id: `tracker:${p.id}`, group: "Page Tracker" as const, label: p.name, icon: Layers, run: go(p.href) })),
      ...remote.messages.map((m) => ({ id: `message:${m.id}`, group: "Messages" as const, label: m.snippet, hint: `${m.author} in ${m.where}`, icon: MessagesSquare, run: go(m.href) })),
      ...guides,
    ];
  }, [commands, trimmed, remote, onClose, router]);

  // Keep the highlighted row valid as results change.
  useEffect(() => setIndex(0), [trimmed]);
  useEffect(() => {
    if (index > results.length - 1) setIndex(Math.max(0, results.length - 1));
  }, [results.length, index]);

  useEffect(() => {
    document.getElementById(optionId(index))?.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (results.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setIndex((i) => (i + 1) % results.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setIndex((i) => (i - 1 + results.length) % results.length);
    } else if (e.key === "Home" && e.ctrlKey) {
      e.preventDefault();
      setIndex(0);
    } else if (e.key === "End" && e.ctrlKey) {
      e.preventDefault();
      setIndex(results.length - 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      results[index]?.run();
    }
  };

  // Groups for rendering; option indexes stay global so arrows move across groups.
  const groups: { name: Group; items: { cmd: Command; i: number }[] }[] = [];
  results.forEach((cmd, i) => {
    const last = groups[groups.length - 1];
    if (last && last.name === cmd.group) last.items.push({ cmd, i });
    else groups.push({ name: cmd.group, items: [{ cmd, i }] });
  });

  const status = searchError
    ? searchError
    : searching
      ? "Searching…"
      : results.length === 0
        ? `No results for “${trimmed}”`
        : `${results.length} result${results.length === 1 ? "" : "s"}`;

  return (
    <div
      className="fixed inset-0 z-palette bg-black/50 flex items-start justify-center pt-[12vh] px-4 animate-in fade-in"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Search and jump"
        className="w-full max-w-xl bg-surface-elevated border border-surface-border rounded-xl shadow-2xl overflow-hidden outline-none animate-in zoom-in-95 duration-150"
      >
        <div className="flex items-center gap-3 px-4 h-12 border-b border-surface-border">
          {searching ? (
            <Loader2 size={16} className="text-muted-foreground shrink-0 animate-spin" aria-hidden="true" />
          ) : (
            <Search size={16} className="text-muted-foreground shrink-0" aria-hidden="true" />
          )}
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Search issues, people, messages, docs…"
            className="flex-1 bg-transparent text-base text-foreground placeholder:text-tertiary outline-none"
            role="combobox"
            aria-label="Search"
            aria-expanded={results.length > 0}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={results.length > 0 ? optionId(index) : undefined}
            autoComplete="off"
            spellCheck={false}
          />
          <Kbd>esc</Kbd>
        </div>

        {/* Result count / search state for screen readers (the visual list says it already). */}
        <p className="sr-only" aria-live="polite">
          {status}
        </p>

        <div ref={listRef} id={listboxId} role="listbox" aria-label="Results" className="max-h-[50vh] overflow-y-auto p-2 custom-scrollbar">
          {results.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground" role="presentation">
              {searching ? "Searching…" : searchError ?? `No results for “${trimmed}”. Try a different word.`}
            </p>
          ) : (
            groups.map((g) => {
              const headerId = `${listboxId}-${g.name.replace(/\s/g, "")}`;
              return (
                <div key={g.name} role="group" aria-labelledby={headerId}>
                  <p id={headerId} role="presentation" className="px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground">
                    {g.name}
                  </p>
                  {g.items.map(({ cmd, i }) => {
                    const Icon = cmd.icon;
                    const active = i === index;
                    return (
                      <div
                        key={cmd.id}
                        id={optionId(i)}
                        role="option"
                        aria-selected={active}
                        onMouseMove={() => !active && setIndex(i)}
                        // Keep focus in the input when a row is clicked.
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => cmd.run()}
                        className={cn(
                          "w-full flex items-center gap-3 h-9 px-3 rounded-lg text-base cursor-pointer transition-colors",
                          active ? "bg-surface-hover text-foreground" : "text-foreground/90"
                        )}
                      >
                        <Icon size={16} className={cn("shrink-0", active ? "text-primary" : "text-muted-foreground")} aria-hidden="true" />
                        <span className="flex-1 min-w-0 truncate">{cmd.label}</span>
                        {cmd.hint && <span className="shrink-0 max-w-[40%] truncate text-xs text-muted-foreground">{cmd.hint}</span>}
                        {active && <CornerDownLeft size={13} className="shrink-0 opacity-70" aria-hidden="true" />}
                      </div>
                    );
                  })}
                </div>
              );
            })
          )}
          {/* Search failures shouldn't hide the page/board matches that still work. */}
          {results.length > 0 && searchError && (
            <p className="px-3 pt-2 pb-1 text-xs text-warning" role="presentation">
              {searchError}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between px-4 h-9 border-t border-surface-border bg-surface-base/60 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> to move
          </span>
          {!canSearch && trimmed.length > 0 ? (
            <span>Type {SEARCH_MIN_LENGTH} letters to search issues and people</span>
          ) : (
            <span className="flex items-center gap-1.5">
              <Kbd>↵</Kbd> to open
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
