/**
 * Sign-in attempt limits (used by the credentials provider in ./auth.ts).
 *
 * Only FAILED sign-ins count against an account, so nobody can lock a person out
 * just by knowing their email: one network gets 10 failures per account per 15
 * minutes, and an account takes at most 100 failures from everywhere together.
 * Every attempt from one network counts towards that network's 50.
 *
 * The failure slot is taken BEFORE the password is checked (increment, then
 * check), so parallel wrong guesses can't all reach bcrypt; a correct password
 * gives the slot back (`release`). Unit tested in ./login-limit.test.ts.
 */
import { rateLimit, undoRateLimit } from "./rate-limit";

export const LOGIN_WINDOW_MS = 15 * 60_000;
export const LOGIN_PER_NETWORK = 50;
export const LOGIN_FAILS_PER_ACCOUNT_AND_NETWORK = 10;
export const LOGIN_FAILS_PER_ACCOUNT = 100;

export type LoginAttempt = { ok: true; release: () => Promise<void> } | { ok: false };

export async function reserveLoginAttempt(identifier: string, ip: string): Promise<LoginAttempt> {
  const perIp = await rateLimit(`login:ip:${ip}`, LOGIN_PER_NETWORK, LOGIN_WINDOW_MS);
  if (!perIp.ok) return { ok: false };

  const keys = [`login:fail:idip:${identifier}:${ip}`, `login:fail:id:${identifier}`];
  const [here, all] = await Promise.all([
    rateLimit(keys[0], LOGIN_FAILS_PER_ACCOUNT_AND_NETWORK, LOGIN_WINDOW_MS),
    rateLimit(keys[1], LOGIN_FAILS_PER_ACCOUNT, LOGIN_WINDOW_MS),
  ]);
  const release = async () => {
    await Promise.all(keys.map((k) => undoRateLimit(k)));
  };
  if (!here.ok || !all.ok) {
    // A refused attempt is not a failed password: give the slots back, so one
    // network that is already blocked can't push the account-wide count up.
    await release();
    return { ok: false };
  }
  return { ok: true, release };
}
