"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui";
import { cn } from "@/lib/utils";

/** Password field with a show/hide toggle. Works with react-hook-form's register(). */
export function PasswordInput({ className, ...props }: Omit<React.ComponentProps<"input">, "type">) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={show ? "text" : "password"} className={cn("!h-10 px-3 pr-10", className)} />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 h-7 w-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors"
        aria-label={show ? "Hide password" : "Show password"}
      >
        {show ? <EyeOff size={15} /> : <Eye size={15} />}
      </button>
    </div>
  );
}

export function FormNotice({ tone, children }: { tone: "success" | "error" | "info"; children: React.ReactNode }) {
  const cls = {
    success: "border-emerald-500/25 bg-emerald-500/[0.07] text-emerald-700 dark:text-emerald-400",
    error: "border-red-500/25 bg-red-500/[0.06] text-red-600 dark:text-red-400",
    info: "border-surface-border bg-surface-base text-muted-foreground",
  }[tone];
  return (
    <div className={cn("flex items-start gap-2 rounded-lg border px-3 py-2.5 text-[13px] leading-relaxed", cls)} role={tone === "error" ? "alert" : "status"}>
      {children}
    </div>
  );
}
