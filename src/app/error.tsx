"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RotateCw } from "lucide-react";
import { LostPage } from "@/components/shared/LostPage";
import { Button, buttonStyles } from "@/components/ui";

/** Errors outside the app shell (website, sign-in pages, staff console). */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("App error:", error);
  }, [error]);

  return (
    <LostPage
      role="alert"
      sketch="tangle"
      title="This page didn’t load"
      actions={
        <>
          <Button variant="primary" size="lg" onClick={reset}>
            <RotateCw size={15} /> Try again
          </Button>
          <Link href="/" className={buttonStyles("secondary", "lg")}>
            Go to the IFlow home page
          </Link>
        </>
      }
    >
      Something failed while loading it. Try again, or go back to the start.
      {error.digest && (
        <span className="block text-xs mt-3">
          Reference: <span className="font-mono text-foreground/80">{error.digest}</span>
        </span>
      )}
    </LostPage>
  );
}
