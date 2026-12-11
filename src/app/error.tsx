"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RotateCw } from "lucide-react";
import { Button, buttonStyles } from "@/components/ui";

/** Errors outside the app shell (website, sign-in pages, staff console). */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("App error:", error);
  }, [error]);

  return (
    <div role="alert" className="min-h-[100dvh] flex items-center justify-center bg-background text-foreground p-6">
      <div className="max-w-md">
        <h1 className="text-3xl font-semibold tracking-[-0.01em]">This page didn’t load</h1>
        <p className="text-base leading-relaxed text-muted-foreground mt-2">
          Something failed while loading it. Try again, or go back to the start.
        </p>
        {error.digest && (
          <p className="text-xs text-muted-foreground mt-3">
            Reference: <span className="font-mono text-foreground/80">{error.digest}</span>
          </p>
        )}
        <div className="flex flex-wrap gap-2 mt-6">
          <Button variant="primary" size="lg" onClick={reset}>
            <RotateCw size={15} /> Try again
          </Button>
          <Link href="/" className={buttonStyles("secondary", "lg")}>
            Go to the IFlow home page
          </Link>
        </div>
      </div>
    </div>
  );
}
