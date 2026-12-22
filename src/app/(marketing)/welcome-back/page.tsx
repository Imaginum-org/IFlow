import type { Metadata } from "next";
import { HomeSections } from "@/components/site/HomeSections";
import { WelcomeBack } from "@/components/site/WelcomeBack";
import { getCachedSession } from "@/lib/queries";

/**
 * The homepage for people who are already signed in. The middleware serves it at "/" (a rewrite,
 * so the address doesn't change); visitors keep the static page.tsx next door.
 */
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Welcome back · IFlow",
  robots: { index: false },
};

export default async function WelcomeBackPage() {
  // Fully validated session. If it was revoked (the middleware only checks that the cookie
  // decodes), this is simply the ordinary homepage.
  const session = await getCachedSession();
  return (
    <>
      {session?.user && <WelcomeBack user={session.user} />}
      <HomeSections />
    </>
  );
}
