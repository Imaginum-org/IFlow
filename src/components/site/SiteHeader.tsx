"use client";

/**
 * Website header (DESIGN §5.1): sticky, tinted once the page scrolls, and a full-screen menu
 * sheet below 1024px. The sheet is a modal dialog: focus moves into it, Tab cycles through the
 * menu button and the sheet, Esc closes, the page behind can't scroll, and focus returns to the
 * menu button. Its key listener only exists while the sheet is open.
 */
import { Mark } from "@/components/sketch";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Menu, X } from "lucide-react";
import { SiteBrand } from "./Brand";
import { seemsSignedIn } from "@/lib/signed-in-hint";
import { siteButton } from "./button";

export type SiteNavItem = { href: string; label: string; desc: string; /** Only in the bar when there is plenty of room. */ wide?: boolean };

const SHEET_ID = "site-menu";

export function SiteHeader({ nav }: { nav: SiteNavItem[] }) {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false); // logical state (button, focus trap, scroll lock)
  const [shown, setShown] = useState(false); // sheet is in the layout (not [hidden])
  const [entered, setEntered] = useState(false); // drives the fade/slide-in
  const [usesIFlow, setUsesIFlow] = useState(false); // signed in, as far as this browser remembers
  const btnRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<number | undefined>(undefined);
  const lastPath = useRef(pathname);

  useEffect(() => setUsesIFlow(seemsSignedIn()), []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    setEntered(false);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setShown(false), reduce ? 0 : 200);
    if (returnFocus) btnRef.current?.focus();
  }, []);

  const openMenu = () => {
    window.clearTimeout(hideTimer.current);
    setShown(true);
    setOpen(true);
  };

  // While open: focus, scroll lock, Esc, focus trap, and closing at desktop width.
  useEffect(() => {
    if (!open) return;
    const sheet = sheetRef.current;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sheet?.querySelector<HTMLElement>("a")?.focus();
    const raf = requestAnimationFrame(() => setEntered(true));

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close(true);
        return;
      }
      if (e.key !== "Tab" || !sheet || !btnRef.current) return;
      const items = [btnRef.current, ...Array.from(sheet.querySelectorAll<HTMLElement>("a[href], button")).filter((el) => el.offsetParent !== null)];
      const i = items.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && i <= 0) {
        e.preventDefault();
        items[items.length - 1].focus();
      } else if (!e.shiftKey && (i === items.length - 1 || i === -1)) {
        e.preventDefault();
        items[0].focus();
      }
    };
    const desktop = window.matchMedia("(min-width: 1024px)");
    const onDesktop = (m: MediaQueryListEvent) => m.matches && close(false);

    document.addEventListener("keydown", onKey);
    desktop.addEventListener("change", onDesktop);
    return () => {
      cancelAnimationFrame(raf);
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKey);
      desktop.removeEventListener("change", onDesktop);
    };
  }, [open, close]);

  // A route change closes the menu.
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    if (open) close(false);
  }, [pathname, open, close]);

  useEffect(() => () => window.clearTimeout(hideTimer.current), []);

  const current = (href: string) => (pathname === href || pathname.startsWith(`${href}/`) ? "page" : undefined);

  return (
    <>
      <header className="site-header site-on-petrol" data-scrolled={scrolled || open} data-signed-in={usesIFlow || undefined}>
        <div className="site-wrap site-header-row">
          <SiteBrand />
          <nav className="site-nav" aria-label="Main">
            {nav.map((n) => (
              <Link key={n.href} href={n.href} aria-current={current(n.href)} data-wide={n.wide}>
                {n.label}
                {current(n.href) && <Mark name="underline" draw stretch />}
              </Link>
            ))}
          </nav>
          <div className="site-header-actions">
            <Link className="site-signin" href="/login">
              Sign in
            </Link>
            <Link className={siteButton("marker", "sm")} href="/signup">
              Get started free
            </Link>
          </div>
          <Link className={siteButton("marker", "sm", "site-header-cta-m")} href="/signup">
            Get started
          </Link>
          {/* Replaces the two above for people who are signed in (site.css, data-signed-in). */}
          <Link className={siteButton("marker", "sm", "site-header-open")} href="/overview">
            Open IFlow
          </Link>
          <button
            ref={btnRef}
            type="button"
            className="site-menu-btn"
            aria-expanded={open}
            aria-controls={SHEET_ID}
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => (open ? close(true) : openMenu())}
          >
            {open ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
          </button>
        </div>
      </header>

      <div
        ref={sheetRef}
        id={SHEET_ID}
        className="site-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        hidden={!shown}
        data-open={entered}
      >
        <ul className="site-sheet-nav">
          {nav.map((n) => (
            <li key={n.href}>
              <Link href={n.href} aria-current={current(n.href)} onClick={() => close(false)}>
                <b>{n.label}</b>
                <span>{n.desc}</span>
              </Link>
            </li>
          ))}
        </ul>
        <div className="site-sheet-actions site-sheet-open">
          <Link className={siteButton("primary")} href="/overview" onClick={() => close(false)}>
            Open IFlow
          </Link>
        </div>
        <div className="site-sheet-actions site-sheet-guest">
          <Link className={siteButton("secondary")} href="/login" onClick={() => close(false)}>
            Sign in
          </Link>
          <Link className={siteButton("primary")} href="/signup" onClick={() => close(false)}>
            Get started free
          </Link>
        </div>
      </div>
    </>
  );
}
