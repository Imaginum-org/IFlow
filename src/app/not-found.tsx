import Link from "next/link";
import { buttonStyles } from "@/components/ui/styles";

export default function NotFound() {
  return (
    <main className="min-h-[100dvh] flex items-center justify-center bg-background text-foreground p-6">
      <div className="max-w-md">
        <p className="text-sm text-muted-foreground">404</p>
        <h1 className="text-3xl font-semibold tracking-[-0.01em] mt-1">This page doesn’t exist</h1>
        <p className="text-base leading-relaxed text-muted-foreground mt-2">
          The link may be out of date, or you may not have access to what it points to. Check the address, or start
          again from Overview.
        </p>
        <div className="flex flex-wrap gap-2 mt-6">
          <Link href="/overview" className={buttonStyles("primary", "lg")}>
            Go to Overview
          </Link>
          <Link href="/" className={buttonStyles("secondary", "lg")}>
            IFlow home page
          </Link>
        </div>
      </div>
    </main>
  );
}
