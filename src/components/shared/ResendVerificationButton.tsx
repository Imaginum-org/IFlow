"use client";

import { useState } from "react";
import { toast } from "sonner";
import { sendVerificationEmail } from "@/server/auth/account.actions";

export function ResendVerificationButton({ label = "Send confirmation link" }: { label?: string }) {
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  if (state === "sent") return <span className="font-medium">Link sent. Check your inbox.</span>;
  return (
    <button
      type="button"
      disabled={state === "busy"}
      className="font-medium underline underline-offset-2 hover:no-underline disabled:opacity-60"
      onClick={async () => {
        setState("busy");
        const res = await sendVerificationEmail();
        if (res.ok) setState("sent");
        else {
          setState("idle");
          toast.error(res.error);
        }
      }}
    >
      {state === "busy" ? "Sending…" : label}
    </button>
  );
}
