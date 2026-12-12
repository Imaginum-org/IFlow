"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { siteButton } from "@/components/site/button";

/** Signs out and reloads the same invite page, now showing the join form. */
export function SignOutButton() {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="primary"
      size="lg"
      className={siteButton("primary")}
      loading={busy}
      onClick={async () => {
        setBusy(true);
        const { signOut } = await import("next-auth/react");
        await signOut({ redirect: false });
        window.location.reload();
      }}
    >
      Sign out
    </Button>
  );
}
