A board shows the work of one team as cards in columns. Every card is an [issue](/help/issues).

!video(board)

## Work on a board

- **Move a card** by dragging it to another column. With the keyboard: focus a card, press [[Space]], use the arrow keys, and press [[Space]] again.
- **Open a card** by clicking it. Everything about the issue is in the panel that opens.
- **Add a card** with **Add issue** at the bottom of a column, or press [[C]].

## Find cards

Above the columns you can search the board, click a face to see one person’s cards, or use **Only my issues** and **Recently updated**. **Type**, **Priority**, **Label** and **Epic** each take several choices. These only hide cards on your screen; nobody else notices.

**Group by** shows a row for each person or each epic. Drag a card to another row to give it to that person, or to put it in that epic.

![A board grouped by person](board)

## Create a board

Admins and Managers press the + next to **Boards** in the sidebar.

- **Name** and **Key.** The key numbers the issues: with the key DEV they are DEV-1, DEV-2 and so on.
- **Who can see it.** Choose people, or leave it empty to follow the workspace’s [default board access](/help/people-and-roles). Admins always see every board.

## Set up the columns

Open **Board settings** on the board. Admins can, and so can Managers on boards they can open.

- Add, rename, reorder and delete columns. When you delete one, you choose where its issues go.
- **Counts as** tells IFlow what a column means: backlog, to do, in progress, in review or done. Reports and My Tasks use that, so you can call a column “Shipped” and it still counts as done.
- **WIP limit** is the most cards a column should hold. Over it, the number turns amber. It never blocks anyone.
- **Way of working** switches between Kanban and [Scrum with sprints](/help/sprints).

You can rename a board or change its key at any time. Old keys keep working in links and in search.

> A card that is still in To Do after its due date goes back to Backlog, on boards that have both columns.

## Who can do what

| | Member | Manager | Admin |
| --- | --- | --- | --- |
| Create and move issues on their boards | Yes | Yes | Yes |
| Create boards, change columns | No | Yes | Yes |
| Delete a board | No | No | Yes |
