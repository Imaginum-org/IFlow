-- ════════════════════════════════════════════════════════════════════════════
-- IFlow v1: multi-tenancy
--
-- Every existing row is moved into one organization ("Imaginum", id
-- 'org_imaginum') so the current team keeps all its data. Rename it from the
-- platform console or with SQL after the migration.
--
-- Safe to run on a database that already has data: columns are added with a
-- temporary default that backfills existing rows, then the default is switched
-- to the fail-closed setting `current_setting('app.org_id')` (see
-- docs/MULTI_TENANCY.md).
-- ════════════════════════════════════════════════════════════════════════════

-- CreateEnum
CREATE TYPE "OrgPlan" AS ENUM ('FREE', 'TEAM', 'BUSINESS', 'ENTERPRISE');

-- CreateEnum
CREATE TYPE "OrgStatus" AS ENUM ('TRIAL', 'ACTIVE', 'SUSPENDED', 'CLOSED');

-- CreateEnum
CREATE TYPE "TokenPurpose" AS ENUM ('VERIFY_EMAIL', 'RESET_PASSWORD');

-- CreateEnum
CREATE TYPE "ColumnCategory" AS ENUM ('BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE');

-- CreateTable
CREATE TABLE "Organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "plan" "OrgPlan" NOT NULL DEFAULT 'TEAM',
    "status" "OrgStatus" NOT NULL DEFAULT 'ACTIVE',
    "seatLimit" INTEGER,
    "trialEndsAt" TIMESTAMP(3),
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Organization_slug_key" ON "Organization"("slug");

-- The organization that owns every row that exists today.
INSERT INTO "Organization" ("id", "name", "slug", "plan", "status", "updatedAt")
VALUES ('org_imaginum', 'Imaginum', 'imaginum', 'BUSINESS', 'ACTIVE', CURRENT_TIMESTAMP);

-- ─── organizationId on every company-owned table ───────────────────────────
-- Added with a literal default (fills existing rows), then switched to the
-- fail-closed default.

ALTER TABLE "User" ADD COLUMN "email" TEXT,
ADD COLUMN "emailVerifiedAt" TIMESTAMP(3),
ADD COLUMN "isPlatformAdmin" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum';
ALTER TABLE "User" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

ALTER TABLE "Project" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum';
ALTER TABLE "Project" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

ALTER TABLE "Board" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum';
ALTER TABLE "Board" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

ALTER TABLE "Column" ADD COLUMN "category" "ColumnCategory" NOT NULL DEFAULT 'TODO',
ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum';
ALTER TABLE "Column" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

ALTER TABLE "Ticket" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum';
ALTER TABLE "Ticket" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

ALTER TABLE "TicketAssignee" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum';
ALTER TABLE "TicketAssignee" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

ALTER TABLE "Notification" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum';
ALTER TABLE "Notification" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

ALTER TABLE "Label" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum';
ALTER TABLE "Label" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

ALTER TABLE "Comment" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum';
ALTER TABLE "Comment" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

ALTER TABLE "ActivityLog" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum';
ALTER TABLE "ActivityLog" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

ALTER TABLE "Environment" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum';
ALTER TABLE "Environment" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

ALTER TABLE "EnvironmentVariable" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum';
ALTER TABLE "EnvironmentVariable" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

ALTER TABLE "Expense" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum';
ALTER TABLE "Expense" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

ALTER TABLE "ExpenseSplit" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum';
ALTER TABLE "ExpenseSplit" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

ALTER TABLE "Notebook" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum',
ADD COLUMN "ydoc" BYTEA;
ALTER TABLE "Notebook" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

ALTER TABLE "TrackerPage" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum';
ALTER TABLE "TrackerPage" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

ALTER TABLE "WorkItem" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum';
ALTER TABLE "WorkItem" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

ALTER TABLE "WorkItemSubmission" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum';
ALTER TABLE "WorkItemSubmission" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

ALTER TABLE "WorkItemReview" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum';
ALTER TABLE "WorkItemReview" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

ALTER TABLE "WorkItemComment" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum';
ALTER TABLE "WorkItemComment" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

ALTER TABLE "TestCase" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum';
ALTER TABLE "TestCase" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

ALTER TABLE "TrackerBug" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum';
ALTER TABLE "TrackerBug" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

ALTER TABLE "TrackerAudit" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum';
ALTER TABLE "TrackerAudit" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

-- The old single row keeps its id ('workspace'); new rows get a cuid from the app.
ALTER TABLE "GoogleConnection" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum',
ALTER COLUMN "id" DROP DEFAULT;
ALTER TABLE "GoogleConnection" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

ALTER TABLE "Meeting" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum';
ALTER TABLE "Meeting" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

ALTER TABLE "MeetingAttendee" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum';
ALTER TABLE "MeetingAttendee" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

ALTER TABLE "MeetingException" ADD COLUMN "organizationId" TEXT NOT NULL DEFAULT 'org_imaginum';
ALTER TABLE "MeetingException" ALTER COLUMN "organizationId" SET DEFAULT current_setting('app.org_id'::text);

-- ─── Emails move from MemberEmail onto User ────────────────────────────────
-- Lowercased and trimmed. If two people share an address, the first user id
-- keeps it and the other is left empty (an admin can fix it on the People page).
UPDATE "User" u
SET "email" = lower(trim(me."email"))
FROM "MemberEmail" me
WHERE me."userId" = u."id"
  AND trim(me."email") <> ''
  AND NOT EXISTS (
    SELECT 1 FROM "MemberEmail" me2
    WHERE lower(trim(me2."email")) = lower(trim(me."email"))
      AND me2."userId" < me."userId"
  );

ALTER TABLE "MemberEmail" DROP CONSTRAINT "MemberEmail_userId_fkey";
DROP TABLE "MemberEmail";

-- ─── Usernames are matched in lowercase from v1 on ─────────────────────────
-- Sign-in lowercases what people type. Lowercase any older username that has
-- capitals, unless another account has the same name in a different case
-- (those are left as they are and listed by the pre-flight check in
-- docs/MIGRATION_FROM_SUPABASE.md).
UPDATE "User" u
SET "username" = lower(u."username")
WHERE u."username" <> lower(u."username")
  AND NOT EXISTS (
    SELECT 1 FROM "User" u2
    WHERE lower(u2."username") = lower(u."username") AND u2."id" <> u."id"
  );

-- ─── Column categories, guessed from today's names ─────────────────────────
UPDATE "Column" SET "category" = 'DONE'
WHERE "name" ILIKE '%done%' OR "name" ILIKE '%complet%' OR "name" ILIKE '%shipped%'
   OR "name" ILIKE '%released%' OR "name" ILIKE '%closed%';
UPDATE "Column" SET "category" = 'IN_REVIEW'
WHERE "category" = 'TODO' AND ("name" ILIKE '%review%' OR "name" ILIKE '%qa%' OR "name" ILIKE '%testing%');
UPDATE "Column" SET "category" = 'IN_PROGRESS'
WHERE "category" = 'TODO' AND ("name" ILIKE '%progress%' OR "name" ILIKE '%doing%' OR "name" ILIKE '%develop%');
UPDATE "Column" SET "category" = 'BACKLOG'
WHERE "category" = 'TODO' AND "name" ILIKE '%backlog%';

-- ─── Unique names become unique per company ────────────────────────────────
DROP INDEX "Project_slug_key";
DROP INDEX "Board_slug_key";
DROP INDEX "Label_name_key";

-- ─── New tables ────────────────────────────────────────────────────────────

-- CreateTable
CREATE TABLE "Invitation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT current_setting('app.org_id'::text),
    "email" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'MEMBER',
    "department" "Department" NOT NULL DEFAULT 'GENERAL',
    "tokenHash" TEXT NOT NULL,
    "invitedById" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT current_setting('app.org_id'::text),
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "targetType" TEXT,
    "targetId" TEXT,
    "meta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuthToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "purpose" "TokenPurpose" NOT NULL,
    "email" TEXT,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesLead" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "teamSize" TEXT,
    "message" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SalesLead_pkey" PRIMARY KEY ("id")
);

-- ─── Indexes ───────────────────────────────────────────────────────────────

CREATE UNIQUE INDEX "Invitation_tokenHash_key" ON "Invitation"("tokenHash");
CREATE INDEX "Invitation_organizationId_email_idx" ON "Invitation"("organizationId", "email");
CREATE INDEX "AuditLog_organizationId_createdAt_idx" ON "AuditLog"("organizationId", "createdAt");
CREATE UNIQUE INDEX "AuthToken_tokenHash_key" ON "AuthToken"("tokenHash");
CREATE INDEX "AuthToken_userId_purpose_idx" ON "AuthToken"("userId", "purpose");
CREATE INDEX "SalesLead_createdAt_idx" ON "SalesLead"("createdAt");
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE INDEX "User_organizationId_isActive_idx" ON "User"("organizationId", "isActive");
CREATE UNIQUE INDEX "Project_organizationId_slug_key" ON "Project"("organizationId", "slug");
CREATE UNIQUE INDEX "Board_organizationId_slug_key" ON "Board"("organizationId", "slug");
CREATE INDEX "Column_organizationId_category_idx" ON "Column"("organizationId", "category");
CREATE INDEX "Ticket_organizationId_updatedAt_idx" ON "Ticket"("organizationId", "updatedAt");
CREATE INDEX "Notification_organizationId_idx" ON "Notification"("organizationId");
CREATE UNIQUE INDEX "Label_organizationId_name_key" ON "Label"("organizationId", "name");
CREATE INDEX "Comment_organizationId_idx" ON "Comment"("organizationId");
CREATE INDEX "ActivityLog_organizationId_createdAt_idx" ON "ActivityLog"("organizationId", "createdAt");
CREATE INDEX "Expense_organizationId_date_idx" ON "Expense"("organizationId", "date");
CREATE INDEX "WorkItem_organizationId_idx" ON "WorkItem"("organizationId");
CREATE UNIQUE INDEX "GoogleConnection_organizationId_key" ON "GoogleConnection"("organizationId");

-- ─── Foreign keys ──────────────────────────────────────────────────────────

ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AuthToken" ADD CONSTRAINT "AuthToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "User" ADD CONSTRAINT "User_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Project" ADD CONSTRAINT "Project_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Board" ADD CONSTRAINT "Board_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Column" ADD CONSTRAINT "Column_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TicketAssignee" ADD CONSTRAINT "TicketAssignee_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Label" ADD CONSTRAINT "Label_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Comment" ADD CONSTRAINT "Comment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ActivityLog" ADD CONSTRAINT "ActivityLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Environment" ADD CONSTRAINT "Environment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EnvironmentVariable" ADD CONSTRAINT "EnvironmentVariable_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ExpenseSplit" ADD CONSTRAINT "ExpenseSplit_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Notebook" ADD CONSTRAINT "Notebook_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrackerPage" ADD CONSTRAINT "TrackerPage_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkItem" ADD CONSTRAINT "WorkItem_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkItemSubmission" ADD CONSTRAINT "WorkItemSubmission_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkItemReview" ADD CONSTRAINT "WorkItemReview_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkItemComment" ADD CONSTRAINT "WorkItemComment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TestCase" ADD CONSTRAINT "TestCase_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrackerBug" ADD CONSTRAINT "TrackerBug_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrackerAudit" ADD CONSTRAINT "TrackerAudit_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GoogleConnection" ADD CONSTRAINT "GoogleConnection_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Meeting" ADD CONSTRAINT "Meeting_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MeetingAttendee" ADD CONSTRAINT "MeetingAttendee_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MeetingException" ADD CONSTRAINT "MeetingException_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
