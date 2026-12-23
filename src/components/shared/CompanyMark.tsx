"use client";

import { useState } from "react";
import { companyInitials, type Branding } from "@/lib/branding";
import { avatarTextColor } from "./avatar-text";
import { cn } from "@/lib/utils";

/**
 * The company's logo, or its initials on its colour when there is no logo (or it fails to
 * load). Square with soft corners, so wide and tall logos both sit well.
 */
export function CompanyMark({ branding, size = 28, className }: { branding: Pick<Branding, "name" | "logoUrl" | "brandColor">; size?: number; className?: string }) {
  const [failed, setFailed] = useState(false);
  const radius = Math.round(size * 0.24);
  if (branding.logoUrl && !failed) {
    return (
      <span
        className={cn("shrink-0 inline-flex items-center justify-center overflow-hidden bg-white ring-1 ring-black/5 dark:ring-white/10", className)}
        style={{ width: size, height: size, borderRadius: radius }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={branding.logoUrl} alt={`${branding.name} logo`} className="w-full h-full object-contain" onError={() => setFailed(true)} />
      </span>
    );
  }
  const bg = branding.brandColor ?? "#0B6A80";
  return (
    <span
      className={cn("shrink-0 inline-flex items-center justify-center font-semibold select-none", className)}
      style={{ width: size, height: size, borderRadius: radius, background: bg, color: avatarTextColor(bg), fontSize: Math.max(9, Math.round(size * 0.4)) }}
      aria-hidden
    >
      {companyInitials(branding.name)}
    </span>
  );
}
