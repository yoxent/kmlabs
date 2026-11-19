<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Product spec

The costing and catalog spec lives in Notion, not in this repo: [KMLabs — 3D Printing Costing & Product Catalog](https://app.notion.com/p/41cb3d478d4f815ea6cadaa6f0f7e9b9).

Read that hub before changing costing, products, or quotations. Child pages separate what the shop does now from proposals. A recommendation is not an accepted decision until the hub says it is built.

## Database migrations

`npm run migrate` applies any `migrations/*.sql` not yet recorded in
`schema_migrations`. Run it after adding a migration or pulling one down.

Not needed on every restart: applied files are skipped by name, so re-running is a
no-op. On Vercel it is part of `npm run build`, and a failed migration fails the
build rather than deploying code that expects a schema it does not have.

Use `npm run migrate`, not `node scripts/migrate.mjs` — plain Node does not read
`.env.local`, so the bare command silently finds no database and reports
"nothing to do".

Local dev only uses PGlite (which applies every migration at startup) when
`POSTGRES_URL` is unset. With it set, the app talks to that Postgres and the
schema is only as current as the last successful migrate.

## Access model

One shared code, `KMLABS_ACCESS_CODE`, gates every read and write of the shop's
data. The public order form is the exception: it can append one pending quote and
nothing else.

The browser sends the code once, to `POST /api/session`, and gets an HttpOnly
`SameSite=Strict` cookie in return. The code is not kept in the browser, so a
script on the page cannot read a secret that opens the shop, and a session can be
ended by deleting its row in `auth_sessions`. Sessions last 12 hours.

Wrong codes are counted per address in `auth_attempts`; a correct code is never
counted, and a blocked address can still get in with the code.
