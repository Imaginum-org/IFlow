-- Jira basics (Dec 2026): comment edits, flags, start dates, time tracking (estimates and work
-- logs), starred boards, attachments and releases (versions).
-- Additive only: every new column is nullable or has a default; nothing is dropped or rewritten.
-- Adding enum values inside the migration's transaction is fine on Postgres 12+ (Neon runs 16/17)
-- because nothing here uses the new values.

-- CreateEnum
CREATE TYPE "VersionStatus" AS ENUM ('UNRELEASED', 'RELEASED', 'ARCHIVED');

-- AlterEnum


ALTER TYPE "ActivityAction" ADD VALUE 'START_DATE_CHANGED';
ALTER TYPE "ActivityAction" ADD VALUE 'FLAGGED';
ALTER TYPE "ActivityAction" ADD VALUE 'UNFLAGGED';
ALTER TYPE "ActivityAction" ADD VALUE 'TIME_ESTIMATE_CHANGED';
ALTER TYPE "ActivityAction" ADD VALUE 'WORK_LOGGED';
ALTER TYPE "ActivityAction" ADD VALUE 'ATTACHMENT_ADDED';
ALTER TYPE "ActivityAction" ADD VALUE 'ATTACHMENT_REMOVED';
ALTER TYPE "ActivityAction" ADD VALUE 'VERSION_CHANGED';

-- AlterTable
ALTER TABLE "Comment" ADD COLUMN     "editedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Ticket" ADD COLUMN     "estimateMinutes" INTEGER,
ADD COLUMN     "fixVersionId" TEXT,
ADD COLUMN     "flagged" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "remainingMinutes" INTEGER,
ADD COLUMN     "startDate" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "WorkLog" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT current_setting('app.org_id'::text),
    "ticketId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "minutes" INTEGER NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BoardStar" (
    "organizationId" TEXT NOT NULL DEFAULT current_setting('app.org_id'::text),
    "userId" TEXT NOT NULL,
    "boardId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BoardStar_pkey" PRIMARY KEY ("userId","boardId")
);

-- CreateTable
CREATE TABLE "Attachment" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT current_setting('app.org_id'::text),
    "ticketId" TEXT NOT NULL,
    "uploaderId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "publicId" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "contentType" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Attachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Version" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT current_setting('app.org_id'::text),
    "boardId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "startDate" TIMESTAMP(3),
    "releaseDate" TIMESTAMP(3),
    "status" "VersionStatus" NOT NULL DEFAULT 'UNRELEASED',
    "releasedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Version_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WorkLog_ticketId_idx" ON "WorkLog"("ticketId");

-- CreateIndex
CREATE INDEX "WorkLog_userId_startedAt_idx" ON "WorkLog"("userId", "startedAt");

-- CreateIndex
CREATE INDEX "WorkLog_organizationId_idx" ON "WorkLog"("organizationId");

-- CreateIndex
CREATE INDEX "BoardStar_boardId_idx" ON "BoardStar"("boardId");

-- CreateIndex
CREATE INDEX "BoardStar_organizationId_idx" ON "BoardStar"("organizationId");

-- CreateIndex
CREATE INDEX "Attachment_ticketId_idx" ON "Attachment"("ticketId");

-- CreateIndex
CREATE INDEX "Attachment_organizationId_idx" ON "Attachment"("organizationId");

-- CreateIndex
CREATE INDEX "Version_organizationId_idx" ON "Version"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "Version_boardId_name_key" ON "Version"("boardId", "name");

-- CreateIndex
CREATE INDEX "Ticket_fixVersionId_idx" ON "Ticket"("fixVersionId");

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_fixVersionId_fkey" FOREIGN KEY ("fixVersionId") REFERENCES "Version"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkLog" ADD CONSTRAINT "WorkLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkLog" ADD CONSTRAINT "WorkLog_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkLog" ADD CONSTRAINT "WorkLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardStar" ADD CONSTRAINT "BoardStar_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardStar" ADD CONSTRAINT "BoardStar_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardStar" ADD CONSTRAINT "BoardStar_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_uploaderId_fkey" FOREIGN KEY ("uploaderId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Version" ADD CONSTRAINT "Version_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Version" ADD CONSTRAINT "Version_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- An issue's release is always one of its own board's versions (as with sprints). Moving an issue
-- to another board must clear fixVersionId in the same UPDATE (moveIssueToBoard does).
CREATE OR REPLACE FUNCTION iflow_ticket_version_board() RETURNS trigger
LANGUAGE plpgsql AS $fn$
BEGIN
  IF NEW."fixVersionId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "Version" WHERE "id" = NEW."fixVersionId" AND "boardId" = NEW."boardId"
  ) THEN
    RAISE EXCEPTION 'An issue can only ship in a release of its own board' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$fn$;
DROP TRIGGER IF EXISTS ticket_version_board ON "Ticket";
CREATE TRIGGER ticket_version_board BEFORE INSERT OR UPDATE OF "fixVersionId", "boardId" ON "Ticket"
  FOR EACH ROW EXECUTE FUNCTION iflow_ticket_version_board();

-- Cross-organization guards for the new relations (generated by scripts/db/tenant-guards.ts).
DROP TRIGGER IF EXISTS tenant_guard ON "Ticket";
CREATE TRIGGER tenant_guard AFTER INSERT OR UPDATE OF "fixVersionId", "sprintId", "parentId", "assigneeId", "boardId", "columnId", "createdById", "organizationId" ON "Ticket"
  FOR EACH ROW EXECUTE FUNCTION iflow_tenant_fk_guard('fixVersionId', 'Version', 'sprintId', 'Sprint', 'parentId', 'Ticket', 'assigneeId', 'User', 'boardId', 'Board', 'columnId', 'Column', 'createdById', 'User');

DROP TRIGGER IF EXISTS tenant_guard ON "WorkLog";
CREATE TRIGGER tenant_guard AFTER INSERT OR UPDATE OF "ticketId", "userId", "organizationId" ON "WorkLog"
  FOR EACH ROW EXECUTE FUNCTION iflow_tenant_fk_guard('ticketId', 'Ticket', 'userId', 'User');

DROP TRIGGER IF EXISTS tenant_guard ON "BoardStar";
CREATE TRIGGER tenant_guard AFTER INSERT OR UPDATE OF "userId", "boardId", "organizationId" ON "BoardStar"
  FOR EACH ROW EXECUTE FUNCTION iflow_tenant_fk_guard('userId', 'User', 'boardId', 'Board');

DROP TRIGGER IF EXISTS tenant_guard ON "Attachment";
CREATE TRIGGER tenant_guard AFTER INSERT OR UPDATE OF "ticketId", "uploaderId", "organizationId" ON "Attachment"
  FOR EACH ROW EXECUTE FUNCTION iflow_tenant_fk_guard('ticketId', 'Ticket', 'uploaderId', 'User');

DROP TRIGGER IF EXISTS tenant_guard ON "Version";
CREATE TRIGGER tenant_guard AFTER INSERT OR UPDATE OF "boardId", "organizationId" ON "Version"
  FOR EACH ROW EXECUTE FUNCTION iflow_tenant_fk_guard('boardId', 'Board');

