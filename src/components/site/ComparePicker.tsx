"use client";

/**
 * Phone-only plan picker for the comparison table (DESIGN §5.11, APG radio group). Below
 * 640px only the feature column and the chosen plan's column show; site.css reads data-show.
 * At wider sizes the control is hidden and every column shows.
 */
import { useRef, useState } from "react";

export function ComparePicker({ plans, initial, children }: { plans: string[]; initial: number; children: React.ReactNode }) {
  const [show, setShow] = useState(initial);
  const radios = useRef<(HTMLButtonElement | null)[]>([]);

  const pick = (i: number, focus: boolean) => {
    const n = (i + plans.length) % plans.length;
    setShow(n);
    if (focus) radios.current[n]?.focus();
  };

  return (
    <div className="site-cmp-wrap" data-show={show}>
      <div className="site-seg" role="radiogroup" aria-label="Plan to show">
        {plans.map((name, i) => (
          <button
            key={name}
            ref={(el) => {
              radios.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={show === i}
            tabIndex={show === i ? 0 : -1}
            onClick={() => pick(i, false)}
            onKeyDown={(e) => {
              const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
              if (!d) return;
              e.preventDefault();
              pick(i + d, true);
            }}
          >
            {name}
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}
