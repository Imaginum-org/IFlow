/** Full-page messages outside the app frame: a page that isn't there, or one that failed. */
import { cn } from "@/lib/utils";
import { Sketch, type ArtName } from "@/components/sketch";
import { LogoMark } from "./LogoMark";

export function LostPage({
  sketch,
  title,
  children,
  actions,
  role,
}: {
  sketch: ArtName;
  title: string;
  children: React.ReactNode;
  actions: React.ReactNode;
  role?: "alert";
}) {
  return (
    <main role={role} className="min-h-[100dvh] bg-[hsl(var(--chrome))] p-2 sm:p-3 flex">
      <div className={cn("sheet desk relative flex-1 rounded-2xl text-foreground flex items-center justify-center px-6 py-20")}>
        <span className="absolute left-6 top-6 inline-flex items-center gap-2 text-base font-semibold text-primary">
          <LogoMark className="h-6 w-auto" /> <span className="text-foreground">IFlow</span>
        </span>
        <div className="max-w-md">
          <Sketch name={sketch} draw className="w-60 max-w-full -ml-3 text-foreground" />
          <h1 className="text-display text-[34px] sm:text-[40px] mt-5">{title}</h1>
          <div className="text-base leading-relaxed text-muted-foreground mt-3">{children}</div>
          <div className="flex flex-wrap gap-2 mt-7">{actions}</div>
        </div>
      </div>
    </main>
  );
}
