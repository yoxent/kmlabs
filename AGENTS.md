<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

Docs root: `.` (in-repo: `docs/`, `README.md`, `AGENTS.md`; no separate docs
checkout). Notion hub = accepted decisions, not a git docs root.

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

`npm run migrate` applies pending `migrations/*.sql` into `schema_migrations`
(idempotent by name; also runs in `npm run build` on Vercel). It reads
`.env.local`, so it **writes to the live database** — the one command in the dev
set that does. Prefer it over `node scripts/migrate.mjs` — bare Node skips
`.env.local` and reports nothing to do. No `POSTGRES_URL` → local PGlite applies
every migration at startup, so `npm run pg:dev` alone is enough and `npm run
db:copy` only copies the `app_state` payload (optional, for real orders); with
`POSTGRES_URL` set, schema is only as current as the last migrate.

## Access model

`KMLABS_ACCESS_CODE` gates every shop read/write. Exception: the public order
form may append one pending quote.

Browser posts the code once to `POST /api/session` → HttpOnly `SameSite=Strict`
cookie (not kept in page JS; end a session by deleting its `auth_sessions` row).
Default 12h; Trust this device → 30d. Wrong codes count in `auth_attempts` per
address; a correct code never does, and a blocked address can still unlock with
the code.

## Shared data and concurrent edits

One `app_state` JSONB row. Every save is a **full-state write**. Protection lives
in `writeState` (`lib/state.ts`) and `merge*` (`lib/shop-model.mjs`). Core merge
list + known gap narrative: `docs/deferred-edit-conflicts.md`. Quote-cost rules
below are only here.

**Optimistic concurrency.** Writes carry `baseRevision`; a moved revision →
`409`; client re-fetches, merges its records, retries once.

**A behind page must not destroy data.** Merge; do not trust the payload:

- products: keep unmentioned unless tombstoned (`mergeProducts` +
  `mergeTombstones`). `deletedProductIds` is **server-owned** — discard the
  client copy; rebuild as stored ∪ this request's deletions
- quotes: completed orders are locked server-side — the stored record is
  re-imposed whatever the payload says, statuses and milestone dates included
  (`mergeQuoteRecords`); deleting the order is the only way to remove it
- scalars/libraries: unknown keys kept (`mergeSharedInputs`); filaments/printers
  only grow; assembly offsets backfilled (`mergeSharedAssembly`)
- Show on order form changes only from the value the page read
  (`mergeShowInOrderForm`)
- costs: re-impose `costSnapshot`/`costHistory` when the incoming line has none
  (`mergeQuoteCostSnapshots`); match by quote `number` or product+qty when ids
  differ
- status milestone dates: keep any stamp the write omits (`mergeStatusDates`);
  first day a non-Pending status was reached, calendar can override. On an **open**
  order the four status dropdowns and their date boxes are edited on the draft and
  saved by **Update quote**; on a **completed** order they refuse
  (`completedOrderBlocksEdit`) and the field snaps back. Clearing a box cannot
  erase a stamp — an empty field is skipped, and the merge re-imposes omitted
  stamps. The calendar refuses a completed order too (`applyDeliveryDate`), so
  chips only move for open work
- rate sets only grow (`mergeRateSets`); text presets: if the write sends a list
  it wins outright, else the stored list survives (`mergeTextPresets`)

**Quote cost is written once.** `quoteLineCost` prefers the capture over live
rates; recost only when that quote picks a saved rate set. Seams:
`quoteLineCost`, `mergeQuoteCostSnapshots`, `mergeRateSets`. Spec:
`docs/superpowers/specs/2026-11-28-quote-cost-snapshot-design.md`.

A line whose product was later deleted costs from its kept production text
(e.g. `"Case PLA 100g · 60min"`) — material + machine time only, a **floor**
(no invented labor/extras). `quoteProfitSummary` keeps `recovered` / `live` /
`uncosted` separate; do not collapse them into one "costed" count.

**Known gap:** within one record, shared scalars are still last-write-wins
(except Show on order form). See `docs/deferred-edit-conflicts.md` before
changing this area.

**Presence is a warning, not a lock** (`app/api/presence`, `lib/edit-claim.mjs`;
refresh 15s, expire 60s). Do not turn into a block without stale-lock release —
a real lock fails closed when a laptop sleeps mid-edit.

**Polling.** Stamp every 3s while visible; full pull only when revision moved;
skip the pull when `pullIsSafe` (unsaved work on this device).

## Learned User Preferences

- Prefer in-app modals over browser `prompt`/`confirm`/`alert` for rename and similar flows.
- When deduplicating or pruning agent-facing docs/plans, keep user-level sources authoritative and prefer meaning over token count (distill/no prose; put done/history at the bottom with a skip note so it is not reread every time).
- Do not auto-assign rate slots onto existing live quotes; leave that for the shop owner.
- Prefer tooltips or compact hints over inline copy that shifts quotation line layouts.
- Quotation lines: unit price stays read-only from the quote's rate slot (adjust charged amount via discount, per-piece or total qty); on Save/Update quote, title-case the buyer name.
- When asked to verify first or not act yet, report findings and wait for explicit go-ahead before editing code or live data. When the user reports something not working or asks whether a guard is in place, verify the path the browser runs — source, built `public/` module, then a real interaction — and rule out a missing save step (open order → Update quote; delivered → saves on change) before calling it a bug.
- Domain module gap audits must be thorough: first pass against current call sites/use-case, then a second pass across shop tabs/scenarios (Products, Materials, Calculator, Quotation, Customers, Production, Calendar, rate slots, order form); check prebuild exact-name import collisions with existing client helpers; do not stop at the happy-path Products-tab API shape.
- Phase 2 steps 1–7a, Orbyn soft-C, and the first **hard-C** peel (Customers) are **done**; view-model snapshot + React dumb UI under soft-C (blob owns intents/effects) is the **project-wide** peel pattern for further sections — not a full vanilla `view/` of all tabs before the shell.
- Widen content panels to use available side space so dense tables (e.g. Customers actions) fit without horizontal scrollbars.
- When presenting options for a decision, include your recommendation in the same question; justify it against thinner leftovers and any already-shipped tab pattern worth mirroring.
- Prefer shop section path URLs via History sync (A done) and Orbyn soft-C shell (done); hide sidebar/header until the access gate unlocks; then per-section peels (hard-C) as needed; skip hash routes. Before extracting chrome/UI the shell will reshape, check OrbynAdmin; use it for shell/UI only — do not rebase shop logic onto its mock data.
- Prefer `/sync-docs-then-commit` as the default commit path; use `/commit` only for code-only changes when docs are already correct.

## Learned Workspace Facts

- Product and calculator pricing use markup on cost via `targetMarkupPct` (not margin on price); ~55% margin converts to ~122% markup.
- Quotation product pickers list catalog products only (no Custom item), alphabetically, with search.
- Manufacturing cost breakdown separates electricity from machine time and surfaces filament and electricity peso totals for cash reserve.
- Choosing a quote rate slot previews prices (Customers totals need Update Quote); Product Other costs are rate-slot-scoped and must not bleed across slots; renames may propagate on Update without copying slot-specific rows.
- Completed customers mute in the list; Customers Social column is icon-only (platform icons, narrow); calendar completed stay visible muted/strikethrough; production does not hide completed lines by default.
- Quote line discounts support per-piece vs total-qty scope (`discountScope`).
- Filament library net mass is entered in kg (runtime conversion; grams remain the stored unit).
- New catalog products default `laborRate` to 20; do not rewrite existing products; warn when labor is 0.
- `.superpowers/` is gitignored scratch (including SDD artifacts); do not re-track those files.
- Production schedule dates are per color-set/item (not one date for the whole quote); checking a line stamps Started and that item's date for the calendar; unchecking clears that item's date.
- Quote payments: `payments[]` `{id,amount,date}` plus optional peso `downPaymentDue` (default half of goods); `payStatus` derives from paid vs due/total; status dropdown appends shortfall only. Legacy quotes without a `payments` key keep status-only balance. Customers monthly still buckets by `statusDates.payment["DP paid"]` (unstamped → No DP date); month picker is a compact dropdown beside the title; mirrors the four lifetime metrics; full-book (ignores Hide completed).
- Shop client is a `type="module"` app with unbundled `shop-model.mjs` / `dom.mjs` / `section-path.mjs` / `presentation-state.mjs` / flat `lib/domain-*.mjs` / `lib/sync.mjs` / `lib/view-customers.mjs` (copied to `public/` via prebuild; every export auto-imported by exact name — watch binding collisions, e.g. `findCatalogProduct` vs order-form helper); product-array mutators must mutate in place (do not rebind the parameter); catalog lookup export is `findCatalogProduct`. Adding a servable module means adding it to `PREBUILD_MODULES` in `scripts/prebuild.mjs` only — `PREBUILD_INPUTS` is derived from it and both watchers import it, so a second hand-kept watch list silently serves a client importing a module `public/` never got (every page 404s). Domain modules peel inject-state mutators (costing stays in shop-model); Stage A section URLs are live with Playwright path smoke; sync persist is `commit(mutate?)` via `createSync(deps)` in `lib/sync.mjs`; Phase 2 steps 1–7a + soft-C + hard-C Customers peel done (view-model + React `CustomersPanel`, bridge view channel; demand/cost modals stay blob-owned); React peels must locally override global shop `th,td` padding/font rules that zero horizontal cell padding; next architecture slice is further hard-C peels (see `docs/ui-ux-and-architecture-plan.md`); inventory management is a future module.
