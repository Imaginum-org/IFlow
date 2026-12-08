# Accounts, sign-in and sessions

## How people get an account

1. **Sign up** at `/signup`, when `SIGNUP_MODE=open`. This creates a new company workspace on a 14-day Team trial,
   with the person as its Admin. It also creates:
   - a starter project and board (Backlog, To Do, In Progress, In Review, Done);
   - three labels and three getting-started tickets.

   A confirmation email is sent. Limit: 5 sign-ups per hour per network.
2. **Invitation** at `/invite/<token>`. An Admin invites people by email from **People**.
   - The link is valid for 7 days, works once, and is tied to the invited address.
   - Joining confirms the email (the person proved they receive mail there) and gives access to all of the company's
     boards.
   - Seats are checked when inviting and again when joining.
3. **Workspace created by IFlow staff** in `/platform`, with an invitation for its first Admin (valid 14 days). Use
   this when sign-ups are closed and you onboard customers yourself.
4. **Created by an Admin with a username and temporary password.** The person must choose a new password at first
   sign-in. Useful for people without a work email.

## Signing in

- Sign in with your email or username, plus your password. Both are matched in lowercase.
- Limits: 10 attempts per account and 50 per network address every 15 minutes.
- An unknown account, a deactivated account and a wrong password all get the same answer, so sign-in can't be used
  to discover accounts.
- People in a suspended or closed workspace can't sign in. IFlow staff still can.
- After sign-in, the person returns only to a page on this site (`src/lib/safe-redirect.ts`).

**Sessions** are signed cookies (JWT), valid for 7 days. Each server re-checks a session against the database at
most every 30 seconds, so these changes take effect within about 30 seconds:

- deactivating an account;
- suspending a workspace;
- changing a role;
- any password change or reset.

A session can't be moved to another company.

## Passwords

- At least 8 characters, stored with bcrypt.
- Changing your password, resetting it by email, or an Admin resetting it signs out every other session. Each user
  has a `sessionVersion`, and a session is accepted only while its version matches.
- **Forgot password.** The reset link is sent only to a *confirmed* email, is valid for 1 hour, and works once.
  - The form always gives the same answer, so it can't be used to find accounts.
  - Limits: 3 requests per email and 10 per network every hour.
- People without a confirmed email ask their Admin, who can reset a password from **People**.

## Email confirmation

- The app shows a banner until the email is confirmed, with a **Resend** button (3 per hour).
- The link (valid 24 hours) opens a page with a **Confirm** button. Opening the link alone does nothing, so mail
  scanners that open links can't confirm for you.
- Confirming works only while signed in as the same person, and only if the account's email hasn't changed since the
  link was sent.
- **Changing your email** (My Profile, *Email*) needs your current password, cancels earlier links, and the new
  address must be confirmed again.

## Roles

| | Admin | Manager | Member |
| --- | --- | --- | --- |
| Use boards, tickets, wiki, meetings, Page Tracker | yes | yes | yes |
| Change what a board column counts as | yes | yes | no |
| Invite, add, deactivate people; change roles and board access; reset passwords | yes | no | no |
| Connect the company's Google account | yes | no | no |

Admins can't change their company's plan, status, seat limit or trial. IFlow staff manage those.

## IFlow staff (platform admins)

- Staff are users with `isPlatformAdmin`. The flag is set only by script, never from the app:
  `pnpm tsx scripts/make-platform-admin.ts <username|email>`. Add `--revoke` to remove it. Either way, the person is
  signed out everywhere and signs in again.
- Only staff can open `/platform`. For everyone else the page doesn't exist (404). Every staff action is checked
  again against the database.
- In the product itself, a staff account still belongs to one company.

## Email delivery

- Emails are sent with [Resend](https://resend.com). Without `RESEND_API_KEY`, each email is printed to the server
  log instead, which is useful in development.
- Emails are sent after the response, so pages don't wait for the email provider.
- Invitation emails go out only if the inviting Admin has confirmed their own email. Otherwise the Admin gets
  copyable links. This stops an unconfirmed account from using IFlow to send mail.

## Other protections

- Security headers on every response: HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy` and
  `Permissions-Policy`. Pages that carry a token in their URL send no referrer.
- Rate limits are shared through Upstash Redis when it is configured. Otherwise each server instance keeps its own.
- The audit log records workspace creation, invitations, joins, role changes, deactivations, admin password resets
  and every change made by IFlow staff.
