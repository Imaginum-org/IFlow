import type { Metadata } from "next";
import Link from "next/link";
import { buttonStyles } from "@/components/ui/styles";
import { CheckList, CtaBand, SectionHeading } from "@/components/marketing/blocks";
import { FAQ, PLANS, formatPrice } from "@/lib/marketing/content";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Pricing · IFlow",
  description: "Free for small teams. Simple per-person pricing as you grow.",
};

export default function PricingPage() {
  return (
    <>
      <section className="max-w-6xl mx-auto px-5 pt-20 pb-10">
        <SectionHeading center eyebrow="Pricing" title="Simple pricing that grows with your team." intro="Start free. Every paid plan begins with a 14-day trial, no card needed." />
      </section>

      {/*
        Each card is a subgrid spanning six shared rows (name, blurb, price,
        seats, CTA, features), so a row is as tall as its tallest card and the
        prices, seat lines and CTAs line up across a visual row whatever the
        copy length. Without subgrid support the cards fall back to a plain
        stack; the fixed line heights and min-heights keep them close.
      */}
      <section className="max-w-6xl mx-auto px-5 pb-8 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
        {PLANS.map((p) => (
          <div
            key={p.id}
            className={cn(
              "rounded-2xl border bg-surface-elevated p-6 grid row-span-6 grid-rows-subgrid gap-y-0",
              p.highlighted ? "border-primary shadow-xl ring-1 ring-primary/30" : "border-surface-border",
            )}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-semibold">{p.name}</h2>
              {p.highlighted && <span className="text-[11px] font-semibold px-2 h-5 inline-flex items-center rounded-full bg-primary/10 text-primary">Most popular</span>}
            </div>
            <p className="text-[13px] leading-5 text-muted-foreground mt-1.5 min-h-[40px]">{p.blurb}</p>
            <div className="mt-5 min-h-[60px]">
              {p.price === null ? (
                <div className="text-[28px] leading-10 font-semibold tracking-tight">Custom</div>
              ) : p.price === 0 ? (
                <div className="text-[34px] leading-10 font-semibold tracking-tight">Free</div>
              ) : (
                <>
                  <div className="text-[34px] leading-10 font-semibold tracking-tight">{formatPrice(p.price)}</div>
                  <div className="text-[13px] leading-5 text-muted-foreground">per person / month</div>
                </>
              )}
            </div>
            <p className="text-[12.5px] leading-5 text-muted-foreground self-start">{p.seats}</p>
            <Link href={p.cta.href} className={buttonStyles(p.highlighted ? "primary" : "secondary", "lg", "mt-6 w-full")}>
              {p.cta.label}
            </Link>
            <CheckList items={p.features} className="mt-6 [&_li]:text-[13.5px]" />
          </div>
        ))}
      </section>
      <p className="max-w-6xl mx-auto px-5 text-[12.5px] text-muted-foreground">Prices are per active person per month and exclude applicable taxes.</p>

      <section className="max-w-3xl mx-auto px-5 pt-20">
        <SectionHeading center title="Frequently asked questions" />
        <div className="mt-10 divide-y divide-surface-border border-y border-surface-border">
          {FAQ.map((f) => (
            <details key={f.q} className="group py-5">
              <summary className="flex items-center justify-between cursor-pointer list-none text-[15.5px] font-medium">
                {f.q}
                <span className="text-muted-foreground transition-transform group-open:rotate-45 text-[20px] leading-none">+</span>
              </summary>
              <p className="text-[14.5px] text-muted-foreground mt-3 leading-relaxed">{f.a}</p>
            </details>
          ))}
        </div>
      </section>
      <CtaBand />
    </>
  );
}
