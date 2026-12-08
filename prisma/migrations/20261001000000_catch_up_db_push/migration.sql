-- Catch-up for objects that were created with `prisma db push` and never
-- written as migrations: Projects, Environments, Expenses, Wiki notebooks,
-- board/environment access lists, plus Board.projectId, User.lastSeenAt and
-- the MANAGER role. (Notification.link is added by the Page Tracker migration.)
--
-- Every statement is idempotent, so this is a no-op on a database that already
-- has these objects (the current production database) and builds them on a
-- fresh one. It sits before the Page Tracker migration because that migration
-- references "Project".

ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'MANAGER';

ALTER TABLE "Board" ADD COLUMN IF NOT EXISTS "projectId" TEXT NOT NULL;

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "lastSeenAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "Project" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "githubRepo" TEXT,

    CONSTRAINT "Project_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "Environment" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Environment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "EnvironmentVariable" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "environmentId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EnvironmentVariable_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "Expense" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "payerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ExpenseSplit" (
    "id" TEXT NOT NULL,
    "expenseId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amountOwed" DOUBLE PRECISION NOT NULL,
    "isPaid" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ExpenseSplit_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "Notebook" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "content" TEXT,

    CONSTRAINT "Notebook_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "realtime_doc_store" (
    "id" TEXT NOT NULL,
    "doc" TEXT NOT NULL,

    CONSTRAINT "realtime_doc_store_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "_BoardAccess" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS "_EnvironmentAccess" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS "_EnvironmentWriteAccess" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "Project_slug_key" ON "Project"("slug");

CREATE INDEX IF NOT EXISTS "Environment_projectId_idx" ON "Environment"("projectId");

CREATE INDEX IF NOT EXISTS "EnvironmentVariable_environmentId_idx" ON "EnvironmentVariable"("environmentId");

CREATE UNIQUE INDEX IF NOT EXISTS "EnvironmentVariable_environmentId_key_key" ON "EnvironmentVariable"("environmentId", "key");

CREATE INDEX IF NOT EXISTS "Expense_payerId_idx" ON "Expense"("payerId");

CREATE INDEX IF NOT EXISTS "ExpenseSplit_expenseId_idx" ON "ExpenseSplit"("expenseId");

CREATE INDEX IF NOT EXISTS "ExpenseSplit_userId_idx" ON "ExpenseSplit"("userId");

CREATE UNIQUE INDEX IF NOT EXISTS "ExpenseSplit_expenseId_userId_key" ON "ExpenseSplit"("expenseId", "userId");

CREATE INDEX IF NOT EXISTS "Notebook_projectId_idx" ON "Notebook"("projectId");

CREATE UNIQUE INDEX IF NOT EXISTS "_BoardAccess_AB_unique" ON "_BoardAccess"("A", "B");

CREATE INDEX IF NOT EXISTS "_BoardAccess_B_index" ON "_BoardAccess"("B");

CREATE UNIQUE INDEX IF NOT EXISTS "_EnvironmentAccess_AB_unique" ON "_EnvironmentAccess"("A", "B");

CREATE INDEX IF NOT EXISTS "_EnvironmentAccess_B_index" ON "_EnvironmentAccess"("B");

CREATE UNIQUE INDEX IF NOT EXISTS "_EnvironmentWriteAccess_AB_unique" ON "_EnvironmentWriteAccess"("A", "B");

CREATE INDEX IF NOT EXISTS "_EnvironmentWriteAccess_B_index" ON "_EnvironmentWriteAccess"("B");

CREATE INDEX IF NOT EXISTS "Board_projectId_idx" ON "Board"("projectId");

DO $$ BEGIN
  ALTER TABLE "Board" ADD CONSTRAINT "Board_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "Environment" ADD CONSTRAINT "Environment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "Environment" ADD CONSTRAINT "Environment_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "EnvironmentVariable" ADD CONSTRAINT "EnvironmentVariable_environmentId_fkey" FOREIGN KEY ("environmentId") REFERENCES "Environment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "Expense" ADD CONSTRAINT "Expense_payerId_fkey" FOREIGN KEY ("payerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ExpenseSplit" ADD CONSTRAINT "ExpenseSplit_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ExpenseSplit" ADD CONSTRAINT "ExpenseSplit_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "Notebook" ADD CONSTRAINT "Notebook_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "Notebook" ADD CONSTRAINT "Notebook_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "_BoardAccess" ADD CONSTRAINT "_BoardAccess_A_fkey" FOREIGN KEY ("A") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "_BoardAccess" ADD CONSTRAINT "_BoardAccess_B_fkey" FOREIGN KEY ("B") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "_EnvironmentAccess" ADD CONSTRAINT "_EnvironmentAccess_A_fkey" FOREIGN KEY ("A") REFERENCES "Environment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "_EnvironmentAccess" ADD CONSTRAINT "_EnvironmentAccess_B_fkey" FOREIGN KEY ("B") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "_EnvironmentWriteAccess" ADD CONSTRAINT "_EnvironmentWriteAccess_A_fkey" FOREIGN KEY ("A") REFERENCES "Environment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "_EnvironmentWriteAccess" ADD CONSTRAINT "_EnvironmentWriteAccess_B_fkey" FOREIGN KEY ("B") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
