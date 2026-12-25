/**
 * "Welcome back" at the top of the homepage for signed-in people, like Slack and Jira: their
 * workspace one click away, and what is waiting for them next to it. Server component; every
 * query goes through the company-scoped client and the board access rules.
 */
import { Marked } from "@/components/sketch";
import Link from "next/link";
import { ArrowRight, CalendarDays, LayoutGrid, ListTodo, MessagesSquare, SquareKanban, UserPlus } from "lucide-react";
import { accessibleBoardIds, ticketHref, viewerOf } from "@/lib/authz/boards";
import { companyTimeZone } from "@/lib/dashboard/queries";
import { companyInitials } from "@/lib/branding";
import { log } from "@/lib/log";
import { prisma } from "@/lib/prisma";
import { getCachedBranding } from "@/lib/queries";
import { signupsOpen } from "@/lib/signup-mode";
import { hasTool, type ToolKey } from "@/lib/tools";
import { avatarTextColor } from "@/components/shared/avatar-text";
import { Slab } from "./Slab";
import { SwitchAccountButton } from "./SwitchAccountButton";

type WelcomeUser = { id: string; displayName: string; username: string; role: "ADMIN" | "MANAGER" | "MEMBER"; orgName: string; mustChangePassword: boolean; toolsOff: ToolKey[] };

const FACES = 5;

async function loadWorkspace(user: WelcomeUser) {
  const mine = {
    OR: [{ assigneeId: user.id }, { extraAssignees: { some: { userId: user.id } } }],
    completedAt: null,
    column: { category: { not: "DONE" as const } },
  };
  const [branding, people, memberCount, openCount, next, accessible, timeZone] = await Promise.all([
    getCachedBranding(),
    prisma.user.findMany({
      where: { isActive: true },
      orderBy: [{ lastSeenAt: { sort: "desc", nulls: "last" } }, { createdAt: "asc" }],
      take: FACES,
      select: { id: true, displayName: true, avatarColor: true },
    }),
    prisma.user.count({ where: { isActive: true } }),
    prisma.ticket.count({ where: mine }),
    prisma.ticket.findMany({
      where: mine,
      orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { updatedAt: "desc" }],
      take: 3,
      select: { id: true, boardId: true, number: true, title: true, dueDate: true, board: { select: { key: true } } },
    }),
    accessibleBoardIds(user.id, user.role),
    companyTimeZone(),
  ]);
  return { branding, people, memberCount, openCount, timeZone, next: next.map((t) => ({ ...t, href: ticketHref(t, accessible) })) };
}

const dueLabel = (d: Date, timeZone: string) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone });

export async function WelcomeBack({ user }: { user: WelcomeUser }) {
  // The homepage must open even when the database doesn't: fall back to the name in the session.
  const ws = await loadWorkspace(user).catch((error) => {
    log.warn("welcome.load_failed", { userId: user.id, error });
    return null;
  });
  const first = (user.displayName || user.username).trim().split(/\s+/)[0];
  const name = ws?.branding.name || user.orgName;
  const color = ws?.branding.brandColor ?? "#0B6A80";
  const more = ws ? ws.memberCount - ws.people.length : 0;

  return (
    <section className="site-wb" data-signed-in aria-labelledby="wb-title">
      <Slab>
        <div className="site-wb-in">
          <header className="site-wb-head">
            <h2 className="site-d2" id="wb-title">
              Welcome back, <Marked as="swoosh">{first}</Marked>
            </h2>
            <p>Open your workspace to pick up where you left off.</p>
          </header>

          <div className="site-wb-grid">
            <div>
              <h3 className="site-wb-label">
                <LayoutGrid size={18} aria-hidden="true" />
                My workspace
              </h3>
              <div className="site-wb-card">
                <Link href="/overview" className="site-wb-ws">
                  {ws?.branding.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- served by our own API with its own cache headers
                    <img className="site-wb-logo" src={ws.branding.logoUrl} alt="" width={64} height={64} />
                  ) : (
                    <span className="site-wb-logo" style={{ background: color, color: avatarTextColor(color) }} aria-hidden="true">
                      {companyInitials(name)}
                    </span>
                  )}
                  <span className="site-wb-ws-text">
                    <b>{name}</b>
                    {ws && (
                      <span className="site-wb-members">
                        <span className="site-avs" aria-hidden="true">
                          {ws.people.map((p) => (
                            <span key={p.id} className="site-av" style={{ background: p.avatarColor, color: avatarTextColor(p.avatarColor) }}>
                              {companyInitials(p.displayName)}
                            </span>
                          ))}
                          {more > 0 && <span className="site-av site-wb-more">+{more}</span>}
                        </span>
                        {ws.memberCount} {ws.memberCount === 1 ? "member" : "members"}
                      </span>
                    )}
                  </span>
                  <span className="site-wb-open">
                    Open
                    <ArrowRight size={18} aria-hidden="true" />
                  </span>
                </Link>

                <nav className="site-wb-jump" aria-label="Jump into your workspace">
                  <Link href="/my-tasks">
                    <ListTodo size={17} aria-hidden="true" />
                    My Tasks
                  </Link>
                  {hasTool(user, "chat") && (
                    <Link href="/chat">
                      <MessagesSquare size={17} aria-hidden="true" />
                      Chat
                    </Link>
                  )}
                  {hasTool(user, "issues") && (
                    <Link href="/issues">
                      <SquareKanban size={17} aria-hidden="true" />
                      All issues
                    </Link>
                  )}
                  {hasTool(user, "calendar") && (
                    <Link href="/calendar">
                      <CalendarDays size={17} aria-hidden="true" />
                      Calendar
                    </Link>
                  )}
                </nav>

                <div className="site-wb-foot">
                  <p>
                    Not seeing your workspace? <SwitchAccountButton to="/login">Try a different email address</SwitchAccountButton>
                  </p>
                  {signupsOpen() && (
                    <p>
                      Starting something new? <SwitchAccountButton to="/signup">Create a new workspace</SwitchAccountButton>
                    </p>
                  )}
                  <p className="site-caption">Both sign you out of {name} on this browser first.</p>
                </div>
              </div>
            </div>

            <div>
              <h3 className="site-wb-label">
                <ListTodo size={18} aria-hidden="true" />
                Up next for you
              </h3>
              <div className="site-wb-card site-wb-next">
                {ws && ws.next.length > 0 ? (
                  <>
                    <ul>
                      {ws.next.map((t) => (
                        <li key={t.id}>
                          <Link href={t.href}>
                            <span className="site-mono">
                              {t.board.key}-{t.number}
                            </span>
                            <span className="site-wb-t">{t.title}</span>
                            {t.dueDate && <span className="site-wb-due">{dueLabel(t.dueDate, ws.timeZone)}</span>}
                          </Link>
                        </li>
                      ))}
                    </ul>
                    <Link className="site-link" href="/my-tasks">
                      {ws.openCount > ws.next.length ? `See all ${ws.openCount} open issues` : "Go to My Tasks"}
                    </Link>
                  </>
                ) : (
                  <p className="site-wb-empty">{ws ? "Nothing is assigned to you right now." : "We couldn’t load your issues just now. Your workspace may still open."}</p>
                )}
              </div>
              {user.role === "ADMIN" && (
                <Link className="site-wb-card site-wb-invite" href="/people">
                  <UserPlus size={20} aria-hidden="true" />
                  <span>
                    <b>Invite your teammates</b>
                    Work moves faster when everyone is here.
                  </span>
                  <ArrowRight size={18} aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>
        </div>
      </Slab>
    </section>
  );
}
