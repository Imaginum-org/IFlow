import type { MetadataRoute } from "next";
import { ARTICLES, helpHref } from "@/lib/help/articles";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
  return ["", "/features", "/pricing", "/security", "/download", "/whats-new", "/help", ...ARTICLES.map((a) => helpHref(a.slug)), "/contact", "/signup", "/terms", "/privacy"].map((p) => ({
    url: `${base}${p}`,
    changeFrequency: "monthly",
    priority: p === "" ? 1 : 0.6,
  }));
}
