import type { NextAuthConfig } from "next-auth";
import { NextResponse } from "next/server";

/**
 * Auth config for the Edge runtime (middleware). No database or bcrypt here;
 * the Credentials provider lives in src/lib/auth.ts.
 */

/** Pages anyone can open, signed in or not (marketing site, legal, auth flows). */
const PUBLIC_EXACT = new Set([
  "/",
  "/features",
  "/pricing",
  "/security",
  "/contact",
  "/terms",
  "/privacy",
  "/download",
  "/whats-new",
  "/help",
  "/verify-email",
  "/robots.txt",
  "/sitemap.xml",
]);
// /api/desktop: the Windows app looks for updates here, signed in or not.
// GitHub's webhook is signed (checked in the route); the GitHub setup redirect and the daily
// clean-up check who is calling themselves (session / CRON_SECRET).
const PUBLIC_PREFIXES = ["/help/", "/invite/", "/api/public/", "/api/health", "/api/desktop/", "/api/github/webhook", "/api/github/setup", "/api/cron/"];

/**
 * Auth pages are public. They redirect an already signed-in user themselves,
 * on the server, after full validation: the middleware only sees that the
 * cookie decodes, so redirecting here could loop on a revoked session.
 */
const AUTH_ONLY = new Set(["/login", "/signup", "/forgot-password", "/reset-password"]);

/**
 * First part of every address that needs an account. A signed-out visitor is sent to sign in for
 * these; any other address doesn't exist, so they get the website's "page not found" instead of a
 * sign-in form that leads nowhere. A new folder in src/app/(app) belongs here: the test checks it.
 */
export const APP_SECTIONS = new Set([
  "admin",
  "board",
  "browse",
  "calendar",
  "chat",
  "deployments",
  "docs",
  "environments",
  "expenses",
  "github",
  "import",
  "issues",
  "meetings",
  "my-tasks",
  "overview",
  "page-tracker",
  "people",
  "profile",
  "reports",
  "teams",
  "change-password",
  "platform",
  "welcome-back",
]);

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_EXACT.has(pathname) || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p));
}

export const authConfig: NextAuthConfig = {
  secret: process.env.AUTH_SECRET,
  trustHost: true,
  providers: [],
  pages: {
    signIn: "/login",
  },
  callbacks: {
    authorized({ auth, request: { nextUrl } }) {
      const isLoggedIn = !!auth?.user;
      const pathname = nextUrl.pathname;

      // Signed-in people get the home page with "Welcome back" and their workspace on top (like
      // Slack and Jira). A rewrite, so the address stays "/" and visitors keep the static page.
      // The page validates the session itself; a revoked one just shows the ordinary home page.
      if (pathname === "/" && isLoggedIn && !auth?.user?.mustChangePassword) {
        return NextResponse.rewrite(new URL("/welcome-back", nextUrl));
      }

      if (isPublicPath(pathname)) return true;

      if (AUTH_ONLY.has(pathname)) return true;

      if (!isLoggedIn) {
        if (pathname.startsWith("/api/")) {
          return Response.json({ error: "unauthorized" }, { status: 401 });
        }
        if (!APP_SECTIONS.has(pathname.split("/")[1])) return NextResponse.rewrite(new URL("/lost", nextUrl));
        const url = new URL("/login", nextUrl);
        url.searchParams.set("callbackUrl", pathname + nextUrl.search);
        return Response.redirect(url);
      }

      if (auth?.user?.mustChangePassword && pathname !== "/change-password") {
        return Response.redirect(new URL("/change-password", nextUrl));
      }

      // IFlow staff console. The pages re-check against the database.
      if (pathname.startsWith("/platform") && !auth?.user?.isPlatformAdmin) {
        return Response.redirect(new URL("/overview", nextUrl));
      }

      return true;
    },
    session({ session, token }) {
      if (token) {
        session.user.id = token.id;
        session.user.username = token.username;
        session.user.displayName = token.displayName;
        session.user.role = token.role;
        session.user.department = token.department;
        session.user.avatarColor = token.avatarColor;
        session.user.mustChangePassword = token.mustChangePassword;
        session.user.orgId = token.orgId;
        session.user.orgSlug = token.orgSlug;
        session.user.orgName = token.orgName;
        session.user.isPlatformAdmin = !!token.isPlatformAdmin;
        session.user.hasVerifiedEmail = !!token.hasVerifiedEmail;
        session.user.toolsOff = token.toolsOff ?? [];
      }
      return session;
    },
  },
  session: { strategy: "jwt" },
};
