IFlow works with GitHub in two ways. The connection puts pull requests on your issues. GitHub Tracker shows how a repository is doing.

## Connect GitHub

1. In **Admin**, press **Connect GitHub**.
2. On GitHub, choose the account and the repositories IFlow may read.

IFlow reads pull requests, branches and commit messages. It never reads your code and changes nothing on GitHub.

## Link work to issues

Put the issue’s key in a branch name, a pull request’s title or a commit message, and it shows in the issue under **Development**.

- **Create branch** in an issue copies a ready-made name, such as `dev-42-fix-login`.
- Cards show how many pull requests they have.
- When a pull request is merged, its issues move to Done. You can turn that off in each board’s settings.

## Do more from a commit

| Write in the commit message | What happens |
| --- | --- |
| `DEV-42 #comment Fixed on Safari` | Adds a comment |
| `DEV-42 #done` | Moves the issue to Done |

It works for people whose confirmed IFlow email is the one they commit with.

## GitHub Tracker

**GitHub Tracker** in the sidebar shows the stars, commits, languages and contributors of one public repository per project. An Admin sets which one.
