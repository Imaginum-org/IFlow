"use client";

/**
 * The ⌘K "Go to" list as vertical tabs (DESIGN §5.9, APG tabs pattern). Roving tabindex:
 * ↑ ↓ Home End move focus and selection follows; click selects; on hover-capable desktops
 * hover selects too, like the real palette. The panels are server-rendered and passed in.
 * The phone/tablet list is server markup passed in as `after`; CSS shows one or the other.
 * Keycaps read ⌘ K on Apple devices and Ctrl K elsewhere (⌘ in the server render).
 */
import { useEffect, useRef, useState } from "react";
import { SHORTCUTS, type ShortcutId } from "./shortcuts";

export function ShortcutTabs({
  intro,
  after,
  panels,
}: {
  /** Heading and lead, rendered above the keycaps. */
  intro: React.ReactNode;
  /** Rendered under the tabs in the same column (the phone/tablet list). */
  after: React.ReactNode;
  panels: Record<ShortcutId, React.ReactNode>;
}) {
  const [sel, setSel] = useState(0);
  const [mac, setMac] = useState(true);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const hoverSelect = useRef(false);

  useEffect(() => {
    setMac(/Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent));
    const mq = window.matchMedia("(min-width: 1024px) and (hover: hover) and (pointer: fine)");
    const set = () => (hoverSelect.current = mq.matches);
    set();
    mq.addEventListener("change", set);
    return () => mq.removeEventListener("change", set);
  }, []);

  const move = (i: number) => {
    const n = (i + SHORTCUTS.length) % SHORTCUTS.length;
    setSel(n);
    tabs.current[n]?.focus();
  };

  const onKey = (e: React.KeyboardEvent, i: number) => {
    const to =
      e.key === "ArrowDown" ? i + 1 : e.key === "ArrowUp" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? SHORTCUTS.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    move(to);
  };

  return (
    <div className="site-wrap site-keys">
      <div className="site-keys-copy">
        {intro}
        <div className="site-kcaps" aria-hidden="true">
          <span className={mac ? "site-kcap" : "site-kcap site-kcap-wide"}>{mac ? "⌘" : "Ctrl"}</span>
          <span className="site-kcap">K</span>
        </div>
      <div className="site-goto">
        <p className="site-goto-h" id="site-goto-h">
          Go to
        </p>
        <div role="tablist" aria-labelledby="site-goto-h" aria-orientation="vertical">
          {SHORTCUTS.map((s, i) => {
            const Icon = s.icon;
            return (
              <button
                key={s.id}
                ref={(el) => {
                  tabs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`site-tab-${s.id}`}
                aria-controls={`site-panel-${s.id}`}
                aria-selected={sel === i}
                tabIndex={sel === i ? 0 : -1}
                onClick={() => setSel(i)}
                onKeyDown={(e) => onKey(e, i)}
                onPointerEnter={() => hoverSelect.current && setSel(i)}
              >
                <Icon size={16} aria-hidden="true" />
                {s.label}
                <span className="site-goto-hint">{s.hint}</span>
              </button>
            );
          })}
        </div>
      </div>
        {after}
      </div>
      <div className="site-panel-wrap">
        {SHORTCUTS.map((s, i) => (
          <div
            key={s.id}
            className="site-kpanel"
            role="tabpanel"
            id={`site-panel-${s.id}`}
            aria-labelledby={`site-tab-${s.id}`}
            tabIndex={0}
            hidden={sel !== i}
          >
            {panels[s.id]}
            <h3>{s.label}</h3>
            <p className="site-kdesc">{s.desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
