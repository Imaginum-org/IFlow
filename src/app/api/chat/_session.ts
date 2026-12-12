import { auth } from "@/lib/auth";
import type { ChatViewer } from "@/lib/chat/access";

export const NO_STORE = { "Cache-Control": "no-store" };

/** The signed-in person as a chat viewer, or null. */
export async function chatViewer(): Promise<(ChatViewer & { orgId: string }) | null> {
  const session = await auth();
  if (!session?.user?.id) return null;
  return { id: session.user.id, role: session.user.role, displayName: session.user.displayName, orgId: session.user.orgId };
}

export const unauthorized = () => Response.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });
export const notFound = () => Response.json({ error: "not_found" }, { status: 404, headers: NO_STORE });
