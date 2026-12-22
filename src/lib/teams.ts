/** Rules for Teams that both the server and the browser use. */

export const MAX_TEAM_NAME = 60;
export const MAX_TEAM_DESCRIPTION = 500;
export const MAX_TEAM_MEMBERS = 200;

export type TeamRights = {
  /** Change the name and description, add people. */
  edit: boolean;
  /** Remove other people, delete the team. */
  manage: boolean;
  /** Join without being added. */
  join: boolean;
};

export function teamRights(me: { id: string; role: string }, team: { createdById: string | null; openToJoin: boolean; isMember: boolean }): TeamRights {
  const runsCompany = me.role === "ADMIN" || me.role === "MANAGER";
  const manage = runsCompany || team.createdById === me.id;
  return { manage, edit: manage || team.isMember, join: !team.isMember && (team.openToJoin || manage) };
}

const COLORS = ["#5B5FEF", "#EC6A52", "#1EAE7C", "#D1495B", "#C79A3D", "#D9713C", "#7C3AED", "#059669"];
/** A team keeps its colour when it is renamed. */
export const teamColor = (id: string) => COLORS[[...id].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) % 9973, 7) % COLORS.length]!;
