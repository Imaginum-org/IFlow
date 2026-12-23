"use client";

import { useEffect, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RotateCw } from "lucide-react";
import { Sketch } from "@/components/sketch";
import { Button, buttonStyles } from "@/components/ui";

/**
 * Errors inside the product render here, inside the app shell: the sidebar and top
 * bar stay, so people can retry or go somewhere else without a full reload.
 */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  const [retrying, startTransition] = useTransition();

  useEffect(() => {
    console.error("Page error:", error);
  }, [error]);

  // Re-fetch the server data as well as re-rendering, so a failed server render retries too.
  const retry = () =>
    startTransition(() => {
      router.refresh();
      reset();
    });

  return (
    <div role="alert" className="flex-1 flex items-center justify-center px-6 py-16">
      <div className="max-w-md">
        <Sketch name="tangle" draw className="w-52 max-w-full -ml-2 mb-4 text-foreground" />
        <h1 className="page-title">This page didn’t load</h1>
        <p className="mt-2 text-base leading-relaxed text-muted-foreground">
          Something failed while loading it. Anything you had already saved is safe. Try again, or open another page
          from the sidebar.
        </p>
        {error.digest && (
          <p className="mt-3 text-xs text-muted-foreground">
            If this keeps happening, send this reference to your admin: <span className="font-mono text-foreground/80">{error.digest}</span>
          </p>
        )}
        <div className="mt-6 flex flex-wrap gap-2">
          <Button variant="primary" onClick={retry} loading={retrying}>
            {!retrying && <RotateCw size={14} />} Try again
          </Button>
          <Link href="/overview" className={buttonStyles("secondary", "md")}>
            Go to Overview
          </Link>
        </div>
      </div>
    </div>
  );
}
