-- Work flow W3 + W4: list and backlog views, saved filters, Scrum boards and sprints.
--
--   * Board.type (KANBAN / SCRUM) and sprintLengthDays.
--   * Ticket.sprintId (always a sprint of the same board), storyPoints, and rank (backlog order).
--     Existing issues are ranked oldest first per board; new ones go last (trigger ticket_rank,
--     which runs after ticket_number and so under the same board row lock).
--   * Sprint (FUTURE / ACTIVE / CLOSED with start and end snapshots), at most one ACTIVE per
--     board (trigger sprint_one_active; startSprint also locks the board row).
--   * SprintEvent: append-only changes in an active sprint's remaining work, for the burndown.
--   * SavedFilter: a named list-view query, private or shared.
--   * Index Ticket(columnId, order, id) for deep Done-column pages (waiting since BE-13).
-- Tenant guards are regenerated for Ticket (new sprintId) and added for the three new tables.

-- CreateEnum
CREATE TYPE "BoardType" AS ENUM ('KANBAN', 'SCRUM');

-- CreateEnum
CREATE TYPE "SprintState" AS ENUM ('FUTURE', 'ACTIVE', 'CLOSED');

-- CreateEnum
CREATE TYPE "SprintEventKind" AS ENUM ('STARTED', 'ADDED', 'REMOVED', 'ESTIMATED', 'DONE', 'REOPENED', 'COMPLETED');

-- AlterTable
ALTER TABLE "Board" ADD COLUMN     "sprintLengthDays" INTEGER NOT NULL DEFAULT 14,
ADD COLUMN     "type" "BoardType" NOT NULL DEFAULT 'KANBAN';

-- AlterTable
ALTER TABLE "Ticket" ADD COLUMN     "rank" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "sprintId" TEXT,
ADD COLUMN     "storyPoints" INTEGER;

-- CreateTable
CREATE TABLE "Sprint" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT current_setting('app.org_id'::text),
    "boardId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "goal" TEXT,
    "state" "SprintState" NOT NULL DEFAULT 'FUTURE',
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "committedIssues" INTEGER,
    "committedPoints" INTEGER,
    "completedIssues" INTEGER,
    "completedPoints" INTEGER,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Sprint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SprintEvent" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT current_setting('app.org_id'::text),
    "sprintId" TEXT NOT NULL,
    "ticketId" TEXT,
    "actorId" TEXT,
    "kind" "SprintEventKind" NOT NULL,
    "points" INTEGER NOT NULL DEFAULT 0,
    "issues" INTEGER NOT NULL DEFAULT 0,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SprintEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedFilter" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT current_setting('app.org_id'::text),
    "ownerId" TEXT NOT NULL,
    "boardId" TEXT,
    "name" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "shared" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedFilter_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Sprint_boardId_state_idx" ON "Sprint"("boardId", "state");

-- CreateIndex
CREATE INDEX "SprintEvent_sprintId_at_idx" ON "SprintEvent"("sprintId", "at");

-- CreateIndex
CREATE INDEX "SprintEvent_ticketId_idx" ON "SprintEvent"("ticketId");

-- CreateIndex
CREATE INDEX "SavedFilter_ownerId_idx" ON "SavedFilter"("ownerId");

-- CreateIndex
CREATE INDEX "SavedFilter_boardId_idx" ON "SavedFilter"("boardId");

-- CreateIndex
CREATE INDEX "Ticket_sprintId_idx" ON "Ticket"("sprintId");

-- CreateIndex
CREATE INDEX "Ticket_boardId_rank_idx" ON "Ticket"("boardId", "rank");

-- CreateIndex
CREATE INDEX "Ticket_columnId_order_id_idx" ON "Ticket"("columnId", "order", "id");

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_sprintId_fkey" FOREIGN KEY ("sprintId") REFERENCES "Sprint"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sprint" ADD CONSTRAINT "Sprint_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sprint" ADD CONSTRAINT "Sprint_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sprint" ADD CONSTRAINT "Sprint_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SprintEvent" ADD CONSTRAINT "SprintEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SprintEvent" ADD CONSTRAINT "SprintEvent_sprintId_fkey" FOREIGN KEY ("sprintId") REFERENCES "Sprint"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SprintEvent" ADD CONSTRAINT "SprintEvent_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SprintEvent" ADD CONSTRAINT "SprintEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedFilter" ADD CONSTRAINT "SavedFilter_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedFilter" ADD CONSTRAINT "SavedFilter_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedFilter" ADD CONSTRAINT "SavedFilter_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Rules the database keeps, whatever the client sends.
ALTER TABLE "Board" ADD CONSTRAINT "Board_sprintLengthDays_range" CHECK ("sprintLengthDays" BETWEEN 1 AND 60);
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_storyPoints_range" CHECK ("storyPoints" IS NULL OR "storyPoints" BETWEEN 0 AND 1000);
ALTER TABLE "Sprint" ADD CONSTRAINT "Sprint_name_length" CHECK (char_length("name") BETWEEN 1 AND 80);
ALTER TABLE "Sprint" ADD CONSTRAINT "Sprint_goal_length" CHECK ("goal" IS NULL OR char_length("goal") <= 500);
ALTER TABLE "Sprint" ADD CONSTRAINT "Sprint_dates_order" CHECK ("startDate" IS NULL OR "endDate" IS NULL OR "endDate" > "startDate");
ALTER TABLE "Sprint" ADD CONSTRAINT "Sprint_active_has_dates" CHECK ("state" <> 'ACTIVE' OR ("startDate" IS NOT NULL AND "endDate" IS NOT NULL));
ALTER TABLE "SavedFilter" ADD CONSTRAINT "SavedFilter_name_length" CHECK (char_length("name") BETWEEN 1 AND 60);
ALTER TABLE "SavedFilter" ADD CONSTRAINT "SavedFilter_query_length" CHECK (char_length("query") <= 2000);

-- Backlog order for existing issues: oldest first on each board.
UPDATE "Ticket" t SET "rank" = r.rn
FROM (SELECT "id", ROW_NUMBER() OVER (PARTITION BY "boardId" ORDER BY "createdAt", "id") AS rn FROM "Ticket") r
WHERE t."id" = r."id";

-- A new issue goes to the bottom of its board's backlog. Fires after ticket_number (names run in
-- alphabetical order), whose UPDATE has already locked the board row, so two inserts can't collide.
CREATE OR REPLACE FUNCTION iflow_ticket_rank() RETURNS trigger
LANGUAGE plpgsql AS $fn$
BEGIN
  IF NEW."rank" = 0 THEN
    SELECT COALESCE(MAX("rank"), 0) + 1 INTO NEW."rank" FROM "Ticket" WHERE "boardId" = NEW."boardId";
  END IF;
  RETURN NEW;
END
$fn$;
CREATE TRIGGER ticket_rank BEFORE INSERT ON "Ticket"
  FOR EACH ROW EXECUTE FUNCTION iflow_ticket_rank();

-- An issue's sprint is always one of its own board's sprints.
CREATE OR REPLACE FUNCTION iflow_ticket_sprint_board() RETURNS trigger
LANGUAGE plpgsql AS $fn$
BEGIN
  IF NEW."sprintId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "Sprint" WHERE "id" = NEW."sprintId" AND "boardId" = NEW."boardId"
  ) THEN
    RAISE EXCEPTION 'An issue can only be in a sprint of its own board' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$fn$;
CREATE TRIGGER ticket_sprint_board BEFORE INSERT OR UPDATE OF "sprintId", "boardId" ON "Ticket"
  FOR EACH ROW EXECUTE FUNCTION iflow_ticket_sprint_board();

-- At most one active sprint per board.
CREATE OR REPLACE FUNCTION iflow_sprint_one_active() RETURNS trigger
LANGUAGE plpgsql AS $fn$
BEGIN
  IF NEW."state" = 'ACTIVE' AND EXISTS (
    SELECT 1 FROM "Sprint" WHERE "boardId" = NEW."boardId" AND "state" = 'ACTIVE' AND "id" <> NEW."id"
  ) THEN
    RAISE EXCEPTION 'This board already has an active sprint' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$fn$;
CREATE TRIGGER sprint_one_active BEFORE INSERT OR UPDATE OF "state", "boardId" ON "Sprint"
  FOR EACH ROW EXECUTE FUNCTION iflow_sprint_one_active();

-- Tenant guards (generated by scripts/db/tenant-guards.ts; the functions come from
-- 20261207120100_tenant_guards).
DROP TRIGGER IF EXISTS tenant_guard ON "Ticket";
CREATE TRIGGER tenant_guard AFTER INSERT OR UPDATE OF "sprintId", "parentId", "assigneeId", "boardId", "columnId", "createdById", "organizationId" ON "Ticket"
  FOR EACH ROW EXECUTE FUNCTION iflow_tenant_fk_guard('sprintId', 'Sprint', 'parentId', 'Ticket', 'assigneeId', 'User', 'boardId', 'Board', 'columnId', 'Column', 'createdById', 'User');

DROP TRIGGER IF EXISTS tenant_guard ON "Sprint";
CREATE TRIGGER tenant_guard AFTER INSERT OR UPDATE OF "boardId", "createdById", "organizationId" ON "Sprint"
  FOR EACH ROW EXECUTE FUNCTION iflow_tenant_fk_guard('boardId', 'Board', 'createdById', 'User');

DROP TRIGGER IF EXISTS tenant_guard ON "SprintEvent";
CREATE TRIGGER tenant_guard AFTER INSERT OR UPDATE OF "sprintId", "ticketId", "actorId", "organizationId" ON "SprintEvent"
  FOR EACH ROW EXECUTE FUNCTION iflow_tenant_fk_guard('sprintId', 'Sprint', 'ticketId', 'Ticket', 'actorId', 'User');

DROP TRIGGER IF EXISTS tenant_guard ON "SavedFilter";
CREATE TRIGGER tenant_guard AFTER INSERT OR UPDATE OF "ownerId", "boardId", "organizationId" ON "SavedFilter"
  FOR EACH ROW EXECUTE FUNCTION iflow_tenant_fk_guard('ownerId', 'User', 'boardId', 'Board');
