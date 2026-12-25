Bring your work over from Jira or Trello and keep going where you were. Your file is read in your browser, and nothing is saved until you press **Import**.

## 1. Get the file

- **Jira:** open the list of issues and export it as CSV with all fields.
- **Trello:** open the board’s menu, choose “Print, export, and share”, then “Export as JSON”.

## 2. Import it

1. Open **Import from Jira or Trello** in **Admin**, or **Import issues from Jira or Trello** in a board’s settings.
2. Choose the board and the file. You see what is in it before anything happens.
3. Match each status or list to a column, and each name to a person in IFlow. IFlow fills in what it recognises.
4. Press **Import**, and keep the page open until it says it is finished.

![Import: matching statuses to columns](import)

You can import up to 5,000 issues at a time.

## What comes along

| | Jira | Trello |
| --- | --- | --- |
| Title, description, labels, due date | Yes | Yes |
| Type, epics and sub-tasks | Yes | Not in Trello |
| Priority and story points | Yes | Not in Trello |
| Assignee | Yes | The first member |
| Comments, with their author and date | Yes | Yes |
| Checklists | Not in Jira | Added to the description |

Archived Trello cards stay behind. Attached files don’t come along.

## Good to know

- Importing the same file twice is safe. Issues that are already there are skipped.
- Nobody gets a notification about imported issues.
- On a [Scrum board](/help/sprints), imported issues go to the backlog.
