/**
 * The hand-drawn layer of IFlow's look (docs/revamp/look-v3.md): <Sketch> pictures, <Mark>
 * strokes that point at something, and <Marked> to underline or circle words. All decorative,
 * so hidden from screen readers. No client code: the drawing-in is CSS (.sk-* in globals.css).
 */
import { cn } from "@/lib/utils";
import { ART, MARKS, type ArtName, type MarkName } from "./art";

export type { ArtName, MarkName };

export function Sketch({ name, className, draw }: { name: ArtName; className?: string; /** Draw itself once when it appears. */ draw?: boolean }) {
  return (
    <svg viewBox="0 0 200 140" className={cn("sk", draw && "sk-draw", className)} aria-hidden="true" focusable="false">
      {ART[name].map((l, i) => (
        <path key={i} d={l.d} className={`sk-${l.c}`} pathLength={l.c === "ink" || l.c === "thin" ? 1 : undefined} />
      ))}
    </svg>
  );
}

export function Mark({ name, className, draw, stretch, width = 3.4 }: { name: MarkName; className?: string; draw?: boolean; /** Fill the box instead of keeping the drawing's shape. */ stretch?: boolean; width?: number }) {
  const m = MARKS[name];
  return (
    <svg viewBox={`0 0 ${m.w} ${m.h}`} preserveAspectRatio={stretch ? "none" : undefined} className={cn("sk sk-mark", draw && "sk-draw", className)} aria-hidden="true" focusable="false">
      {m.d.map((d, i) => (
        <path key={i} d={d} className="sk-ink" style={{ strokeWidth: width }} pathLength={1} />
      ))}
    </svg>
  );
}

/** Words with a marker stroke under or around them. The stroke never changes the line's height. */
export function Marked({ children, as = "underline", draw = true, className }: { children: React.ReactNode; as?: "underline" | "swoosh" | "circle"; draw?: boolean; className?: string }) {
  return (
    <span className={cn("sk-marked", className)}>
      {children}
      <Mark name={as} draw={draw} stretch className={`sk-under-${as}`} />
    </span>
  );
}
