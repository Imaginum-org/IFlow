import { getCachedBranding, getCachedProjects, getCachedSession, getCachedUsers } from "@/lib/queries";
import { channelList, ensureDefaultChannel } from "@/lib/chat/service";
import type { ChatViewer } from "@/lib/chat/access";

/** What every chat page needs: the viewer, their conversations, people, projects and the company's branding. */
export async function chatBase() {
  const session = await getCachedSession();
  if (!session?.user) return null;
  const viewer: ChatViewer & { username: string } = {
    id: session.user.id,
    role: session.user.role,
    displayName: session.user.displayName,
    username: session.user.username,
  };
  const defaultId = await ensureDefaultChannel(viewer);
  const [channels, users, projects, branding] = await Promise.all([channelList(viewer), getCachedUsers(), getCachedProjects(), getCachedBranding()]);
  return {
    viewer,
    defaultId,
    channels,
    branding,
    people: users.filter((u) => u.id !== viewer.id).map((u) => ({ id: u.id, displayName: u.displayName, avatarColor: u.avatarColor ?? "#0B6A80", username: u.username })),
    projects: projects.map((p) => ({ id: p.id, name: p.name })),
  };
}
