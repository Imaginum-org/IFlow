import { prisma } from "@/lib/prisma";
import { googleConfig, redirectUri } from "./google";

export async function getMeetingsPageData(projectId: string, origin: string) {
  const [meetings, users, conn] = await Promise.all([
    prisma.meeting.findMany({
      where: { projectId },
      orderBy: { startUtc: "desc" },
      take: 300,
      include: {
        attendees: { orderBy: { email: "asc" } },
        exceptions: true,
        createdBy: { select: { displayName: true } },
      },
    }),
    prisma.user.findMany({
      where: { isActive: true },
      select: { id: true, displayName: true, avatarColor: true, role: true, department: true, email: true },
      orderBy: { displayName: "asc" },
    }),
    // One connection per organization; the scoped client picks this organization's.
    prisma.googleConnection.findFirst({
      // Never select the refresh token for anything that reaches the client.
      select: { email: true, calendarId: true, calendarName: true, status: true, lastError: true, connectedAt: true },
    }),
  ]);

  return {
    meetings,
    members: users,
    connection: {
      configured: !!googleConfig(),
      redirectUri: redirectUri(origin),
      connected: !!conn,
      email: conn?.email ?? null,
      calendarId: conn?.calendarId ?? null,
      calendarName: conn?.calendarName ?? null,
      status: conn?.status ?? null,
      lastError: conn?.lastError ?? null,
    },
  };
}

export type MeetingsPageData = Awaited<ReturnType<typeof getMeetingsPageData>>;
export type MeetingRow = MeetingsPageData["meetings"][number];
export type MemberRow = MeetingsPageData["members"][number];
export type ConnectionInfo = MeetingsPageData["connection"];
