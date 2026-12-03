# Fan Roll Call

A public festival map and 360° crowd built from fan-submitted Spotify Wrapped 2026 artist cards. Visit the demo to explore the grounds without submitting a card. Join an artist stage with a display name and an artist card, then share the link to compare with friends.

## Run locally

Use Node.js 22.13 or newer.

```sh
npm ci
npm run dev
```

Open <http://127.0.0.1:8787/>. The dev command builds the React app, generates the self-hosted OCR assets, applies the SQLite migrations to local D1, and starts Wrangler. Changes to the Worker reload automatically. Run `npm run build` again after changing frontend files.

```sh
npm run check
npm test
npm run build
```

## Deploy to Vercel

The production API uses the same SQLite schema through Turso. Connect distinct Turso databases to the project's Preview and Production environments. The integration supplies `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` to the Vercel function.

```sh
vercel link
vercel env run -e preview -- node worker/migrate-turso.mjs
vercel deploy --target preview
vercel env run -e production -- node worker/migrate-turso.mjs
vercel deploy --prod
```

The migration command tracks applied migrations. Run it again before deploying a release with schema changes. `worker/moderation.sql` has queries to review reports and hide a specific public entry.

## How cards work

OCR runs in the browser. Submitters review the artist, top-fan percentage, and global rank before publishing. Screenshots stay on the device. Public cards contain the chosen display name and confirmed stats. The browser session owns the card's edit and remove actions. The labels distinguish fan submissions from Spotify rankings. The crowd uses percentage for distance and exact rank for head-to-head comparisons where both cards show one.
