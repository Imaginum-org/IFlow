-- W5, imports, default board access, workspace deletion, audit page and GitHub (Dec 2026).
-- Additive only: new columns have defaults or are nullable; ActivityLog.userId becomes nullable
-- (GitHub moves an issue when a pull request merges, and is not a person).

-- CreateEnum
CREATE TYPE "BoardAccessDefault" AS ENUM ('ALL', 'DEPARTMENT', 'NONE');

-- CreateEnum
CREATE TYPE "GithubItemKind" AS ENUM ('PULL_REQUEST', 'BRANCH', 'COMMIT');

-- CreateEnum
CREATE TYPE "GithubPrState" AS ENUM ('OPEN', 'DRAFT', 'MERGED', 'CLOSED');

-- AlterTable
ALTER TABLE "ActivityLog" ADD COLUMN     "via" TEXT,
ALTER COLUMN "userId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Board" ADD COLUMN     "githubMoveOnMerge" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "deletionScheduledAt" TIMESTAMP(3),
ADD COLUMN     "managerBoardAccess" "BoardAccessDefault" NOT NULL DEFAULT 'ALL',
ADD COLUMN     "memberBoardAccess" "BoardAccessDefault" NOT NULL DEFAULT 'ALL',
ADD COLUMN     "statusBeforeDeletion" "OrgStatus";

-- AlterTable
ALTER TABLE "Ticket" ADD COLUMN     "importedFrom" TEXT;

-- CreateTable
CREATE TABLE "DeletedWorkspace" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "scheduledById" TEXT,
    "deletedById" TEXT,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "counts" JSONB,

    CONSTRAINT "DeletedWorkspace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TicketKeyAlias" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT current_setting('app.org_id'::text),
    "boardId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "ticketId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TicketKeyAlias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GithubInstallation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT current_setting('app.org_id'::text),
    "installationId" TEXT NOT NULL,
    "accountLogin" TEXT NOT NULL,
    "accountType" TEXT NOT NULL,
    "connectedById" TEXT,
    "suspendedAt" TIMESTAMP(3),
    "lastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GithubInstallation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GithubItem" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT current_setting('app.org_id'::text),
    "installationId" TEXT NOT NULL,
    "kind" "GithubItemKind" NOT NULL,
    "repo" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "state" "GithubPrState",
    "author" TEXT,
    "branch" TEXT,
    "happenedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GithubItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GithubItemIssue" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT current_setting('app.org_id'::text),
    "itemId" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GithubItemIssue_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DeletedWorkspace_deletedAt_idx" ON "DeletedWorkspace"("deletedAt");

-- CreateIndex
CREATE INDEX "TicketKeyAlias_ticketId_idx" ON "TicketKeyAlias"("ticketId");

-- CreateIndex
CREATE UNIQUE INDEX "TicketKeyAlias_boardId_number_key" ON "TicketKeyAlias"("boardId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "GithubInstallation_installationId_key" ON "GithubInstallation"("installationId");

-- CreateIndex
CREATE INDEX "GithubInstallation_organizationId_idx" ON "GithubInstallation"("organizationId");

-- CreateIndex
CREATE INDEX "GithubItem_installationId_idx" ON "GithubItem"("installationId");

-- CreateIndex
CREATE UNIQUE INDEX "GithubItem_organizationId_kind_repo_ref_key" ON "GithubItem"("organizationId", "kind", "repo", "ref");

-- CreateIndex
CREATE INDEX "GithubItemIssue_ticketId_idx" ON "GithubItemIssue"("ticketId");

-- CreateIndex
CREATE UNIQUE INDEX "GithubItemIssue_itemId_ticketId_key" ON "GithubItemIssue"("itemId", "ticketId");

-- CreateIndex
CREATE UNIQUE INDEX "Ticket_organizationId_importedFrom_key" ON "Ticket"("organizationId", "importedFrom");

-- AddForeignKey
ALTER TABLE "TicketKeyAlias" ADD CONSTRAINT "TicketKeyAlias_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketKeyAlias" ADD CONSTRAINT "TicketKeyAlias_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketKeyAlias" ADD CONSTRAINT "TicketKeyAlias_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GithubInstallation" ADD CONSTRAINT "GithubInstallation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GithubInstallation" ADD CONSTRAINT "GithubInstallation_connectedById_fkey" FOREIGN KEY ("connectedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GithubItem" ADD CONSTRAINT "GithubItem_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GithubItem" ADD CONSTRAINT "GithubItem_installationId_fkey" FOREIGN KEY ("installationId") REFERENCES "GithubInstallation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GithubItemIssue" ADD CONSTRAINT "GithubItemIssue_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GithubItemIssue" ADD CONSTRAINT "GithubItemIssue_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "GithubItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GithubItemIssue" ADD CONSTRAINT "GithubItemIssue_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- W5: moving an issue to another board. The database gives it the new board's next number and the
-- bottom of that board's backlog, and keeps its old key, so DEV-12 still opens it as WEB-57.
-- Fires before ticket_sprint_board (alphabetical order), so the app must clear sprintId in the same
-- UPDATE: sprints belong to one board.
CREATE OR REPLACE FUNCTION iflow_ticket_board_move() RETURNS trigger
LANGUAGE plpgsql AS $fn$
BEGIN
  IF NEW."boardId" IS DISTINCT FROM OLD."boardId" THEN
    INSERT INTO "TicketKeyAlias" ("id", "organizationId", "boardId", "number", "ticketId")
      VALUES (gen_random_uuid()::text, OLD."organizationId", OLD."boardId", OLD."number", OLD."id")
      ON CONFLICT ("boardId", "number") DO NOTHING;
    UPDATE "Board" SET "ticketCounter" = "ticketCounter" + 1
      WHERE "id" = NEW."boardId"
      RETURNING "ticketCounter" INTO NEW."number";
    IF NEW."number" IS NULL THEN
      RAISE EXCEPTION 'Board not found' USING ERRCODE = '23503';
    END IF;
    SELECT COALESCE(MAX("rank"), 0) + 1 INTO NEW."rank" FROM "Ticket" WHERE "boardId" = NEW."boardId";
  END IF;
  RETURN NEW;
END
$fn$;
DROP TRIGGER IF EXISTS ticket_board_move ON "Ticket";
CREATE TRIGGER ticket_board_move BEFORE UPDATE OF "boardId" ON "Ticket"
  FOR EACH ROW EXECUTE FUNCTION iflow_ticket_board_move();

-- Cross-organization guards for the new tables (generated by scripts/db/tenant-guards.ts).
DROP TRIGGER IF EXISTS tenant_guard ON "TicketKeyAlias";
CREATE TRIGGER tenant_guard AFTER INSERT OR UPDATE OF "boardId", "ticketId", "organizationId" ON "TicketKeyAlias"
  FOR EACH ROW EXECUTE FUNCTION iflow_tenant_fk_guard('boardId', 'Board', 'ticketId', 'Ticket');

DROP TRIGGER IF EXISTS tenant_guard ON "GithubInstallation";
CREATE TRIGGER tenant_guard AFTER INSERT OR UPDATE OF "connectedById", "organizationId" ON "GithubInstallation"
  FOR EACH ROW EXECUTE FUNCTION iflow_tenant_fk_guard('connectedById', 'User');

DROP TRIGGER IF EXISTS tenant_guard ON "GithubItem";
CREATE TRIGGER tenant_guard AFTER INSERT OR UPDATE OF "installationId", "organizationId" ON "GithubItem"
  FOR EACH ROW EXECUTE FUNCTION iflow_tenant_fk_guard('installationId', 'GithubInstallation');

DROP TRIGGER IF EXISTS tenant_guard ON "GithubItemIssue";
CREATE TRIGGER tenant_guard AFTER INSERT OR UPDATE OF "itemId", "ticketId", "organizationId" ON "GithubItemIssue"
  FOR EACH ROW EXECUTE FUNCTION iflow_tenant_fk_guard('itemId', 'GithubItem', 'ticketId', 'Ticket');
