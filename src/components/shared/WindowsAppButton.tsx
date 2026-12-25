"use client";

/**
 * The Windows button in the top bar: gets people IFlow for Windows. Only in a browser on Windows,
 * never inside the app itself, and gone for good once someone hides it (the account menu keeps a
 * way to get the app).
 */
import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { Popover, buttonStyles, useCloseOverlay } from "@/components/ui";
import { WindowsLogo } from "@/components/site/WindowsLogo";
import { isDesktopApp } from "@/lib/desktop/bridge";
import { helpHref } from "@/lib/help/articles";

const HIDDEN_KEY = "iflow-windows-button-hidden";

/** True in a browser on Windows. Only call it in effects: the server doesn't know. */
export const canUseWindowsApp = () => /Windows NT/.test(navigator.userAgent) && !isDesktopApp();

export function WindowsAppButton() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    try {
      setShow(canUseWindowsApp() && !localStorage.getItem(HIDDEN_KEY));
    } catch {
      setShow(canUseWindowsApp());
    }
  }, []);
  if (!show) return null;
  const hide = () => {
    setShow(false);
    try {
      localStorage.setItem(HIDDEN_KEY, "1");
    } catch {}
  };
  return (
    <Popover
      label="IFlow for Windows"
      className="w-72 p-4"
      trigger={(props) => (
        <button
          {...props}
          className="h-8 w-8 hidden sm:flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors focus-visible:outline-none focus-visible:shadow-focus"
          aria-label="Get IFlow for Windows"
          title="Get IFlow for Windows"
        >
          <WindowsLogo size={15} />
        </button>
      )}
    >
      <Offer onHide={hide} />
    </Popover>
  );
}

function Offer({ onHide }: { onHide: () => void }) {
  const close = useCloseOverlay();
  return (
    <>
      <p className="text-display text-[17px] !leading-snug text-foreground">IFlow for Windows</p>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">IFlow in its own window, with notifications even when it’s closed.</p>
      <a href="/api/desktop/download" onClick={() => close()} className={buttonStyles("primary", "md", "mt-3.5 w-full justify-center")}>
        <Download size={15} aria-hidden="true" />
        Download for Windows
      </a>
      <p className="mt-2 text-xs text-muted-foreground">For Windows 10 and 11. Mac and Linux are coming soon.</p>
      <div className="mt-3 flex items-center justify-between border-t border-surface-border pt-3 text-xs">
        <a href={helpHref("windows-app")} target="_blank" rel="noopener" className="font-medium text-primary hover:underline underline-offset-4 rounded focus-visible:outline-none focus-visible:shadow-focus">
          How to install it
        </a>
        <button type="button" onClick={onHide} className="text-muted-foreground hover:text-foreground rounded focus-visible:outline-none focus-visible:shadow-focus">
          Hide this button
        </button>
      </div>
    </>
  );
}
