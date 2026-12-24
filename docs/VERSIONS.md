# Versions

IFlow has one version number, like `4.1.0`. People see it at the bottom of the sidebar (it opens `/whats-new`), in the
website's footer, and in `/api/health` as `release`.

| Part | Goes up when | Example |
|---|---|---|
| First | IFlow changes so much that people have to find their way again | 4.0.0, the new look |
| Second | Something new was added | 4.1.0, the Windows app |
| Third | Only fixes | 4.1.1 |

## Release a version

1. Set the same number in `package.json` and `src/lib/version.ts`.
2. Add an entry at the top of `src/lib/releases.ts`: what changed, in words a user understands.
3. Run `pnpm test`. It fails when the three don't agree.
4. After it is live, tag the commit: `git tag -a v4.1.0 -m "IFlow 4.1.0"`, then push the tag.

Use tags for these, not GitHub releases: the Download page and installed apps read the repository's *latest release*,
which must be the Windows app.

## IFlow for Windows

The Windows app shows the live website, so it always has the newest IFlow. The small program around it has its own
version, starting at 1.0.0, which only goes up when that program changes. See `desktop/README.md`.

## Older versions

Up to December 2026 the number was only a label in the sidebar (3.0, then 4.0). Versions 3.1.0 to 3.6.0 were numbered
afterwards from the dates the work went live, so they have no labels or tags from that time.
