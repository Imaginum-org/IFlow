"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { buttonStyles } from "@/components/ui/styles";

const NAV = [
  { href: "/features", label: "Product" },
  { href: "/pricing", label: "Pricing" },
  { href: "/security", label: "Security" },
  { href: "/contact", label: "Contact" },
];

export function MarketingHeader() {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 border-b border-surface-border/70 bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <div className="max-w-6xl mx-auto px-5 h-16 flex items-center gap-8">
        <Link href="/" className="flex items-center gap-2 shrink-0" aria-label="IFlow home">
          <img src="/logo-large.png" alt="" className="h-6 w-auto" />
          <span className="text-[16px] font-semibold tracking-[-0.01em]">IFlow</span>
        </Link>
        <nav className="hidden md:flex items-center gap-6 text-[14px] text-muted-foreground">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="hover:text-foreground transition-colors">
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto hidden md:flex items-center gap-2">
          <Link href="/login" className={buttonStyles("ghost", "md")}>
            Sign in
          </Link>
          <Link href="/signup" className={buttonStyles("primary", "md")}>
            Get started free
          </Link>
        </div>
        <button
          className="ml-auto md:hidden h-9 w-9 inline-flex items-center justify-center rounded-lg hover:bg-surface-hover"
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? <X size={18} /> : <Menu size={18} />}
        </button>
      </div>
      {open && (
        <div className="md:hidden border-t border-surface-border px-5 py-4 space-y-1 bg-background">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="block py-2 text-[15px]" onClick={() => setOpen(false)}>
              {n.label}
            </Link>
          ))}
          <div className="pt-3 grid grid-cols-2 gap-2">
            <Link href="/login" className={buttonStyles("secondary", "lg")}>
              Sign in
            </Link>
            <Link href="/signup" className={buttonStyles("primary", "lg")}>
              Get started
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
