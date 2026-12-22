"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, Library } from "lucide-react";
import { ancestorsOf, childrenByParent } from "@/lib/docs/rules";
import type { DocRow } from "@/lib/docs/select";
import { cn } from "@/lib/utils";
import { CreateMenu } from "./CreateDoc";
import { DocMenu, useDocs } from "./DocActions";
import { DocIcon } from "./DocIcon";

const KEY = "iflow:docs-open";

/** The project's documents as a tree, left of the list and of the open page (large screens). */
export function DocTree({ currentId }: { currentId?: string }) {
  const { docs, create } = useDocs();
  const tree = useMemo(() => childrenByParent(docs), [docs]);
  const [open, setOpen] = useState<Set<string>>(() => new Set(currentId ? [...ancestorsOf(docs, currentId).map((d) => d.id), currentId] : []));
  // What was open last time, on this browser. Read after the first render: the server can't know it.
  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
      if (Array.isArray(saved)) setOpen((o) => new Set([...o, ...saved.filter((x): x is string => typeof x === "string")]));
    } catch {
      /* private mode, or something else wrote there */
    }
  }, []);
  const toggle = (id: string) => {
    const next = new Set(open);
    if (!next.delete(id)) next.add(id);
    setOpen(next);
    try {
      localStorage.setItem(KEY, JSON.stringify([...next].slice(-300)));
    } catch {
      /* not remembered */
    }
  };

  const row = (doc: DocRow, depth: number): React.ReactNode => {
    const children = tree.get(doc.id) ?? [];
    const isOpen = open.has(doc.id);
    return (
      <li key={doc.id}>
        <div className={cn("group flex items-center gap-0.5 rounded-md pr-1", doc.id === currentId ? "bg-primary/10 text-primary" : "text-foreground/85 hover:bg-surface-hover")} style={{ paddingLeft: depth * 14 }}>
          {children.length > 0 ? (
            <button type="button" onClick={() => toggle(doc.id)} aria-expanded={isOpen} aria-label={`${isOpen ? "Close" : "Open"} ${doc.title}`} className="h-6 w-6 shrink-0 inline-flex items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:shadow-focus">
              <ChevronRight size={14} className={cn("transition-transform", isOpen && "rotate-90")} />
            </button>
          ) : (
            <span className="w-6 shrink-0" />
          )}
          <Link href={`/docs/${doc.id}`} prefetch={false} aria-current={doc.id === currentId ? "page" : undefined} className="flex-1 min-w-0 flex items-center gap-2 py-1.5 text-sm rounded focus-visible:outline-none focus-visible:shadow-focus">
            <DocIcon doc={doc} size={15} />
            <span className="truncate" title={doc.title}>{doc.title}</span>
          </Link>
          <DocMenu doc={doc} className="!h-6 !w-6 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 aria-expanded:opacity-100" />
        </div>
        {isOpen && children.length > 0 && <ul>{children.map((c) => row(c, depth + 1))}</ul>}
      </li>
    );
  };

  return (
    <aside className="hidden lg:flex w-72 shrink-0 flex-col border-r border-surface-border bg-surface-elevated" aria-label="Documents">
      <div className="h-14 shrink-0 flex items-center justify-between gap-2 px-4 border-b border-surface-border">
        <Link href="/docs" className={cn("inline-flex items-center gap-2 text-sm font-semibold rounded focus-visible:outline-none focus-visible:shadow-focus", currentId ? "text-foreground hover:text-primary" : "text-primary")}>
          <Library size={16} /> All docs
        </Link>
        <CreateMenu compact onCreate={(kind) => create(kind)} />
      </div>
      <nav className="flex-1 overflow-y-auto custom-scrollbar p-2 pb-40" aria-label="Document tree">
        {docs.length === 0 ? <p className="px-2 py-3 text-sm text-muted-foreground">Nothing here yet.</p> : <ul>{(tree.get(null) ?? []).map((d) => row(d, 0))}</ul>}
      </nav>
    </aside>
  );
}
