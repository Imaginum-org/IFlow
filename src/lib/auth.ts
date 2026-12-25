import NextAuth, { CredentialsSignin } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import type { Department, OrgStatus, Role } from "@prisma/client";
import { basePrisma } from "@/lib/db/base";
import { authConfig } from "@/lib/auth.config";
import { clientIp } from "@/lib/rate-limit";
import { reserveLoginAttempt } from "@/lib/login-limit";
import { log } from "@/lib/log";
import { cleanTools, closedTools, type ToolKey } from "@/lib/tools";

// Sign-in runs before there is a session (so before there is an organization):
// it uses the unscoped client and looks the user up by globally-unique email/username.

class RateLimited extends CredentialsSignin {
  code = "rate_limited";
}
class WorkspaceUnavailable extends CredentialsSignin {
  code = "workspace_unavailable";
}

/** Organizations whose members may sign in. */
export function orgAllowsSignIn(status: OrgStatus): boolean {
  return status === "ACTIVE" || status === "TRIAL";
}

/** The columns that decide which tools someone has (Admin → Tools and access). */
const ORG_TOOLS = { toolsOff: true, memberToolsOff: true, managerToolsOff: true } as const;
type ToolColumns = { role: Role; toolsOn: string[]; toolsOff: string[]; organization: { toolsOff: string[]; memberToolsOff: string[]; managerToolsOff: string[] } };
const toolsClosedTo = (u: ToolColumns): ToolKey[] =>
  closedTools(
    u.role,
    { company: cleanTools(u.organization.toolsOff), member: cleanTools(u.organization.memberToolsOff), manager: cleanTools(u.organization.managerToolsOff) },
    { on: cleanTools(u.toolsOn), off: cleanTools(u.toolsOff) },
  );

type ProfileRow = {
  mustChangePassword: boolean;
  isActive: boolean;
  role: Role;
  department: Department;
  avatarColor: string;
  displayName: string;
  isPlatformAdmin: boolean;
  emailVerifiedAt: Date | null;
  sessionVersion: number;
  organizationId: string;
  toolsOn: string[];
  toolsOff: string[];
  organization: { slug: string; name: string; status: OrgStatus; toolsOff: string[]; memberToolsOff: string[]; managerToolsOff: string[] };
};
const PROFILE_TTL_MS = 30_000;
/** If the database can't be reached, a session is kept on its last check for at most this long. */
const MAX_UNCHECKED_MS = 5 * 60_000;
// Stored on globalThis: Next compiles each route into its own bundle (and HMR
// reloads modules), so a plain module-level Map would be duplicated and never hit.
const g = globalThis as unknown as {
  __iflowProfileCache?: Map<string, { at: number; value: ProfileRow | null }>;
  __iflowProfileInflight?: Map<string, Promise<ProfileRow | null>>;
};
const profileCache = (g.__iflowProfileCache ??= new Map());
const profileInflight = (g.__iflowProfileInflight ??= new Map());

async function getProfile(id: string): Promise<ProfileRow | null> {
  const hit = profileCache.get(id);
  // Never trust a cached "must change password" — it flips right after the user changes it.
  if (hit && Date.now() - hit.at < PROFILE_TTL_MS && !hit.value?.mustChangePassword) return hit.value;
  // Collapse concurrent lookups (layout + page + actions render together).
  const pending = profileInflight.get(id);
  if (pending) return pending;
  const p = basePrisma.user
    .findUnique({
      where: { id },
      select: {
        mustChangePassword: true,
        isActive: true,
        role: true,
        department: true,
        avatarColor: true,
        displayName: true,
        isPlatformAdmin: true,
        emailVerifiedAt: true,
        sessionVersion: true,
        organizationId: true,
        toolsOn: true,
        toolsOff: true,
        organization: { select: { slug: true, name: true, status: true, ...ORG_TOOLS } },
      },
    })
    .then((value) => {
      profileCache.set(id, { at: Date.now(), value });
      if (profileCache.size > 2000) profileCache.delete(profileCache.keys().next().value as string);
      return value;
    })
    .finally(() => profileInflight.delete(id));
  profileInflight.set(id, p);
  return p;
}

/** Drop a user's cached profile (call after password/role/active/org changes). */
export function invalidateProfile(id: string) {
  profileCache.delete(id);
}

/** Drop the cached profiles of a whole company (call after changing its tools). */
export function invalidateOrgProfiles(orgId: string) {
  for (const [id, hit] of profileCache) if (hit.value?.organizationId === orgId) profileCache.delete(id);
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    CredentialsProvider({
      name: "credentials",
      credentials: {
        identifier: { label: "Email or username", type: "text" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, request) {
        // `username` is still accepted from older clients.
        const raw = credentials?.identifier ?? (credentials as Record<string, unknown> | undefined)?.username;
        if (!raw || !credentials?.password) return null;
        const identifier = String(raw).trim().toLowerCase();
        const password = String(credentials.password);
        if (identifier.length > 254 || password.length > 200) return null;

        const ip = request ? clientIp(request.headers) : "unknown";
        // Limits (lib/login-limit.ts): only failed sign-ins count against an account. The
        // failure slot is taken before bcrypt, so parallel guesses can't all get through,
        // and handed back below when the password is right.
        const attempt = await reserveLoginAttempt(identifier, ip);
        if (!attempt.ok) {
          log.warn("auth.login.rate_limited", { ip }); // never the identifier (an email) or the password
          throw new RateLimited();
        }

        const user = await basePrisma.user.findUnique({
          where: identifier.includes("@") ? { email: identifier } : { username: identifier },
          include: { organization: { select: { id: true, slug: true, name: true, status: true, ...ORG_TOOLS } } },
        });

        // Same response for "no such user", "inactive" and "wrong password": no account probing.
        // Hash anyway when the user is missing so response time doesn't leak which case it was.
        const passwordMatch = await bcrypt.compare(
          password,
          user?.passwordHash ?? "$2a$12$CwTycUXWue0Thq9StjUM0uJ8n0pQ8b1Qn6cFq0b0lX9p6Qe7sZ2nS",
        );
        if (!user || !user.isActive || !passwordMatch) return null; // the failure stays counted
        await attempt.release(); // right password: successful sign-ins don't count

        if (!orgAllowsSignIn(user.organization.status) && !user.isPlatformAdmin) throw new WorkspaceUnavailable();

        return {
          id: user.id,
          username: user.username,
          displayName: user.displayName,
          role: user.role,
          department: user.department,
          avatarColor: user.avatarColor,
          mustChangePassword: user.mustChangePassword,
          orgId: user.organization.id,
          orgSlug: user.organization.slug,
          orgName: user.organization.name,
          isPlatformAdmin: user.isPlatformAdmin,
          hasVerifiedEmail: !!user.emailVerifiedAt,
          toolsOff: toolsClosedTo(user),
          sv: user.sessionVersion,
        };
      },
    }),
  ],
  session: {
    strategy: "jwt",
    maxAge: 7 * 24 * 60 * 60,
    updateAge: 60 * 60,
  },
  callbacks: {
    ...authConfig.callbacks,
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id as string;
        token.username = user.username;
        token.displayName = user.displayName;
        token.role = user.role;
        token.department = user.department;
        token.avatarColor = user.avatarColor;
        token.mustChangePassword = user.mustChangePassword;
        token.orgId = user.orgId;
        token.orgSlug = user.orgSlug;
        token.orgName = user.orgName;
        token.isPlatformAdmin = user.isPlatformAdmin;
        token.hasVerifiedEmail = user.hasVerifiedEmail;
        token.toolsOff = user.toolsOff;
        token.sv = user.sv ?? 0;
        (token as { checkedAt?: number }).checkedAt = Date.now();
        return token;
      }
      // auth() runs on every page render and server action, so the refresh is
      // cached in-process for a short TTL: a deactivation, role change,
      // password reset or workspace suspension takes effect within PROFILE_TTL_MS.
      if (token.id) {
        try {
          const db = await getProfile(token.id);
          if (!db?.isActive) return null;
          if (!orgAllowsSignIn(db.organization.status) && !db.isPlatformAdmin) return null;
          // Password changed/reset since this session started (also ends pre-v1 sessions, which carry no version).
          if (token.sv !== db.sessionVersion) return null;
          // A token minted for one organization is never re-pointed at another.
          if (token.orgId !== db.organizationId) return null;
          token.mustChangePassword = db.mustChangePassword;
          token.role = db.role;
          token.department = db.department;
          token.avatarColor = db.avatarColor;
          token.displayName = db.displayName;
          token.orgId = db.organizationId;
          token.orgSlug = db.organization.slug;
          token.orgName = db.organization.name;
          token.isPlatformAdmin = db.isPlatformAdmin;
          token.hasVerifiedEmail = !!db.emailVerifiedAt;
          token.toolsOff = toolsClosedTo(db);
          (token as { checkedAt?: number }).checkedAt = Date.now();
        } catch (error) {
          log.warn("auth.session.recheck_failed", { userId: token.id, error });
          // Database briefly unreachable: keep the last known token rather than signing everyone
          // out, but only for a few minutes, so a deactivation can't be outlived by an outage.
          const checkedAt = (token as { checkedAt?: number }).checkedAt;
          if (typeof checkedAt !== "number" || Date.now() - checkedAt > MAX_UNCHECKED_MS) return null;
        }
      }
      return token;
    },
  },
  pages: {
    signIn: "/login",
  },
});
