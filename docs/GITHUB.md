# GitHub App: pull requests, branches and commits on issues

Like Jira's and Slack's GitHub apps: a company's Admin installs the IFlow GitHub App on their GitHub account or
organization and picks repositories. Work that mentions an issue key then shows on that issue.

| On GitHub | In IFlow |
| --- | --- |
| A pull request whose title or branch mentions `DEV-42` | Listed in DEV-42's **Development** section with its state (open, draft, merged, closed); a pull-request count on its card and list row; "opened" posted in the project's chat channels |
| That pull request is merged | DEV-42 moves to its board's first Done column (an epic stays where it is), shown in its history as "GitHub" (each board can turn this off: Board settings → Way of working); "merged" posted in chat |
| A branch named `dev-42-…` (any case) | Listed under Development; removed when the branch is deleted |
| A commit message mentioning `DEV-42` | Listed under Development (first line, short id, author) |
| `DEV-42 #comment Fixed the timeout` in a commit | A comment on DEV-42 by the IFlow member whose **confirmed** email made the commit |
| `DEV-42 #done`, `#in-progress`, `#review`… | Moves DEV-42 to the column with that name (or of that kind), as that member, if they can open the board |
| **Create branch** in the issue panel | Copies `dev-42-short-title` or `git checkout -b dev-42-short-title` |

Smart Commit commands run once per commit (pushing it to another branch, or a redelivered webhook, does nothing
again) and only for people who could do the same in IFlow. An email no IFlow member has confirmed does nothing.
Issue keys are capital letters in titles and commit messages (`DEV-42`); branch names may be lower case.

The app is read-only on GitHub and never reads code. What IFlow stores is in the privacy policy ("GitHub data").

## Register the app (once, by IFlow staff)

1. On GitHub, open the Imaginum organization → **Settings → Developer settings → GitHub Apps → New GitHub App**.
2. **Name**: `IFlow` (or `IFlow by Imaginum` if taken). The URL name GitHub shows (for example `iflow-by-imaginum`)
   is `GITHUB_APP_SLUG`. **Homepage URL**: the app's address, e.g. `https://iflow.unideals.in`.
3. **Callback URL**: `<APP_URL>/api/github/setup`. Tick **Request user authorization (OAuth) during installation**
   (IFlow uses that sign-in to check that the person connecting really manages the installation) and
   **Redirect on update**. Leave *Expire user authorization tokens* on.
4. **Webhook**: active. **Webhook URL**: `<APP_URL>/api/github/webhook`. **Webhook secret**: a random string
   (`openssl rand -hex 32`); this is `GITHUB_APP_WEBHOOK_SECRET`.
5. **Repository permissions** (everything else: *No access*):
   - **Contents**: Read-only (branches and commits; needed for push events);
   - **Pull requests**: Read-only;
   - **Metadata**: Read-only (required by GitHub).
6. **Subscribe to events**: *Create*, *Delete*, *Pull request*, *Pull request review*, *Push*. (*Installation*
   events are always sent.)
7. **Where can this GitHub App be installed?** *Any account*, so customers can install it.
8. Create the app. On its page:
   - **App ID** → `GITHUB_APP_ID`; **Client ID** → `GITHUB_APP_CLIENT_ID`;
   - **Generate a new client secret** → `GITHUB_APP_CLIENT_SECRET`;
   - **Generate a private key** downloads a `.pem` file → `GITHUB_APP_PRIVATE_KEY` (paste it with its line breaks,
     or as one line with `\n` between lines).
9. Set the six variables in Vercel (Production, and Preview if you test there) and redeploy. Admin → GitHub then
   shows **Connect GitHub**.

All six or none: with any missing, Admin → GitHub says GitHub isn't set up, and the webhook answers 404.

## Connecting (each company's Admin)

Admin → GitHub → **Connect GitHub** → GitHub asks which account and repositories, then asks the Admin to authorize
IFlow → back in Admin, "GitHub is connected". IFlow then loads the 50 most recent pull requests and the branches of
up to 30 repositories (older commits aren't loaded; new ones arrive as they're pushed). **Sync now** loads them again;
**Repositories** opens the installation on GitHub to add or remove repositories; **Disconnect** removes the app from
that GitHub account and forgets what it showed in IFlow.

One GitHub account or organization can be connected to one IFlow workspace. A company can connect several.

## How it is secured

- Every webhook delivery is checked against `GITHUB_APP_WEBHOOK_SECRET` (HMAC SHA-256) before anything is read.
- A delivery is handled only for an installation a company connected, inside that company's scope (`withOrg`), and
  is ignored while the installation or the workspace is suspended or closed.
- Connecting needs an IFlow Admin session, a signed `state` (the company and the Admin, 30 minutes) and GitHub's
  confirmation, with the Admin's own GitHub sign-in, that they can manage the installation. An installation id typed
  into a URL proves nothing; an installation another company already connected is refused.
- IFlow only calls `api.github.com` and `github.com`, with a timeout and a size cap. Installation tokens are kept
  in memory for under an hour and never stored.

## Testing without GitHub

`scripts/qa/github-webhook.mjs` sends signed deliveries to a local app started with a test app config (any values
for the six variables, plus `CRON_SECRET`) and checks linking, move on merge, Smart Commits, branches, suspension,
uninstall, the install and setup redirects, and the daily clean-up's secret. It needs no GitHub account.

## Code

`src/lib/github-app/` (client, keys, sync, webhook, backfill, development), `src/app/api/github/` (install,
setup, webhook), `src/server/actions/github-app.actions.ts`, `src/app/(app)/admin/GithubCard.tsx`,
`src/components/board/DevelopmentPanel.tsx`. Tables: `GithubInstallation`, `GithubItem`, `GithubItemIssue`.
