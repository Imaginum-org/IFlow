"use client";

/**
 * Story section scroll state (DESIGN §5.8). The chapters and the sticky stage are server
 * markup passed in as props; this island only watches which chapter crosses the middle of the
 * viewport and writes it to data-active, which site.css uses to cross-fade the stage's view
 * and breadcrumb, and shares with the stage's clips so only the visible one plays. Below 1024px the stage is hidden and each chapter shows its own visual.
 */
import { useEffect, useRef, useState } from "react";
import { ActiveClip } from "./ProductVideo";

export function StoryStage({
  initial,
  chapters,
  stage,
}: {
  initial: string;
  chapters: React.ReactNode;
  stage: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(initial);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const view = (e.target as HTMLElement).dataset.chapter;
          if (e.isIntersecting && view) setActive(view);
        }
      },
      { rootMargin: "-48% 0px -48% 0px" },
    );
    root.querySelectorAll<HTMLElement>("[data-chapter]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <div ref={ref} className="site-story-grid" data-active={active}>
      <div className="site-chapters">{chapters}</div>
      <div className="site-stage-col">
        <ActiveClip.Provider value={active}>{stage}</ActiveClip.Provider>
      </div>
    </div>
  );
}
