/** The top of a page: its little drawing, its name, one line about it, and what you can do here. */
import { cn } from "@/lib/utils";
import { Sketch, type ArtName } from "@/components/sketch";

export function PageHeader({
  title,
  description,
  sketch,
  children,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  sketch?: ArtName;
  /** Actions, on the right. */
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("flex flex-wrap items-center justify-between gap-x-6 gap-y-3", className)}>
      <div className="flex items-center gap-4 min-w-0">
        {sketch && <Sketch name={sketch} className="hidden sm:block w-[88px] h-[62px] shrink-0 text-foreground" />}
        <div className="min-w-0">
          <h2 className="page-title">{title}</h2>
          {description && <p className="text-sm text-muted-foreground mt-0.5 max-w-[70ch]">{description}</p>}
        </div>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}
