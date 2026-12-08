"use client";

import { useState } from "react";
import Link from "next/link";
import { CircleAlert, CircleCheck } from "lucide-react";
import { confirmEmail } from "@/server/auth/account.actions";
import { Button } from "@/components/ui";
import { buttonStyles } from "@/components/ui/styles";
import { FormNotice } from "@/components/shared/PasswordInput";

export function ConfirmEmailButton({ token }: { token: string }) {
  const [state, setState] = useState<{ kind: "idle" | "busy" | "done" } | { kind: "error"; message: string }>({ kind: "idle" });

  if (state.kind === "done") {
    return (
      <div className="mt-8 space-y-6">
        <FormNotice tone="success">
          <CircleCheck size={15} className="mt-px shrink-0" /> Email confirmed. Thanks!
        </FormNotice>
        <Link href="/overview" className={buttonStyles("primary", "lg", "w-full")}>
          Open IFlow
        </Link>
      </div>
    );
  }

  return (
    <div className="mt-8 space-y-4">
      {state.kind === "error" && (
        <FormNotice tone="error">
          <CircleAlert size={15} className="mt-px shrink-0" /> {state.message}
        </FormNotice>
      )}
      <Button
        variant="primary"
        size="lg"
        className="w-full"
        loading={state.kind === "busy"}
        onClick={async () => {
          setState({ kind: "busy" });
          const res = await confirmEmail({ token });
          setState(res.ok ? { kind: "done" } : { kind: "error", message: res.error });
        }}
      >
        Confirm my email
      </Button>
    </div>
  );
}
