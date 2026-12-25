"use client";

/**
 * The hero's working miniature of IFlow's ⌘K palette (DESIGN §5.7).
 *
 * First paint (server render, no JS) is query 1 fully resolved. After a 4.5s hold the demo
 * types the next query, searches, lists results and opens the answer card, then holds and
 * moves on. Autoplay pauses while the pointer or keyboard focus is in the demo, when less
 * than 20% of it is on screen, or when the tab is hidden; the pause button stops it for good
 * (WCAG 2.2.2). Clicking a chip stops autoplay and runs that query. With reduced motion there
 * is no autoplay and chips switch answers instantly.
 *
 * It is also a search box: clicking into it hands the palette to the visitor, who can type
 * (matches come from INDEX), move with ↑ ↓ and open an answer with Enter or a click.
 *
 * The answer cards are server-rendered and passed in as props; this island only switches
 * which one is shown. There are no global key listeners.
 */
import { Mark } from "@/components/sketch";
import { useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, CornerDownLeft, House, Layers, LoaderCircle, Pause, Play, Search, SquareCheckBig, User, type LucideIcon } from "lucide-react";
import { Kbd } from "./mini/atoms";

type Kind = "tracker" | "issue" | "wiki" | "person" | "go";
type Row = [kind: Kind, label: string, hint?: string];
type Group = [label: string, rows: Row[]];
type AnswerId = "tracker" | "wiki" | "person" | "issue";
type Phase = "typing" | "searching" | "results" | "open";

const ICON: Record<Kind, LucideIcon> = { tracker: Layers, issue: SquareCheckBig, wiki: BookOpen, person: User, go: House };

const GOTO: Group[] = [
  [
    "Go to",
    [
      ["go", "Overview"],
      ["issue", "My Tasks"],
      ["tracker", "Page Tracker"],
      ["wiki", "Wiki"],
      ["person", "People"],
    ],
  ],
];

const QUERIES: { q: string; answer: AnswerId; groups: Group[]; say: string }[] = [
  {
    q: "checkout",
    answer: "tracker",
    groups: [
      ["Page Tracker", [["tracker", "Checkout · payment step"]]],
      ["Issues", [["issue", "Fix Safari date picker on checkout", "Engineering"]]],
      ["Wiki", [["wiki", "Checkout test plan"]]],
    ],
    say: "Searching checkout finds the Checkout payment step page in the Page Tracker: design approved, development ready for review, testing blocked by 2 open bugs, 18 of 24 test cases passed.",
  },
  {
    q: "release",
    answer: "wiki",
    groups: [
      [
        "Wiki",
        [
          ["wiki", "How we release"],
          ["wiki", "Release notes: v2.4"],
        ],
      ],
      ["Issues", [["issue", "Release checklist review", "Engineering"]]],
    ],
    say: "Searching release finds the How we release wiki page, with Anika and Rahul editing it live.",
  },
  {
    q: "meera",
    answer: "person",
    groups: [
      ["People", [["person", "Meera Joshi", "@meera"]]],
      [
        "Issues",
        [
          ["issue", "Run card tests on the payment step", "Engineering"],
          ["issue", "Retest Safari date picker", "Engineering"],
        ],
      ],
    ],
    say: "Searching meera finds Meera Joshi: active now, 4 open tasks, 15 done this month, 93 percent on time.",
  },
  {
    q: "safari",
    answer: "issue",
    groups: [
      ["Issues", [["issue", "Fix Safari date picker", "Engineering"]]],
      ["Page Tracker", [["tracker", "Checkout · payment step"]]],
    ],
    say: "Searching safari finds issue WEB-36, Fix Safari date picker: a high priority bug in progress, due Thursday, with a comment asking Meera to retest.",
  },
];

/** What a visitor's own search can find. `words` are extra terms that match besides the label. */
const INDEX: { group: string; kind: Kind; label: string; hint?: string; words: string; answer: AnswerId }[] = [
  { group: "Page Tracker", kind: "tracker", label: "Checkout · payment step", words: "card coupon upi design testing bugs page", answer: "tracker" },
  { group: "Issues", kind: "issue", label: "Fix Safari date picker", hint: "Engineering", words: "web-36 bug iphone rahul checkout", answer: "issue" },
  { group: "People", kind: "person", label: "Meera Joshi", hint: "@meera", words: "tester qa workload team", answer: "person" },
  { group: "Wiki", kind: "wiki", label: "How we release", words: "release checklist thursday deploy docs anika", answer: "wiki" },
];

function search(text: string): Group[] {
  const terms = text.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = INDEX.filter((e) => terms.every((t) => `${e.label} ${e.group} ${e.words}`.toLowerCase().includes(t)));
  return hits.map((e) => [e.group, [e.hint ? [e.kind, e.label, e.hint] : [e.kind, e.label]]]);
}

const ANSWER_IDS: AnswerId[] = ["tracker", "wiki", "person", "issue"];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function HeroSearchDemo({ answers }: { answers: Record<AnswerId, React.ReactNode> }) {
  // Server render = query 1 resolved.
  const [current, setCurrent] = useState(0);
  const [query, setQuery] = useState(QUERIES[0].q);
  const [list, setList] = useState<{ groups: Group[]; active: boolean; n: number }>({ groups: QUERIES[0].groups, active: true, n: 0 });
  const [phase, setPhase] = useState<Phase>("open");
  const [shown, setShown] = useState<AnswerId | null>(QUERIES[0].answer);
  const [auto, setAuto] = useState(true);
  const [reduced, setReduced] = useState(false);
  const [say, setSay] = useState("");
  const [own, setOwn] = useState(false); // the visitor is typing their own search
  const [cursor, setCursor] = useState(0); // highlighted row while they do

  const demoRef = useRef<HTMLDivElement>(null);
  const token = useRef(0);
  const flags = useRef({ auto: true, reduced: false, hovering: false, focused: false, visible: true });

  /** Waits in 50ms steps; returns false if a newer run started. Holds pause the clock when asked. */
  const sleep = useCallback(async (ms: number, t: number, respectHold = false) => {
    const held = () => {
      const f = flags.current;
      return !f.auto || f.hovering || f.focused || !f.visible || document.hidden;
    };
    let left = ms;
    while (left > 0) {
      await wait(50);
      if (t !== token.current) return false;
      if (!(respectHold && held())) left -= 50;
    }
    return true;
  }, []);

  const showList = (groups: Group[], active: boolean) => setList((l) => ({ groups, active, n: l.n + 1 }));

  const run = useCallback(
    async (i: number, opts: { instant?: boolean; announce?: boolean } = {}) => {
      const t = ++token.current;
      const Q = QUERIES[i];
      setOwn(false);
      setCursor(0);
      setCurrent(i);
      if (opts.instant) {
        setQuery(Q.q);
        showList(Q.groups, true);
        setShown(Q.answer);
        setPhase("open");
        if (opts.announce) setSay(Q.say);
        return;
      }
      setShown(null);
      setQuery("");
      showList(GOTO, false);
      setPhase("typing");
      if (!(await sleep(600, t))) return;
      for (let k = 1; k <= Q.q.length; k++) {
        setQuery(Q.q.slice(0, k));
        if (!(await sleep(90, t))) return;
      }
      setPhase("searching");
      if (!(await sleep(380, t))) return;
      showList(Q.groups, true);
      setPhase("results");
      if (!(await sleep(900, t))) return;
      setPhase("open");
      setShown(Q.answer);
      if (opts.announce) setSay(Q.say);
      if (!(await sleep(5200, t, true))) return;
      if (flags.current.auto) run((i + 1) % QUERIES.length);
    },
    [sleep],
  );

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    flags.current.reduced = reduce;
    setReduced(reduce);

    const io = new IntersectionObserver(([e]) => (flags.current.visible = e.isIntersecting), { threshold: 0.2 });
    if (demoRef.current) io.observe(demoRef.current);

    if (reduce) {
      flags.current.auto = false;
      setAuto(false);
    } else {
      const t = token.current;
      (async () => {
        if ((await sleep(4500, t, true)) && flags.current.auto) run(1);
      })();
    }
    return () => {
      io.disconnect();
      token.current++; // cancels any running sequence
    };
  }, [run, sleep]);

  const setAutoplay = (on: boolean) => {
    flags.current.auto = on;
    setAuto(on);
  };

  const pick = (i: number) => {
    setAutoplay(false);
    run(i, { instant: flags.current.reduced, announce: true });
  };

  /** The visitor's own search: stop the demo and show what matches. */
  const type = (text: string) => {
    token.current++;
    setAutoplay(false);
    setOwn(true);
    setCurrent(-1);
    setQuery(text);
    setCursor(0);
    setShown(null);
    setPhase("results");
    setList((l) => ({ groups: search(text), active: true, n: l.n }));
  };

  const rowCount = list.groups.reduce((n, [, rows]) => n + rows.length, 0);

  const openRow = (label: string) => {
    const hit = INDEX.find((e) => e.label === label);
    const id = hit?.answer ?? (current >= 0 ? QUERIES[current].answer : null);
    if (!id) return;
    token.current++;
    setAutoplay(false);
    // In their own search every group has one row, and three fit above the card: keep the opened one in view.
    if (own) {
      const at = list.groups.findIndex(([, rows]) => rows[0][1] === label);
      const from = Math.max(0, at - 2);
      setList((l) => ({ ...l, groups: l.groups.slice(from, from + 3) }));
      setCursor(at - from);
    }
    setShown(id);
    setPhase("open");
    setSay(QUERIES.find((Q) => Q.answer === id)?.say.replace(/^Searching \w+ finds/, "Opened") ?? "");
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (rowCount) setCursor((k) => (k + (e.key === "ArrowDown" ? 1 : rowCount - 1)) % rowCount);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const row = list.groups.flatMap(([, rows]) => rows)[cursor];
      if (row) openRow(row[1]);
    } else if (e.key === "Escape") {
      type("");
    }
  };

  const togglePlay = () => {
    const on = !flags.current.auto;
    setAutoplay(on);
    if (on) run((current + 1) % QUERIES.length);
  };

  let index = -1;
  return (
    <div
      className="site-demo-wrap"
      // Focus on a chip holds autoplay (nothing changes under a keyboard user); focus on the
      // play button doesn't, or pressing play would never resume.
      onFocus={(e) => (flags.current.focused = !(e.target as HTMLElement).classList.contains("site-play"))}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) flags.current.focused = false;
      }}
    >
      <div
        ref={demoRef}
        className="site-demo"
        data-state={phase}
        onPointerEnter={() => (flags.current.hovering = true)}
        onPointerLeave={() => (flags.current.hovering = false)}
      >
        <div className="site-pal" data-own={own || undefined}>
          <div className="site-pal-input">
            {phase === "searching" ? <LoaderCircle size={16} className="site-pal-spin" /> : <Search size={16} />}
            <div className="site-pal-field">
              {/* The demo's typing, with its own caret. The real input takes over on focus. */}
              {!own && (
                <span className="site-pal-ghost" aria-hidden="true">
                  <span>{query}</span>
                  <span className="site-caret" />
                  {!query && <span className="site-pal-ph">Search issues, people, wiki, pages…</span>}
                </span>
              )}
              <input
                type="text"
                value={own ? query : ""}
                placeholder={own ? "Try meera, release or bug" : undefined}
                aria-label="Try a search in the example workspace"
                autoComplete="off"
                spellCheck={false}
                maxLength={40}
                onFocus={() => !own && type("")}
                onChange={(e) => type(e.target.value)}
                onKeyDown={onKey}
              />
            </div>
            <Kbd>esc</Kbd>
          </div>
          <div key={list.n} className={list.n > 0 && !reduced && !own ? "site-pal-list is-fresh" : "site-pal-list"}>
            {list.groups.map(([label, rows]) => [
              <p key={label} className="site-pal-group">
                {label}
              </p>,
              ...rows.map(([kind, text, hint]) => {
                const Icon = ICON[kind];
                index++;
                const active = list.active && index === cursor;
                return (
                  <button
                    key={`${label}-${text}`}
                    type="button"
                    tabIndex={-1} // reached with the arrow keys from the search box
                    className={active ? "site-pal-row is-active" : "site-pal-row"}
                    onClick={() => openRow(text)}
                  >
                    <Icon size={16} />
                    <span className="site-pal-lbl">{text}</span>
                    {hint && <span className="site-pal-hint">{hint}</span>}
                    <CornerDownLeft size={14} className="site-pal-enter" />
                  </button>
                );
              }),
            ])}
            {own && rowCount === 0 && <p className="site-pal-none">Nothing by that name in this example. Try “meera” or “checkout”.</p>}
          </div>
          <div className="site-pal-foot">
            <span>
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd> to move
            </span>
            <span>
              <Kbd>↵</Kbd> to open
            </span>
          </div>
        </div>

        {ANSWER_IDS.map((id) => (
          <div key={id} className="site-ans-card" data-shown={shown === id} aria-hidden="true">
            {answers[id]}
          </div>
        ))}
      </div>

      <div className="site-try" role="group" aria-label="Try a search in the example">
        <span className="site-try-label">
          <Mark name="down" draw width={2.6} />
          Ask it something
        </span>
        {QUERIES.map((Q, i) => (
          <button key={Q.q} type="button" className="site-chip" aria-pressed={current === i} onClick={() => pick(i)}>
            {Q.q}
          </button>
        ))}
        <button
          type="button"
          className="site-play"
          hidden={reduced}
          aria-label={auto ? "Pause the example" : "Play the example"}
          onClick={togglePlay}
        >
          {auto ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
        </button>
      </div>
      <p className="sr-only" aria-live="polite">
        {say}
      </p>
    </div>
  );
}
