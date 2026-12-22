"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import { FileUp, Library, Search } from "lucide-react";
import { Button, EmptyState, Input, Segmented } from "@/components/ui";
import { ancestorsOf, providerOf } from "@/lib/docs/rules";
import type { DocRow } from "@/lib/docs/select";
import { CreateMenu } from "./CreateDoc";
import { DocMenu, useDocs } from "./DocActions";
import { DocIcon, docTypeLabel } from "./DocIcon";

type Filter = "all" | "page" | "google" | "microsoft" | "file" | "mine";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "page", label: "Pages" },
  { value: "google", label: "Google" },
  { value: "microsoft", label: "Microsoft" },
  { value: "file", label: "Files and links" },
  { value: "mine", label: "Added by me" },
];

function matches(doc: DocRow, filter: Filter, me: string): boolean {
  if (filter === "all") return true;
  if (filter === "mine") return doc.createdById === me;
  if (filter === "page") return doc.kind === "PAGE";
  const provider = doc.kind === "LINK" ? providerOf(doc.url).id : null;
  const office = doc.kind === "FILE" && /^(Word|Excel|PowerPoint)/.test(docTypeLabel(doc));
  if (filter === "microsoft") return provider === "microsoft" || office;
  if (filter === "google") return provider === "google";
  return doc.kind === "FILE" || provider === "other";
}

/** `inBoard`: shown in a board's Docs tab, without the tree beside it. */
export function DocsHome({ projectName, inBoard }: { projectName: string; inBoard?: boolean }) {
  const { docs, me, create } = useDocs();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return docs
      .filter((d) => matches(d, filter, me.id) && (!q || d.title.toLowerCase().includes(q)))
      .sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt));
  }, [docs, query, filter, me.id]);

  return (
    <div className="flex-1 min-w-0 overflow-y-auto custom-scrollbar">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-40">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-foreground">Docs in {projectName}</h2>
            <p className="text-sm text-muted-foreground mt-0.5">Pages written here, Google Docs, Word and files, in one place.</p>
          </div>
          {/* Where the tree is shown (large screens), the button is above it. */}
          <div className={inBoard ? undefined : "lg:hidden"}>
            <CreateMenu onCreate={(kind) => create(kind)} />
          </div>
        </div>

        {docs.length === 0 ? (
          <EmptyState
            className="mt-6"
            icon={<Library />}
            title="No documents yet"
            description="Write a page together, start from a template, or add the Google Docs and Word files you already have."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="primary" onClick={() => create("template")}>Start from a template</Button>
                <Button onClick={() => create("word")}><FileUp size={15} /> Import a Word file</Button>
              </div>
            }
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3 mt-5">
              <div className="relative w-full sm:w-64">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by title" aria-label="Search documents by title" className="!pl-9" />
              </div>
              <div className="max-w-full overflow-x-auto">
                <Segmented aria-label="Show" value={filter} onChange={setFilter} options={FILTERS} />
              </div>
            </div>
            {shown.length === 0 ? (
              <EmptyState className="mt-5" icon={<Search />} title="Nothing matches" description="Try another word or filter." action={<Button onClick={() => { setQuery(""); setFilter("all"); }}>Show everything</Button>} />
            ) : (
              <ul className="mt-5 rounded-xl border border-surface-border bg-surface-elevated divide-y divide-surface-border" aria-label="Documents">
                {shown.map((d) => {
                  const above = ancestorsOf(docs, d.id);
                  return (
                    <li key={d.id} className="group relative flex items-center gap-3 px-4 py-3 hover:bg-surface-hover first:rounded-t-xl last:rounded-b-xl">
                      <DocIcon doc={d} size={20} />
                      <div className="flex-1 min-w-0">
                        <Link href={`/docs/${d.id}`} prefetch={false} className="block truncate text-sm font-medium text-foreground after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:shadow-focus after:rounded-lg">
                          {d.title}
                        </Link>
                        <p className="text-xs text-muted-foreground truncate mt-0.5">
                          {docTypeLabel(d)}
                          {above.length > 0 && ` · in ${above.map((a) => a.title).join(" / ")}`}
                        </p>
                      </div>
                      <p className="hidden sm:block shrink-0 text-xs text-muted-foreground text-right" suppressHydrationWarning>
                        {formatDistanceToNow(new Date(d.updatedAt), { addSuffix: true })}
                        <span className="block">{(d.updatedBy ?? d.createdBy).displayName}</span>
                      </p>
                      <div className="relative">
                        <DocMenu doc={d} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  );
}
