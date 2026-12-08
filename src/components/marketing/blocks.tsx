import Link from "next/link";
import { Check } from "lucide-react";
import { buttonStyles } from "@/components/ui/styles";
import { cn } from "@/lib/utils";

export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("text-[13px] font-semibold text-primary tracking-[-0.005em]", className)}>{children}</p>;
}

export function SectionHeading({ eyebrow, title, intro, center }: { eyebrow?: string; title: React.ReactNode; intro?: React.ReactNode; center?: boolean }) {
  return (
    <div className={cn("max-w-2xl", center && "mx-auto text-center")}>
      {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
      <h2 className="text-[32px] sm:text-[40px] font-semibold tracking-[-0.03em] leading-[1.1] mt-2">{title}</h2>
      {intro && <p className="text-[16px] text-muted-foreground mt-4 leading-relaxed">{intro}</p>}
    </div>
  );
}

export function CheckList({ items, className }: { items: string[]; className?: string }) {
  return (
    <ul className={cn("space-y-2.5", className)}>
      {items.map((i) => (
        <li key={i} className="flex items-start gap-2.5 text-[14.5px] leading-relaxed">
          <Check size={16} className="text-primary mt-[3px] shrink-0" />
          <span>{i}</span>
        </li>
      ))}
    </ul>
  );
}

export function FeatureRow({
  id,
  eyebrow,
  title,
  body,
  points,
  visual,
  flip,
}: {
  id?: string;
  eyebrow: string;
  title: string;
  body: string;
  points: string[];
  visual: React.ReactNode;
  flip?: boolean;
}) {
  return (
    <section id={id} className="scroll-mt-24 grid gap-10 lg:gap-16 lg:grid-cols-2 items-center">
      <div className={cn(flip && "lg:order-2")}>
        <Eyebrow>{eyebrow}</Eyebrow>
        <h3 className="text-[28px] sm:text-[32px] font-semibold tracking-[-0.025em] leading-[1.15] mt-2">{title}</h3>
        <p className="text-[15.5px] text-muted-foreground mt-4 leading-relaxed">{body}</p>
        <CheckList items={points} className="mt-6" />
      </div>
      <div className={cn(flip && "lg:order-1")}>{visual}</div>
    </section>
  );
}

export function CtaBand({ title = "Bring your team's work into one place.", sub = "Free for up to 10 people. Set up in five minutes." }: { title?: string; sub?: string }) {
  return (
    <section className="max-w-6xl mx-auto px-5 py-20">
      <div className="rounded-3xl border border-surface-border bg-surface-base px-8 py-14 sm:px-14 text-center relative overflow-hidden">
        <h2 className="text-display text-[40px] sm:text-[52px]">{title}</h2>
        <p className="text-[16px] text-muted-foreground mt-4">{sub}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/signup" className={buttonStyles("primary", "lg", "px-6")}>
            Get started free
          </Link>
          <Link href="/contact" className={buttonStyles("secondary", "lg", "px-6")}>
            Talk to sales
          </Link>
        </div>
      </div>
    </section>
  );
}

/** Small framed panel used for the feature illustrations. */
export function Panel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div aria-hidden="true" className={cn("rounded-2xl border border-surface-border bg-surface-elevated shadow-xl p-5 select-none", className)}>
      {children}
    </div>
  );
}
