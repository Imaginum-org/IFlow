"use client";

/**
 * In-page navigation with a scroll spy, used by the Product page's sticky section nav and the
 * legal pages' table of contents. The links work without JavaScript; the island only marks the
 * section currently under the reading line with aria-current="location".
 */
import { useEffect, useState } from "react";

export type SpyItem = { id: string; label: string };

function useActive(ids: string[]) {
  const [active, setActive] = useState<string | null>(null);
  const key = ids.join(" ");
  useEffect(() => {
    const order = key.split(" ");
    const els = order.map((id) => document.getElementById(id)).filter((el): el is HTMLElement => !!el);
    if (!els.length) return;
    const visible = new Set<string>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) visible.add(e.target.id);
          else visible.delete(e.target.id);
        }
        // The first section (in page order) that overlaps the reading band wins.
        const first = order.find((id) => visible.has(id));
        if (first) setActive(first);
      },
      { rootMargin: "-160px 0px -55% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [key]);
  return active;
}

/** Product page: a sticky horizontal list of section links (DESIGN §6.2). */
export function SectionNav({ items, label }: { items: SpyItem[]; label: string }) {
  const active = useActive(items.map((i) => i.id));
  return (
    <nav className="site-section-nav" aria-label={label}>
      <ul className="site-wrap">
        {items.map((i) => (
          <li key={i.id}>
            <a href={`#${i.id}`} aria-current={active === i.id ? "location" : undefined}>
              {i.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The sticky "On this page" list beside long texts: legal pages (DESIGN §5.15), docs and releases. */
export function LegalToc({ items, title = "On this page" }: { items: SpyItem[]; title?: string }) {
  const active = useActive(items.map((i) => i.id));
  return (
    <nav className="site-toc" aria-labelledby="site-toc-title">
      <p className="site-toc-title" id="site-toc-title">
        {title}
      </p>
      <ol>
        {items.map((i) => (
          <li key={i.id}>
            <a href={`#${i.id}`} aria-current={active === i.id ? "location" : undefined}>
              {i.label}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
