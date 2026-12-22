import NextAuth from "next-auth";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { authConfig } from "@/lib/auth.config";

const { auth } = NextAuth(authConfig);
const runAuth = auth as unknown as (req: NextRequest, ev: NextFetchEvent) => Promise<Response | undefined>;

export default async function middleware(req: NextRequest, ev: NextFetchEvent) {
  const res = await runAuth(req, ev);
  const target = res?.headers.get("x-middleware-rewrite");
  if (!res || !target) return res;

  // next-auth hands the config a URL rebuilt from NEXTAUTH_URL. A rewrite must stay on the host
  // this request came in on, or Next would proxy it to another origin.
  const url = req.nextUrl.clone();
  url.pathname = new URL(target).pathname;
  const out = NextResponse.rewrite(url);
  for (const cookie of res.headers.getSetCookie()) out.headers.append("set-cookie", cookie);
  return out;
}

export const config = {
  matcher: ["/((?!api/auth|_next/static|_next/image|_next/data|favicon.ico|_not-found|404|.*\\..*).*)"],
};
