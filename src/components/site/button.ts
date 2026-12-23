/**
 * Class helper for website buttons (DESIGN §5.4). Server-safe: no React, no "use client",
 * so a next/link or a ui-kit Button can look like a site button.
 * The look lives in src/styles/site.css (.site-btn, .site-btn-{size}, .site-btn-{variant}).
 */
export type SiteButtonVariant = "primary" | "secondary" | "marker" | "outline-light";
export type SiteButtonSize = "md" | "sm";

export function siteButton(variant: SiteButtonVariant = "primary", size: SiteButtonSize = "md", className?: string) {
  return ["site-btn", `site-btn-${size}`, `site-btn-${variant}`, className].filter(Boolean).join(" ");
}
