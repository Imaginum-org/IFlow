import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  serverExternalPackages: ["bcryptjs"],
  experimental: {
    serverActions: {
      // Hosts allowed to post server actions. Add your domains with APP_HOSTS="app.example.com,www.example.com".
      allowedOrigins: [
        "localhost:3000",
        "iflow-imag.vercel.app",
        "iflow.unideals.in",
        ...(process.env.APP_HOSTS ?? "").split(",").map((h) => h.trim()).filter(Boolean),
      ],
    },
    optimizePackageImports: ["lucide-react", "date-fns", "framer-motion", "recharts"],
    // Keep dynamic pages in the client router cache for 30s: back/forward
    // and repeat navigations render instantly without refetching.
    // Mutations already call router.refresh(), which bypasses this cache.
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
  },
  // Lets CI / verification builds run without touching a running `next dev` (.next).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  // Skip type checking during build (types are checked separately)
  typescript: {
    ignoreBuildErrors: false,
  },
  // Skip linting during build for speed
  eslint: {
    ignoreDuringBuilds: true,
  },
  async redirects() {
    // Docs was called Wiki until Dec 2026: old links and bookmarks keep working.
    return [
      { source: "/wiki", destination: "/docs", permanent: false },
      { source: "/wiki/:id", destination: "/docs/:id", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
        ],
      },
      {
        // One-time links: never let the token leak through the Referer header.
        source: "/(reset-password|verify-email|invite/.*)",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
    ];
  },
};

export default nextConfig;
