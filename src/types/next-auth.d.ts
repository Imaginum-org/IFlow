import type { Role, Department } from "@prisma/client";
import type { ToolKey } from "@/lib/tools";
import "next-auth";

/** Fields every signed-in session carries. `role` is the user's role inside `orgId`. */
type IFlowSessionUser = {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  department: Department;
  avatarColor: string;
  mustChangePassword: boolean;
  /** The one organization this user belongs to (v1: one company per user). */
  orgId: string;
  orgSlug: string;
  orgName: string;
  /** IFlow staff: may open /platform. */
  isPlatformAdmin: boolean;
  /** The sign-in email has been confirmed by its owner. */
  hasVerifiedEmail: boolean;
  /** Tools an admin closed to this person (src/lib/tools.ts). Empty for admins. Check it with hasTool(). */
  toolsOff: ToolKey[];
};

declare module "next-auth" {
  interface User extends IFlowSessionUser {
    /** User.sessionVersion at sign-in; carried into the JWT, never exposed in the session. */
    sv?: number;
  }

  interface Session {
    user: IFlowSessionUser;
  }
}

declare module "next-auth/jwt" {
  interface JWT extends IFlowSessionUser {
    /** Must equal User.sessionVersion, or the session is ended (password changed/reset elsewhere). */
    sv?: number;
  }
}
