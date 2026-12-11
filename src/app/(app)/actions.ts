"use server";

import { cookies } from "next/headers";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isId } from "@/lib/validators";

/** Remembers the project the person last switched to (read by lib/project.ts on the server only). */
export async function setProjectCookie(projectId: string) {
  const session = await auth();
  if (!session?.user?.id || !isId(projectId)) return;
  // Only a project in the caller's own company (the client is company-scoped).
  const exists = await prisma.project.count({ where: { id: projectId } });
  if (exists === 0) return;

  const cookieStore = await cookies();
  cookieStore.set("iflow_active_project", projectId, {
    path: "/",
    maxAge: 60 * 60 * 24 * 30, // 30 days
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
}
