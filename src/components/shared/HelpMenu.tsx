"use client";

/**
 * The ? button in the top bar: the guide for the page someone is on, IFlow's docs, what's new, the
 * keyboard shortcuts and a way to ask. A yellow dot on it means there is a release with something
 * new that hasn't been read in this browser. Guides open in a new tab (a window, in the Windows
 * app), so nobody loses their place.
 */
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BookOpen, CircleHelp, Keyboard, MessageCircleQuestion, Sparkles } from "lucide-react";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui";
import { articleForPage, helpHref } from "@/lib/help/articles";
import { featureVersion } from "@/lib/releases";
import { APP_VERSION } from "@/lib/version";
import { OPEN_SHORTCUTS_EVENT } from "./KeyboardShortcuts";

const WhatsNew = dynamic(() => import("./WhatsNew"), { ssr: false });

/** Dispatch on window to open "What's new" from anywhere (the version in the sidebar). */
export const OPEN_WHATS_NEW_EVENT = "iflow:open-whats-new";
const READ_KEY = "iflow-release-read";
const CURRENT = featureVersion(APP_VERSION);

export function HelpMenu() {
  const pathname = usePathname() ?? "";
  const article = articleForPage(pathname);
  const [unread, setUnread] = useState(false);
  const [reading, setReading] = useState(false);

  useEffect(() => {
    try {
      setUnread(localStorage.getItem(READ_KEY) !== CURRENT);
    } catch {
      // Storage is blocked: no dot, rather than one that never goes away.
    }
    const open = () => {
      setReading(true);
      setUnread(false);
      try {
        localStorage.setItem(READ_KEY, CURRENT);
      } catch {}
    };
    window.addEventListener(OPEN_WHATS_NEW_EVENT, open);
    return () => window.removeEventListener(OPEN_WHATS_NEW_EVENT, open);
  }, []);

  // After the menu has closed, so the dialog's focus trap starts clean.
  const send = (event: string) => () => void setTimeout(() => window.dispatchEvent(new CustomEvent(event)), 0);

  return (
    <>
      <Menu
        label="Help"
        className="w-64"
        trigger={(props) => (
          <button
            {...props}
            className="relative h-8 w-8 hidden sm:flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors focus-visible:outline-none focus-visible:shadow-focus"
            aria-label={unread ? "Help. IFlow has something new" : "Help"}
            title="Help"
          >
            <CircleHelp size={16} strokeWidth={1.75} />
            {unread && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-marker ring-2 ring-chrome" aria-hidden="true" />}
          </button>
        )}
      >
        {article && (
          <>
            <MenuItem href={helpHref(article.slug)} newTab icon={<BookOpen size={15} />}>
              <span className="min-w-0">
                <span className="block text-2xs text-muted-foreground">About this page</span>
                <span className="block font-medium text-foreground">{article.title}</span>
              </span>
            </MenuItem>
            <MenuSeparator />
          </>
        )}
        <MenuItem href="/help" newTab icon={<BookOpen size={15} />}>
          IFlow docs
        </MenuItem>
        <MenuItem icon={<Sparkles size={15} />} onSelect={send(OPEN_WHATS_NEW_EVENT)}>
          <span className="flex-1">What’s new</span>
          {unread ? <span className="rounded-md bg-marker px-1.5 text-2xs font-semibold text-marker-ink">New</span> : <span className="text-2xs tabular-nums text-muted-foreground">{APP_VERSION}</span>}
        </MenuItem>
        <MenuItem icon={<Keyboard size={15} />} onSelect={send(OPEN_SHORTCUTS_EVENT)}>
          <span className="flex-1">Keyboard shortcuts</span>
          <span className="text-2xs text-muted-foreground">?</span>
        </MenuItem>
        <MenuItem href="/contact" newTab icon={<MessageCircleQuestion size={15} />}>
          Ask us a question
        </MenuItem>
      </Menu>
      {reading && <WhatsNew onClose={() => setReading(false)} />}
    </>
  );
}
