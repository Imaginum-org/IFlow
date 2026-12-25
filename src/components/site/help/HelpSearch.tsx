"use client";

/**
 * Search in IFlow's docs. The list of everything (search.json) is fetched the first time someone
 * uses the box, so reading an article costs nothing extra. "/" jumps to the box, as in the app.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { searchHelp, type HelpEntry, type HelpHit } from "@/lib/help/search";
import { isPlainKey, isTyping } from "@/lib/shortcuts";

let cached: Promise<HelpEntry[]> | null = null;
const load = () =>
  (cached ??= fetch("/help/search.json")
    .then((r) => (r.ok ? (r.json() as Promise<HelpEntry[]>) : Promise.reject(new Error("search"))))
    .catch((e) => {
      cached = null; // try again next time
      throw e;
    }));

const href = (h: HelpHit) => `/help/${h.slug}${h.part ? `#${h.part.id}` : ""}`;

export function HelpSearch() {
  const router = useRouter();
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [entries, setEntries] = useState<HelpEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const hits = useMemo(() => (entries ? searchHelp(entries, query) : []), [entries, query]);
  const show = open && query.trim().length > 1 && (!!entries || failed);

  const start = () => {
    setOpen(true);
    if (!entries)
      load().then(
        (e) => {
          setEntries(e);
          setFailed(false);
        },
        () => setFailed(true),
      );
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.shiftKey || !isPlainKey(e) || isTyping(e.target)) return;
      e.preventDefault();
      input.current?.focus();
    };
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, []);

  const pick = (h: HelpHit) => {
    setOpen(false);
    setQuery("");
    router.push(href(h));
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      if (show) e.preventDefault();
      setOpen(false);
    } else if (!show || !hits.length) return;
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setAt((i) => (i + (e.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      pick(hits[at] ?? hits[0]!);
    }
  };

  return (
    <div className="site-help-search" ref={root} role="search" onBlur={(e) => e.relatedTarget && !root.current?.contains(e.relatedTarget as Node) && setOpen(false)}>
      <label className="site-help-search-box">
        <Search size={18} aria-hidden="true" />
        <span className="sr-only">Search the docs</span>
        <input
          ref={input}
          type="text"
          role="combobox"
          aria-expanded={show}
          aria-controls={`${id}-list`}
          aria-activedescendant={show && hits.length ? `${id}-${at}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          enterKeyHint="search"
          placeholder="Search the docs"
          value={query}
          onFocus={start}
          onChange={(e) => {
            setQuery(e.target.value);
            setAt(0);
            start();
          }}
          onKeyDown={onKeyDown}
        />
        <kbd aria-hidden="true">/</kbd>
      </label>
      {show && (
        <div className="site-help-results">
          <ul id={`${id}-list`} role="listbox" aria-label="Results">
            {hits.map((h, i) => (
              <li key={h.slug} id={`${id}-${i}`} role="option" aria-selected={i === at} onPointerMove={() => i !== at && setAt(i)}>
                <Link
                  href={href(h)}
                  tabIndex={-1}
                  onClick={() => {
                    setOpen(false);
                    setQuery("");
                  }}
                >
                  <b>
                    {h.title}
                    {h.part && <span>{h.part.title}</span>}
                  </b>
                  <span>{h.snippet}</span>
                </Link>
              </li>
            ))}
          </ul>
          {!hits.length && (
            <p role="status">
              {failed ? "Search isn’t available right now. The full list is below." : <>Nothing found for “{query.trim()}”. Try one word, or <Link className="site-link" href="/contact">ask us</Link>.</>}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
