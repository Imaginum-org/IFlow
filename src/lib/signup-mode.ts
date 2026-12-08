/**
 * SIGNUP_MODE=open    anyone can create a workspace from /signup (default)
 * SIGNUP_MODE=closed  /signup shows "talk to us"; IFlow staff create workspaces
 *                     from the platform console instead
 */
export function signupsOpen(): boolean {
  return (process.env.SIGNUP_MODE ?? "open").toLowerCase() !== "closed";
}

export const TRIAL_DAYS = 14;
