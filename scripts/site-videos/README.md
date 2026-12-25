# Website clips

The clips on the homepage and the Product page (`public/site/videos/*.mp4`, posters `*.jpg`) are recordings of the real
app with a fictional company, Brightside Studio. Record them again when these screens change.

1. **Tools**, outside the repo: a folder with `npm i playwright-core ffmpeg-static`. Point `TOOLS_DIR` at it. Google Chrome
   must be installed.
2. **Database**: an empty local Postgres at `127.0.0.1:55439/iflow_demo`. `seed.ts` empties the database it runs on, so it
   refuses any other address. Run `npx prisma migrate deploy`, then `npx tsx scripts/site-videos/seed.ts` (needs
   `ENCRYPTION_KEY`).
3. **App** on port 3100 (`next build`, then `next start -p 3100`) with that database, `GOOGLE_CLIENT_ID=demo`,
   `GOOGLE_CLIENT_SECRET=demo` and `NODE_OPTIONS="--require ./scripts/site-videos/mock-google.cjs"`, which answers
   Google's API locally with made-up attendance. For the wiki clip also run `services/realtime` and build with
   `NEXT_PUBLIC_REALTIME_URL` pointing at it.
4. `node scripts/site-videos/scenes.mjs`, then `node scripts/site-videos/compose.mjs`. Both take names, e.g. `board,wiki`.
   Recording changes the data (a card moves, a review is approved), so seed again before repeating a scene.
5. Look at `$TOOLS_DIR/out/<name>-sheet.png`, then copy the `.mp4` and `.jpg` files to `public/site/videos/`. If what
   happens in a clip changed, update its description in `src/components/site/videos.ts`.

## Pictures in IFlow's docs

The pictures on `/help` and `/whats-new` (`public/site/help/*.webp`) show the same company. With steps 1 to 3 done:

1. `npx tsx scripts/site-videos/pictures-seed.ts` adds sprints, releases, teams, expenses and chat to it.
2. `node scripts/site-videos/pictures.mjs` takes them all, or only the ones you name: `pictures.mjs board,chat`. It also
   writes their sizes to `src/lib/help/pictures.ts`.
3. Look at them before you commit. Use a production build: the development server is too slow for this.
