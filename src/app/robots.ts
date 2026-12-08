import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const base = process.env.APP_URL?.replace(/\/+$/, "");
  return {
    rules: [{ userAgent: "*", allow: ["/", "/features", "/pricing", "/security", "/contact", "/terms", "/privacy"], disallow: ["/api/", "/platform", "/invite/"] }],
    ...(base ? { sitemap: `${base}/sitemap.xml` } : {}),
  };
}
