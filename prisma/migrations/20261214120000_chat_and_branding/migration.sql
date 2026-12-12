-- Team chat (channels, direct messages, threads, reactions) and company branding (logo, colour).
-- Only adds tables and nullable columns, so the version of the app already running keeps working.

-- CreateEnum
CREATE TYPE "ChannelKind" AS ENUM ('PUBLIC', 'PRIVATE', 'DM');

-- CreateEnum
CREATE TYPE "MessageKind" AS ENUM ('USER', 'ISSUE_EVENT');

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "brandColor" TEXT,
ADD COLUMN     "logoVersion" TEXT;

-- CreateTable
CREATE TABLE "OrganizationLogo" (
    "organizationId" TEXT NOT NULL DEFAULT current_setting('app.org_id'::text),
    "contentType" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrganizationLogo_pkey" PRIMARY KEY ("organizationId")
);

-- CreateTable
CREATE TABLE "Channel" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT current_setting('app.org_id'::text),
    "kind" "ChannelKind" NOT NULL DEFAULT 'PUBLIC',
    "name" TEXT,
    "topic" TEXT,
    "dmKey" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "projectId" TEXT,
    "createdById" TEXT,
    "archivedAt" TIMESTAMP(3),
    "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Channel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChannelMember" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT current_setting('app.org_id'::text),
    "channelId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lastReadAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChannelMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT current_setting('app.org_id'::text),
    "channelId" TEXT NOT NULL,
    "kind" "MessageKind" NOT NULL DEFAULT 'USER',
    "authorId" TEXT,
    "parentId" TEXT,
    "body" TEXT NOT NULL,
    "ticketId" TEXT,
    "replyCount" INTEGER NOT NULL DEFAULT 0,
    "lastReplyAt" TIMESTAMP(3),
    "editedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageReaction" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT current_setting('app.org_id'::text),
    "messageId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "emoji" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MessageReaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Channel_projectId_idx" ON "Channel"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "Channel_organizationId_name_key" ON "Channel"("organizationId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Channel_organizationId_dmKey_key" ON "Channel"("organizationId", "dmKey");

-- CreateIndex
CREATE INDEX "ChannelMember_userId_idx" ON "ChannelMember"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ChannelMember_channelId_userId_key" ON "ChannelMember"("channelId", "userId");

-- CreateIndex
CREATE INDEX "Message_channelId_createdAt_idx" ON "Message"("channelId", "createdAt");

-- CreateIndex
CREATE INDEX "Message_channelId_updatedAt_idx" ON "Message"("channelId", "updatedAt");

-- CreateIndex
CREATE INDEX "Message_parentId_createdAt_idx" ON "Message"("parentId", "createdAt");

-- CreateIndex
CREATE INDEX "MessageReaction_userId_idx" ON "MessageReaction"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "MessageReaction_messageId_userId_emoji_key" ON "MessageReaction"("messageId", "userId", "emoji");

-- AddForeignKey
ALTER TABLE "OrganizationLogo" ADD CONSTRAINT "OrganizationLogo_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Channel" ADD CONSTRAINT "Channel_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Channel" ADD CONSTRAINT "Channel_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Channel" ADD CONSTRAINT "Channel_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelMember" ADD CONSTRAINT "ChannelMember_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelMember" ADD CONSTRAINT "ChannelMember_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "Channel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelMember" ADD CONSTRAINT "ChannelMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "Channel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageReaction" ADD CONSTRAINT "MessageReaction_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageReaction" ADD CONSTRAINT "MessageReaction_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageReaction" ADD CONSTRAINT "MessageReaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Shape rules the app relies on.
ALTER TABLE "Organization" ADD CONSTRAINT "Organization_brandColor_hex" CHECK ("brandColor" IS NULL OR "brandColor" ~ '^#[0-9A-Fa-f]{6}$');
ALTER TABLE "OrganizationLogo" ADD CONSTRAINT "OrganizationLogo_size" CHECK (octet_length("data") BETWEEN 1 AND 524288);
ALTER TABLE "OrganizationLogo" ADD CONSTRAINT "OrganizationLogo_type" CHECK ("contentType" IN ('image/png', 'image/jpeg', 'image/webp'));
ALTER TABLE "Channel" ADD CONSTRAINT "Channel_shape" CHECK (
  ("kind" = 'DM' AND "name" IS NULL AND "dmKey" IS NOT NULL)
  OR ("kind" <> 'DM' AND "name" IS NOT NULL AND "dmKey" IS NULL AND "name" ~ '^[a-z0-9][a-z0-9_-]{0,39}$')
);
ALTER TABLE "Message" ADD CONSTRAINT "Message_not_own_parent" CHECK ("parentId" IS NULL OR "parentId" <> "id");
ALTER TABLE "Message" ADD CONSTRAINT "Message_body_length" CHECK (char_length("body") <= 10000);
ALTER TABLE "MessageReaction" ADD CONSTRAINT "MessageReaction_emoji_length" CHECK (char_length("emoji") BETWEEN 1 AND 16);

-- Tenant guards for the new relations (generated by scripts/db/tenant-guards.ts; the functions
-- come from 20261207120100_tenant_guards).
DROP TRIGGER IF EXISTS tenant_guard ON "Channel";
CREATE TRIGGER tenant_guard AFTER INSERT OR UPDATE OF "projectId", "createdById", "organizationId" ON "Channel"
  FOR EACH ROW EXECUTE FUNCTION iflow_tenant_fk_guard('projectId', 'Project', 'createdById', 'User');

DROP TRIGGER IF EXISTS tenant_guard ON "ChannelMember";
CREATE TRIGGER tenant_guard AFTER INSERT OR UPDATE OF "channelId", "userId", "organizationId" ON "ChannelMember"
  FOR EACH ROW EXECUTE FUNCTION iflow_tenant_fk_guard('channelId', 'Channel', 'userId', 'User');

DROP TRIGGER IF EXISTS tenant_guard ON "Message";
CREATE TRIGGER tenant_guard AFTER INSERT OR UPDATE OF "channelId", "authorId", "parentId", "ticketId", "organizationId" ON "Message"
  FOR EACH ROW EXECUTE FUNCTION iflow_tenant_fk_guard('channelId', 'Channel', 'authorId', 'User', 'parentId', 'Message', 'ticketId', 'Ticket');

DROP TRIGGER IF EXISTS tenant_guard ON "MessageReaction";
CREATE TRIGGER tenant_guard AFTER INSERT OR UPDATE OF "messageId", "userId", "organizationId" ON "MessageReaction"
  FOR EACH ROW EXECUTE FUNCTION iflow_tenant_fk_guard('messageId', 'Message', 'userId', 'User');
