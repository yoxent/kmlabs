<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Product spec

The costing and catalog spec lives in Notion, not in this repo: [KMLabs — 3D Printing Costing & Product Catalog](https://app.notion.com/p/41cb3d478d4f815ea6cadaa6f0f7e9b9).

Read that hub before changing costing, products, or quotations. Child pages separate what the shop does now from proposals. A recommendation is not an accepted decision until the hub says it is built.

## Never test against the live shop

`.env.local` points at the real database. `npm run dev` writes to real orders, and
a bad write cannot be undone — `app_state` is one JSONB row with no history.

So anything that could destroy data (merge rules, save paths, migrations) gets
tried on a copy: `npm run db:copy` then `npm run pg:dev`, which runs PGlite on
:3999 with code `test`. A PGlite instance starts at revision 0 with no orders —
**if it shows real orders, it found `.env.local` and you are editing production.**

`.cursor/hooks/guard-live-db.mjs` blocks the dangerous commands; `npm run
guard:test` checks it. Detail in `README.md`.

## Verify, do not recall

Reading the code that implements a rule is not watching it run: a guard can be
wired to the wrong moment, a merge can match on a field a save rebuilds, and a
clean typecheck says nothing about either. For a load-bearing claim — "this
cannot overwrite", "the old figure survives" — run it and paste the output. For
everything else, do not spend the tokens.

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
ended by deleting its row in `auth_sessions`. Sessions last 12 hours by default;
checking Trust this device on unlock stretches that to 30 days.

Wrong codes are counted per address in `auth_attempts`; a correct code is never
counted, and a blocked address can still get in with the code.

## Shared data and concurrent edits

One `app_state` row holds the whole shop as JSONB. Every save is a **full-state
write**, so anything that protects one machine's view from another's lives in
`writeState` (`lib/state.ts`) and in the `merge*` helpers (`lib/shop-model.mjs`).

**Two devices, one save.** A write carries the `baseRevision` it read. If the
stored revision has moved, the write is refused with `409`; the client re-fetches,
merges its own records in, and retries once. That is optimistic concurrency, and
it is what stops simultaneous saves from overwriting each other wholesale.

**A page that is behind must not destroy data.** Merging is the answer, not
trusting the payload:

- a product the save never mentions is kept, unless its id is tombstoned
  (`mergeProducts` + `mergeTombstones`)
- a deleted product stays deleted: `app_state.deletedProductIds` is a permanent
  tombstone list, so a page loaded before the delete cannot send it back
- a completed order stays completed unless explicitly deleted (`mergeQuoteRecords`)
- a scalar setting a page has never heard of is not erased (`mergeSharedInputs`)
- material and printer libraries only grow (`mergeSharedFilaments`,
  `mergeSharedPrinters`)
- assembly offsets are backfilled for pages built before they existed
  (`mergeSharedAssembly`)
- Show on order form changes only from the value the page read
  (`mergeShowInOrderForm`). A save that omits it, or that still has an older
  value, leaves the stored tick alone
- a recorded cost is history: `lines[].costSnapshot` and `lines[].costHistory`
  are re-imposed when the incoming line has none (`mergeQuoteCostSnapshots`).
  Matching falls back to the quote's `number` and to product + quantity when the
  ids differ, because a rebuilt record keeps neither id
- saved rate sets only grow (`mergeRateSets`), because a quote may point at one
- preset printed texts survive a save that omits them (`mergeTextPresets`),
  because a page built before `state.texts` existed sends no key. Unlike the rate
  sets this is **not** a union: a list the write does send wins outright, or
  removing a preset would be undone by the stored copy on the very next save

The tombstone list is **server-owned**: the client's copy is discarded and rebuilt
as a union of what is stored plus this request's deletions. A client that drops a
tombstone would otherwise revive the product on its next save.

**Quote cost is written once and then defended.** A line's cost is captured when
it is saved, and `quoteLineCost` reads the capture in preference to live rates.
Recosting happens only when someone chooses a saved rate set in that quote, so
the global Calculator rate never silently restates an old order. `quoteLineCost`,
`mergeQuoteCostSnapshots` and `mergeRateSets` are the seams; the spec is
`docs/superpowers/specs/2026-11-28-quote-cost-snapshot-design.md`.

A saved line whose product was later deleted is costed from the production text
it kept (`"Case PLA 100g · 60min"`), not ₱0 — material at each segment's spool
rate plus machine time. That figure is a **floor**: the text never recorded labor
or per-piece extras, so they are left out rather than invented.
`quoteProfitSummary` reports it as `recovered`, apart from `live` (a real product
and today's rates) and `uncosted` (a custom item, which genuinely costs nothing).
Do not merge those three counts into one "costed" number; they answer different
questions and the Customers card states each separately.

**Known gap:** within a *single* record, a shared scalar is still last-write-wins,
except Show on order form, which changes only from the value the page read.
Two people changing the same rate at once lose one value with no warning. See
`docs/deferred-edit-conflicts.md` before changing this area.

**Presence is a warning, not a lock.** A device claims the order it has loaded
(`app/api/presence`, `lib/edit-claim.mjs`) and refreshes every 15s; a claim older
than 60s stops counting on its own. That expiry is deliberate — a real lock's
failure mode is an order nobody can open again because one laptop slept mid-edit.
Never turn this into a block without solving stale-lock release first.

**Polling.** The page asks for a revision stamp every 3s while visible, and pulls
the full record only when the revision moved. A pull is skipped whenever this
device has unsaved work (`pullIsSafe`), so a background refresh can never overwrite
what someone is typing.
