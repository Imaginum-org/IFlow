-- M1 (work-flow W1): board keys, per-board issue numbers (DEV-42) and issue types.
--
-- The database owns both numbers, so every way of creating a board or a ticket (app,
-- seed, workspace setup, scripts) gets them without remembering to:
--   * board_key (BEFORE INSERT on Board): an empty key becomes one picked from the name,
--     unique in the company (also among keys boards had before).
--   * ticket_number (BEFORE INSERT on Ticket): the next number on the ticket's board. The
--     UPDATE row-locks the board, so two inserts on one board never get the same number.
-- The key rules match src/lib/board/keys.ts (suggestBoardKey / uniqueBoardKey).

-- 1. Types. New ActivityAction values for the whole phase, so W2-W5 need no enum change.
CREATE TYPE "TicketType" AS ENUM ('EPIC', 'STORY', 'TASK', 'BUG', 'SUBTASK');
ALTER TYPE "ActivityAction" ADD VALUE IF NOT EXISTS 'TYPE_CHANGED';
ALTER TYPE "ActivityAction" ADD VALUE IF NOT EXISTS 'PARENT_CHANGED';
ALTER TYPE "ActivityAction" ADD VALUE IF NOT EXISTS 'LINK_ADDED';
ALTER TYPE "ActivityAction" ADD VALUE IF NOT EXISTS 'LINK_REMOVED';
ALTER TYPE "ActivityAction" ADD VALUE IF NOT EXISTS 'SPRINT_CHANGED';
ALTER TYPE "ActivityAction" ADD VALUE IF NOT EXISTS 'ESTIMATE_CHANGED';
ALTER TYPE "ActivityAction" ADD VALUE IF NOT EXISTS 'BOARD_CHANGED';

-- 2. Columns.
ALTER TABLE "Board"
  ADD COLUMN "key" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "previousKeys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "ticketCounter" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "lastSweptAt" TIMESTAMP(3);
ALTER TABLE "Ticket"
  ADD COLUMN "number" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "type" "TicketType" NOT NULL DEFAULT 'TASK';

-- 3. Key functions (same rules as src/lib/board/keys.ts).
CREATE OR REPLACE FUNCTION iflow_board_key_base(board_name text) RETURNS text
LANGUAGE plpgsql IMMUTABLE AS $fn$
DECLARE
  words text[];
  kept text[];
  k text := '';
  letters text;
  n integer;
BEGIN
  words := array_remove(
    regexp_split_to_array(upper(trim(regexp_replace(coalesce(board_name, ''), '[^A-Za-z0-9]+', ' ', 'g'))), ' '),
    ''
  );
  kept := array_remove(words, 'BOARD');
  IF coalesce(array_length(kept, 1), 0) = 0 THEN
    kept := words;
  END IF;
  n := coalesce(array_length(kept, 1), 0);
  IF n = 1 THEN
    k := left(kept[1], 3);
  ELSIF n > 1 THEN
    FOR i IN 1 .. least(n, 4) LOOP
      k := k || left(kept[i], 1);
    END LOOP;
  END IF;
  k := regexp_replace(k, '^[0-9]+', '');
  IF length(k) < 2 THEN
    letters := upper(regexp_replace(coalesce(board_name, ''), '[^A-Za-z]', '', 'g'));
    k := CASE WHEN length(letters) >= 2 THEN left(letters, 3) ELSE 'BRD' END;
  END IF;
  RETURN k;
END
$fn$;

CREATE OR REPLACE FUNCTION iflow_unique_board_key(org text, base text, self_id text) RETURNS text
LANGUAGE plpgsql AS $fn$
DECLARE
  candidate text := base;
  n integer := 1;
BEGIN
  WHILE EXISTS (
    SELECT 1 FROM "Board"
    WHERE "organizationId" = org
      AND "id" IS DISTINCT FROM self_id
      AND ("key" = candidate OR candidate = ANY ("previousKeys"))
  ) LOOP
    n := n + 1;
    candidate := left(base, 10 - length(n::text)) || n::text;
  END LOOP;
  RETURN candidate;
END
$fn$;

-- 4. Keys for existing boards, oldest first in each company (so the oldest keeps "DEV").
DO $do$
DECLARE
  b record;
BEGIN
  FOR b IN SELECT "id", "organizationId", "name" FROM "Board" ORDER BY "organizationId", "createdAt", "id" LOOP
    UPDATE "Board"
      SET "key" = iflow_unique_board_key(b."organizationId", iflow_board_key_base(b."name"), b."id")
      WHERE "id" = b."id";
  END LOOP;
END
$do$;

-- 5. Numbers for existing tickets: 1, 2, 3… per board in creation order. The lock stops
--    tickets being created or moved while this runs.
LOCK TABLE "Ticket" IN SHARE ROW EXCLUSIVE MODE;
UPDATE "Ticket" t
  SET "number" = r.rn
  FROM (
    SELECT "id", ROW_NUMBER() OVER (PARTITION BY "boardId" ORDER BY "createdAt", "id") AS rn FROM "Ticket"
  ) r
  WHERE t."id" = r."id";
UPDATE "Board" b
  SET "ticketCounter" = coalesce((SELECT max(t."number") FROM "Ticket" t WHERE t."boardId" = b."id"), 0);

-- 6. Tickets labelled "Bug" become the Bug type (the label stays).
UPDATE "Ticket" t
  SET "type" = 'BUG'
  WHERE EXISTS (
    SELECT 1 FROM "_TicketLabels" tl JOIN "Label" l ON l."id" = tl."A"
    WHERE tl."B" = t."id" AND lower(l."name") = 'bug'
  );

-- 7. Constraints and indexes.
ALTER TABLE "Board" ADD CONSTRAINT "Board_key_format" CHECK ("key" ~ '^[A-Z][A-Z0-9]{1,9}$');
CREATE UNIQUE INDEX "Board_organizationId_key_key" ON "Board"("organizationId", "key");
CREATE UNIQUE INDEX "Ticket_boardId_number_key" ON "Ticket"("boardId", "number");

-- 8. Triggers.
CREATE OR REPLACE FUNCTION iflow_board_key() RETURNS trigger
LANGUAGE plpgsql AS $fn$
BEGIN
  IF NEW."key" IS NULL OR NEW."key" = '' THEN
    NEW."key" := iflow_unique_board_key(NEW."organizationId", iflow_board_key_base(NEW."name"), NEW."id");
  END IF;
  RETURN NEW;
END
$fn$;
DROP TRIGGER IF EXISTS board_key ON "Board";
CREATE TRIGGER board_key BEFORE INSERT ON "Board"
  FOR EACH ROW EXECUTE FUNCTION iflow_board_key();

CREATE OR REPLACE FUNCTION iflow_ticket_number() RETURNS trigger
LANGUAGE plpgsql AS $fn$
BEGIN
  UPDATE "Board" SET "ticketCounter" = "ticketCounter" + 1
    WHERE "id" = NEW."boardId"
    RETURNING "ticketCounter" INTO NEW."number";
  RETURN NEW;
END
$fn$;
DROP TRIGGER IF EXISTS ticket_number ON "Ticket";
CREATE TRIGGER ticket_number BEFORE INSERT ON "Ticket"
  FOR EACH ROW EXECUTE FUNCTION iflow_ticket_number();
