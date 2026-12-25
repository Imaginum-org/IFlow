import type { Metadata } from "next";
import { notFound } from "next/navigation";

/**
 * What a visitor gets at an address that doesn't exist: the middleware rewrites it here, so the
 * address stays as typed and the answer is the website's own 404 (../not-found.tsx).
 */
export const dynamic = "force-static";
export const metadata: Metadata = { title: "Page not found · IFlow", robots: { index: false } };

export default function LostPage(): never {
  notFound();
}
