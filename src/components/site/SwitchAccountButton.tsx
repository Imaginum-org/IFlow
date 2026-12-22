"use client";

import { useState } from "react";

/** Signs out, then opens the sign-in or sign-up page (one email belongs to one workspace). */
export function SwitchAccountButton({ to, children }: { to: "/login" | "/signup"; children: React.ReactNode }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="site-link site-link-btn"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const { getSession, signOut } = await import("next-auth/react");
          // Every page request renews the session cookie, so a link prefetch that is still in
          // flight could put it back right after sign-out. Cancel those, then make sure.
          window.stop();
          for (let i = 0; i < 3; i++) {
            await signOut({ redirect: false });
            await new Promise((r) => setTimeout(r, 150));
            if (!(await getSession())) break;
          }
          window.location.assign(to);
        } catch {
          setBusy(false);
        }
      }}
    >
      {busy ? "Signing out…" : children}
    </button>
  );
}
