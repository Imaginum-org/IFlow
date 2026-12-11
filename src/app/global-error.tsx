"use client";

import { useEffect } from "react";

/**
 * Last-resort error page: replaces the root layout, so the app's stylesheet, fonts and
 * theme may not be available. Everything here is inline and self-contained, and follows
 * the visitor's light/dark preference.
 */
const CSS = `
  :root { color-scheme: light dark; --bg: #f7f7f8; --fg: #18181b; --muted: #5f5f6b; --line: #e4e4e9; --accent: #4b4fd6; --accent-fg: #fff; }
  @media (prefers-color-scheme: dark) {
    :root { --bg: #111114; --fg: #ececf1; --muted: #a1a1ad; --line: #2a2a31; --accent: #7b7ef0; --accent-fg: #0d0d12; }
  }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100dvh; display: flex; align-items: center; justify-content: center; padding: 24px;
    background: var(--bg); color: var(--fg); font: 14px/1.6 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  main { max-width: 440px; }
  h1 { font-size: 22px; line-height: 1.25; font-weight: 600; letter-spacing: -0.01em; margin: 0; }
  p { color: var(--muted); margin: 8px 0 0; }
  code { font: 12px ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--fg); }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 24px; }
  .btn { display: inline-flex; align-items: center; height: 40px; padding: 0 16px; border-radius: 8px; font: 500 14px/1 inherit;
    cursor: pointer; text-decoration: none; border: 1px solid var(--line); background: transparent; color: var(--fg); }
  .btn.primary { background: var(--accent); border-color: var(--accent); color: var(--accent-fg); }
  .btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
`;

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("Global error:", error);
  }, [error]);

  return (
    <html lang="en">
      <head>
        <title>IFlow couldn’t load</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <style dangerouslySetInnerHTML={{ __html: CSS }} />
      </head>
      <body>
        <main role="alert">
          <h1>IFlow couldn’t load</h1>
          <p>Something failed before the page could start. Anything you had already saved is safe. Try again, or reload the page.</p>
          {error.digest && (
            <p>
              Reference: <code>{error.digest}</code>
            </p>
          )}
          <div className="actions">
            <button type="button" className="btn primary" onClick={() => reset()}>
              Try again
            </button>
            {/* A plain link: a full page load, not client navigation, which is what failed. */}
            <a className="btn" href="/overview">
              Reload IFlow
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
