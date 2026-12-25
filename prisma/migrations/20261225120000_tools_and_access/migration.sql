-- Tools and access (Dec 2026): which tools an admin turned off, for the company, per role and per
-- person. Five new columns that start empty, so everyone keeps every tool. Nothing existing changes.

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "managerToolsOff" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "memberToolsOff" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "toolsOff" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "toolsOff" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "toolsOn" TEXT[] DEFAULT ARRAY[]::TEXT[];
