# Upgrading production to v1 (and leaving Supabase)

This is a one-time procedure for the existing IFlow database (the Imaginum team's data on Supabase).

**The plan:** copy the database to Neon, upgrade the copy to v1, and point the app at it. Supabase is never changed,
so rolling back means pointing the app back at it.

Allow about an hour, with a 30-minute window when nobody uses IFlow. Everyone has to sign in again afterwards.

## What v1 changes in existing data

- All existing rows move into one workspace: **Imaginum** (`org_imaginum`, Business plan).
- Emails move from the old `MemberEmail` table onto each account, lowercased. If two accounts share an address, only
  one keeps it (normally the older account) and the other is left without an email. These emails start
  **unconfirmed**.
- Usernames are lowercased, because sign-in now matches in lowercase. Two names that differ only by case are left
  unchanged.
- Each board column gets a meaning (Backlog, To do, In progress, In review, Done), guessed from its name. Check these
  afterwards.
- Every existing session ends.

The migration was tested against a copy of the old schema with sample data. The test covered the backfill, email
moves, duplicates, username case, column guesses and the cross-company guards.

## You need

- PostgreSQL client tools (`psql`, `pg_dump`, `pg_restore`) at least as new as the Supabase server. Check with
  `psql "$OLD" -c "show server_version"`.
- This repository on branch `v1-saas` with `pnpm install` done.
- A Neon project in your chosen region ([DEPLOYMENT.md](DEPLOYMENT.md#choose-one-region)).

```bash
# Supabase: the direct connection, or the session pooler on port 5432. Not the transaction pooler (6543).
export OLD='postgresql://...'
# Neon: the DIRECT (non-pooled) connection string.
export NEW='postgresql://...'
git show e22e62c:prisma/schema.prisma > pre-v1.prisma   # the schema of the last pre-v1 release
```

## 1. Pre-flight checks (read-only, do these a day before)

```bash
# a) Production matches the last release. Expect: "-- This is an empty migration."
DATABASE_URL="$OLD" DIRECT_URL="$OLD" pnpm prisma migrate diff --from-url "$OLD" --to-schema-datamodel pre-v1.prisma --script
```

If the output isn't empty, production has drifted from the code. Read the statements and resolve them before going
further.

```sql
-- b) psql "$OLD": accounts that the v1 rules will affect
SELECT lower(username) AS name, count(*) FROM "User" GROUP BY 1 HAVING count(*) > 1;   -- same name, different case
SELECT username FROM "User" WHERE username <> lower(username);                        -- will be lowercased
SELECT lower(trim(email)) AS email, count(*) FROM "MemberEmail"
  WHERE trim(email) <> '' GROUP BY 1 HAVING count(*) > 1;                             -- shared emails
```

- **Same name in different case:** rename one account before migrating. Otherwise that person can sign in only
  with their email.
- **Shared email:** decide who should keep it. Fix it in the old app, or by SQL, before migrating.
- **Lowercased usernames:** tell those people their username is now lowercase.

## 2. Maintenance window: copy the database

Tell the team to stop using IFlow. Then:

```bash
pg_dump "$OLD" --schema=public --no-owner --no-privileges --format=custom --file=iflow-pre-v1.dump
pg_restore --no-owner --no-privileges --dbname="$NEW" iflow-pre-v1.dump
```

A `schema "public" already exists` message is harmless. Any other error: stop and investigate. Supabase is
unchanged at this point.

Keep `iflow-pre-v1.dump` somewhere safe and private. It contains all the team's data.

## 3. Check the copy

```bash
# Same schema as the last release. Expect an empty migration.
DATABASE_URL="$NEW" DIRECT_URL="$NEW" pnpm prisma migrate diff --from-url "$NEW" --to-schema-datamodel pre-v1.prisma --script

# Same number of rows in every table.
cat > counts.sql <<'SQL'
SELECT format('SELECT %L, count(*) FROM public.%I', tablename, tablename)
FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename \gexec
SQL
psql "$OLD" -At -f counts.sql > counts-old.txt
psql "$NEW" -At -f counts.sql > counts-new.txt
diff counts-old.txt counts-new.txt && echo "row counts match"
```

## 4. Migration history

```bash
psql "$NEW" -c 'SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY 1'
```

These five migrations must be recorded:

- `20260720185424_init`
- `20260921120000_add_assignees_notifications`
- `20261001000000_catch_up_db_push`
- `20261105120000_add_page_tracker`
- `20261106120000_add_meetings`

If the table doesn't exist (the database was built with `db push`), or some of them are missing, mark each missing
one as applied. Step 3 already proved the schema has them.

```bash
DATABASE_URL="$NEW" DIRECT_URL="$NEW" pnpm prisma migrate resolve --applied <migration_name>
```

## 5. Upgrade the copy to v1

```bash
DATABASE_URL="$NEW" DIRECT_URL="$NEW" pnpm db:deploy
```

This should apply `20261207120000_multi_tenant_v1` and `20261207120100_tenant_guards`. Then check the result:

```sql
-- psql "$NEW"
SELECT id, name, slug, plan, status FROM "Organization";                       -- one row: Imaginum
SELECT count(*) FROM "User" WHERE "organizationId" <> 'org_imaginum';           -- 0
SELECT username, email FROM "User" ORDER BY username;                           -- emails moved over
SELECT b.name AS board, c.name AS col, c.category
FROM "Column" c JOIN "Board" b ON b.id = c."boardId" ORDER BY b.name, c."order"; -- column meanings
```

## 6. Point the app at the new database

1. **Realtime service.** Deploy it ([REALTIME.md](REALTIME.md#deploy)) with `DATABASE_URL` set to Neon.
2. **Vercel → Production environment variables:**
   - `DATABASE_URL` = Neon *pooled* URL with `&pgbouncer=true`.
   - `DIRECT_URL` = Neon direct URL.
   - **Keep `ENCRYPTION_KEY` exactly as it is.** Saved environment variables and the Google connection are
     encrypted with it.
   - Keep `AUTH_SECRET`. Sessions end anyway.
   - Add `APP_URL` and set `NEXTAUTH_URL` to the same value (the current domain).
   - Add `RESEND_API_KEY`, `EMAIL_FROM`, `SALES_EMAIL`, `NEXT_PUBLIC_CONTACT_EMAIL`, the `UPSTASH_*` pair,
     `REALTIME_SECRET`, `NEXT_PUBLIC_REALTIME_URL` and `SIGNUP_MODE`.
   - Delete `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`.
   - See [ENVIRONMENT.md](ENVIRONMENT.md).
3. **Function region.** Set it to the Neon region.
4. **Deploy v1.** Merge `v1-saas` into the production branch.
5. **Make yourself IFlow staff:**

   ```bash
   DATABASE_URL="$NEW" pnpm tsx scripts/make-platform-admin.ts <your username>
   ```

6. **Smoke test.** Follow [DEPLOYMENT.md](DEPLOYMENT.md#first-time-setup), step 9. Then reopen IFlow to the team.

## 7. Tell the team

- Everyone signs in again with the same username (lowercase) or their email, and the same password.
- Confirm your email from the banner at the top. Until you do, "Forgot password" can't email you. An Admin can
  still reset passwords from People.
- If you have no email on file, add it on My Profile (Email).
- Admins and managers: check each board's column meanings (the *Column settings* button in each column header).

Other things carry over unchanged:

- **Google Meetings** keep working if the domain is the same.
- **Wiki notebooks** open as before. The first live session starts from the saved page.
- **Images** keep their existing links.

## Rollback

During the first hours, if something is wrong:

1. Vercel → Deployments → the previous production deployment → **Instant Rollback**.
2. That deployment still uses the Supabase settings (Vercel fixes environment variables per deployment), and
   Supabase was never modified. Work done in v1 in the meantime does not carry back.

## Afterwards

When v1 has run well for two weeks, pause the Supabase project. Delete it later. Keep the dump file in private,
encrypted storage until you no longer need it.

**Staying on Supabase instead:** skip the copy. Take the dump as a backup, then run steps 4 and 5 against `$OLD`.
Rolling back then means restoring the dump.
