"use server";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function pingPresence() {
  const session = await auth();
  if (!session?.user?.id) return;

  try {
    // At most one write a minute per person, however many tabs ping: "online" means seen in the last 5 minutes.
    await prisma.user.updateMany({
      where: { id: session.user.id, OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: new Date(Date.now() - 60_000) } }] },
      data: { lastSeenAt: new Date() },
    });
  } catch (error) {
    // Ignore errors for simple presence pings
  }
}

export async function setOffline() {
  const session = await auth();
  if (!session?.user?.id) return;
  try {
    await prisma.user.update({
      where: { id: session.user.id },
      data: { lastSeenAt: null },
    });
  } catch (error) {}
}
