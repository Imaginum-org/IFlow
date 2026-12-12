import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { safeCallbackUrl } from "@/lib/safe-redirect";
import { AuthShell } from "@/components/shared/AuthShell";
import { LoginForm, type LoginNotice } from "./LoginForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign in · IFlow" };

type Search = { callbackUrl?: string; changed?: string; reset?: string; joined?: string };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const callbackUrl = safeCallbackUrl(sp.callbackUrl);

  // Fully validated session (the middleware only checks that the cookie decodes).
  const session = await auth();
  if (session?.user) redirect(session.user.mustChangePassword ? "/change-password" : callbackUrl);

  const notice: LoginNotice | undefined = sp.changed === "1" ? "changed" : sp.reset === "1" ? "reset" : sp.joined === "1" ? "joined" : undefined;

  return (
    <AuthShell>
      <LoginForm callbackUrl={callbackUrl} notice={notice} />
    </AuthShell>
  );
}
