<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

Docs root: `.` (`docs/`, `README.md`, `AGENTS.md`; no separate docs checkout).
Notion hub = accepted decisions, not a git docs root.
Component and state conventions: `docs/react-and-agent-guidelines.md` owns them (§3 the peel
pattern, §4 state and effects). Engineering conventions only — accepted product and
costing decisions still live in Notion.

## Product spec

Costing/catalog accepted decisions live in Notion, not git: [KMLabs — 3D Printing Costing & Product Catalog](https://app.notion.com/p/41cb3d478d4f815ea6cadaa6f0f7e9b9).

Read that hub before changing costing, products, or quotations. Child pages separate current practice from proposals. Not accepted until the hub marks it built.

## Never test against the live shop

`.env.local` → real database. `npm run dev` writes real orders; `app_state` is one JSONB row with no history — bad writes cannot be undone.

Destructive work (merge rules, save paths, migrations) on a copy: `npm run db:copy` then `npm run pg:dev` (PGlite :3999, code `test`). PGlite starts at revision 0 with no orders — **real orders mean it found `.env.local` (production).**

`.cursor/hooks/` holds four shell guards (live DB, file rewrite, destructive git, junction delete). Cursor runs them through one `.cursor/hooks.json` entry, `cursor-guards.mjs`; `freebuff-guards.mjs` serves agents that never read that file; both import the same list from `guard-host.mjs`, which asks the judges in `guard-runner.mjs` under a per-judge deadline. `npm run guard:test` covers eight test files. Detail in `README.md`.

## Verify, do not recall

Reading implementing code is not watching it run: a guard can fire at the wrong moment, a merge can match a field a save rebuilds, and a clean typecheck proves neither. Load-bearing claims ("cannot overwrite", "old figure survives") → run and paste output. Else do not spend the tokens.

**Has this check ever been seen to fail?** One that never has has not been shown to work. Break the thing deliberately and watch the test go red before trusting it.

## Database migrations

`npm run migrate` applies pending `migrations/*.sql` into `schema_migrations` (idempotent by name; also in `npm run build` on Vercel), and the shell hook refuses it unless `KMLABS_LIVE=1` is in the command. Reads `.env.local` → **writes the live database** — the only such command in the dev set. Prefer over `node scripts/migrate.mjs` (bare Node skips `.env.local`, reports nothing to do). No `POSTGRES_URL` → PGlite applies every migration at startup (`pg:dev` alone; `db:copy` only copies `app_state`, optional for real orders). With `POSTGRES_URL`, schema is only as current as the last migrate.

## Access model

`KMLABS_ACCESS_CODE` gates every shop read/write (deployment still requires it even when `EDDYB_ACCESS_CODE` is set). Optional `EDDYB_ACCESS_CODE` mints `role=eddyb`; the KMLabs code alone mints `role=kmlabs`. Same `app_state` workspace; role is on `auth_sessions` and returned by `GET`/`POST /api/session`. Exception: public order form may append one pending quote.

Browser posts once to `POST /api/session` → HttpOnly `SameSite=Strict` cookie (not in page JS; end session by deleting its `auth_sessions` row). Default 12h; Trust this device → 30d. Wrong codes count in `auth_attempts` per address; a correct code of either kind never does; blocked address can still unlock with the code. If both env secrets match the same non-empty string, unlock as `eddyb`.

Calculator is nested under `/calculator` (3D home), `/calculator/cricut`, `/calculator/laser`. `kmlabs` sees the Calculator parent with only the 3D child; cold or soft navigation to Cricut/Laser redirects to `/calculator`. `eddyb` sees all three (Cricut/Laser placeholders this slice). `calculatorKind` is client path state, not `app_state`.

## Shared data and concurrent edits

One `app_state` JSONB row; every save is a **full-state write**. Protection: `writeState` (`lib/state.ts`) + `merge*` (`lib/shop-model.mjs`). Core merge list + known gap: `docs/deferred-edit-conflicts.md`. Quote-cost rules below are only here.

**Optimistic concurrency.** `baseRevision` on writes; moved revision → `409`; client re-fetches, merges its records, retries once.

**A behind page must not destroy data.** Merge; do not trust the payload:

- products: keep unmentioned unless tombstoned (`mergeProducts` + `mergeTombstones`). `deletedProductIds` **server-owned** — discard client copy; rebuild as stored ∪ this request's deletions
- quotes: completed locked server-side — stored record re-imposed (statuses + milestone dates) whatever the payload (`mergeQuoteRecords`); delete order is the only removal path
- scalars/libraries: unknown keys kept (`mergeSharedInputs`); filaments/printers only grow; assembly offsets backfilled (`mergeSharedAssembly`)
- Show on order form: only from the value the page read (`mergeShowInOrderForm`)
- costs: re-impose `costSnapshot`/`costHistory` when incoming line has none (`mergeQuoteCostSnapshots`); match by quote `number` or product+qty when ids differ
- status milestone dates: keep stamps the write omits (`mergeStatusDates`); first day a non-Pending status was reached, calendar can override. Open: four status dropdowns + date boxes on draft, save via **Update quote**. Completed: refuse (`completedOrderBlocksEdit`, field snaps back); empty clear cannot erase (empty skipped; merge re-imposes omitted). Calendar refuses completed too (`applyDeliveryDate`) — chips only for open work
- rate sets only grow (`mergeRateSets`); text presets: write list wins, else stored survives (`mergeTextPresets`)

**Quote cost is written once.** `quoteLineCost` prefers capture over live rates; recost only when that quote picks a saved rate set. Seams: `quoteLineCost`, `mergeQuoteCostSnapshots`, `mergeRateSets`. Spec: `docs/superpowers/specs/2026-11-28-quote-cost-snapshot-design.md`.

Deleted-product lines cost from kept production text (e.g. `"Case PLA 100g · 60min"`) — material + machine time only, a **floor** (no invented labor/extras). `quoteProfitSummary` keeps `recovered` / `live` / `uncosted` separate; do not collapse into one "costed" count.

**Known gap:** within one record, shared scalars still last-write-wins (except Show on order form). See `docs/deferred-edit-conflicts.md` before changing this area.

**Presence is a warning, not a lock** (`app/api/presence`, `lib/edit-claim.mjs`; refresh 15s, expire 60s). Do not block without stale-lock release — a real lock fails closed when a laptop sleeps mid-edit.

**Polling.** Stamp every 3s while visible; full pull only when revision moved; skip when `pullIsSafe` (unsaved work on this device).

## Learned User Preferences

- Prefer in-app modals over browser `prompt`/`confirm`/`alert` for rename and similar flows.
- Prune named plans/architecture/specs (explicit target); distill for rules/skills/AGENTS; user-level sources win; meaning over tokens; done/history at bottom with a skip note (not reread every turn).
- Do not auto-assign rate slots onto existing live quotes; leave that for the shop owner.
- Prefer real labels over placeholder-as-label on text fields (Contact, Address, access gate, similar); keep deliberate empty+muted money placeholders. Prefer tooltips or compact hints over inline copy that shifts quotation line layouts.
- Quotation lines: unit price read-only from the quote's rate slot (charge via discount, per-piece or total qty); title-case buyer name on Save/Update. Unsaved quotation: plain-language `beforeunload` (quotation-only; other tabs already use in-app unsaved warnings) — see leave-guard fact.
- Verify-first / do-not-act: report findings; wait for explicit go-ahead before editing code or live data. Before writing specs/plans: check gaps, duplicates, redundancy, and breaking risks. "Not working" / guard in place?: verify browser path (source → built `public/` → real interaction) and rule out missing save (open → Update quote; delivered → saves on change) before calling it a bug. After mid/big changes (incl. peels): `/gap-check` (`.cursor/skills/gap-check`, invocation-only); fix gaps/thin spots before starting the next peel. Never write "Measured" into a spec from a search that returned nothing: prove the command can hit a known case first (PowerShell quoting turns a failed grep into false "no matches"; "no peel renders `.field`" was wrong, there are 11).
- Agent rails (ADW mapped, not a factory): (1) Outer loop — after go-ahead edits, run `npm test` / project guards; feed failures back (same turn or next subagent with plan + error log — no immortal thread); human/`/gap-check` only after green, or when tests cannot see the seam (then CDP on `pg:dev` per gap-check / browser-evidence). Typecheck alone is not enough for load-bearing merge/cost/UI claims. (2) Route depth by kind — chore thin/fast; bug + systematic-debugging; feature/peel/merge/costing plan-first + stronger depth. (3) Sandbox by risk — shop verify always on `pg:dev` `:3999` codes `test` / `admintest` (never live); do not push `main` — that ships the live shop; GitHub Actions check name is `verify` (`.github/workflows/verify.yml` runs `npm run verify`); git worktree for parallel/destructive, not a clone per chore. Never junction `node_modules` into a worktree; a recursive delete of the link itself is refused, and deleting the directory around it is the tested-safe form; the junction mechanism is unproven, so do not restate it as fact — `file-safety.mdc` has the experiments. Verification must not mutate the tree. Detail: `.cursor/rules/agent-rails.mdc`.
- Domain module gap audits: first pass vs current call sites/use-case; second across shop tabs/scenarios (Products, Materials, Calculator, Quotation, Customers, Production, Calendar, rate slots, order form); check prebuild exact-name import collisions with client helpers; do not stop at happy-path Products-tab API shape.
- Widen content panels so dense tables (e.g. Customers actions) fit without horizontal scrollbars.
- When presenting options, include your recommendation in the same question; justify against thinner leftovers and shipped tab patterns worth mirroring.
- Shop chrome: History section paths (A done; Order form from unlocked shop clears `/{section}` → `/`; public-mode popstate must not rewrite to last tab; re-unlock restores in-memory path); Orbyn soft-C shell (done); hide sidebar/header until access unlocks; hard-C peels Customers→Quotation done (blob keeps preview/canvas/leave-guard/DnD/modals); skip hash routes. Before extracting chrome the shell will reshape, check OrbynAdmin for shell/UI only — do not rebase shop logic onto its mock data. Peel pattern is project-wide for every hard-C section: view-model snapshot + React dumb UI under soft-C (blob owns intents/effects) — not a full vanilla `view/` of all tabs before the shell. Theme customizer (header sheet) is device-local via localStorage — never `app_state` or the server. Defaults: Auto, Neutral, radius 0.65, Geist, Floating sidebar, Icon collapse, Full width.
- Prefer `/sync-docs-then-commit` (user-level skill at `~/.cursor/skills/sync-docs-then-commit`, not a project skill) as default commit path; `/commit` only for code-only when docs already correct. Explicit "sync but don't commit" / "no commit" → sync docs only, no git commit. If the user commits themselves, sync docs only — no second commit. Update `AGENTS.md`/specs in the same commit as the behavior change they describe, not at the end (it went 13 commits stale).

## Learned Workspace Facts

- Dual unlock (same workspace): `KMLABS_ACCESS_CODE` → `kmlabs`; `EDDYB_ACCESS_CODE` → `eddyb` (superset). Calculator nest: `/calculator` (3D), `/calculator/cricut`, `/calculator/laser` (blanks, EddyB only). KMLabs sees Calculator + 3D only; deep links clamp to `/calculator`. Modules: `lib/access-role.mjs` / `lib/calculator-access.mjs` + bridge role/kind helpers. PGlite sandbox sets those codes to `test` (`kmlabs`) and `admintest` (`eddyb`); `admintest` is the sandbox value of `EDDYB_ACCESS_CODE`, not a third secret.
- Product/calculator pricing: markup on cost via `targetMarkupPct` (not margin on price; ~55% margin ≈ ~122% markup); manufacturing cost breakdown separates electricity from machine time and surfaces filament + electricity peso totals for cash reserve.
- Quotation lines: catalog-only product pickers (alphabetical + search; no Custom item); discounts per-piece vs total-qty (`discountScope`); choosing a rate slot previews prices (Customers totals need Update Quote); Product Other costs are rate-slot-scoped (no cross-slot bleed); renames may propagate on Update without copying slot-specific rows.
- Quotation leave guard: `beforeunload` when `quoteDraftIsDirty` (blank new draft exempt; else draft ≠ saved record); generic browser dialog, custom leave text impossible; `current` stays device-local until Save / Update quote. Same dialog covers rate slots.
- Completed customers mute in the list; Customers Social icon-only (narrow); calendar completed stay visible muted/strikethrough; production does not hide completed by default. Production schedule dates are per color-set/item (not whole-quote); check stamps Started + that item's calendar date; uncheck clears that item's date.
- Filament library net mass entered in kg (runtime conversion; grams remain stored). New catalog products default `laborCost` to 20; do not rewrite existing; warn when labor is 0.
- `.superpowers/` is gitignored scratch (incl. SDD artifacts); do not re-track. Spent one-shot scripts are kept in `scripts/one-shot/` (with a README row each) rather than deleted, and stay committed as the only record of how a module was produced — never wire them into the build, the test suite or an npm script.
- Quote payments: `payments[]` `{id,amount,date}` + DP due display-only at half of goods (pesos, muted/read-only; compact ~status-select width, not full bleed; save clears any pin); payment amount+date reuse `.status-row` tracks (same widths as Order status / date); money fields use `.ctl.money` with ₱; `payStatus` from paid vs due/total, threshold-based only — a payment above the DP due is **intentional** (customer paid for the items they had, then added more, so an order can read `Pending` with money already in); never compare paid to DP for equality, never flag over-DP as a defect; status shortcuts append shortfall only; reversing status does not delete payments; a backfilled ladder step takes the nearest already-stamped later step's day, not today, so `DP paid` cannot land after `Fully Paid` (payment, delivery and production alike); `showPayments` defaults on (preview fee-group with minus, balance last). Amount fields: empty + muted placeholder while typing; zeros survive normalize on sync; skip mid-type rebuild while amount/date focused. Legacy quotes without a `payments` key keep status-only balance. Customers monthly buckets by `paymentMonthDay` — first payment milestone, `DP paid` else `Fully Paid`, because Fully Paid is downstream so a legacy row without a DP stamp is settled work, not unassigned; "No DP date" means no payment milestone at all; month picker compact beside title; mirrors four lifetime metrics; full-book (ignores Hide completed).
- Completed quotes cannot be repaired by a state write: `mergeQuoteRecords` re-imposes the stored record, so a payload patch through `migrations/*.sql` is the only route. On the PGlite path migrations run at startup and `loadSeed` then overwrites `payload`, so a migration is invisible on `pg:dev` until the seed itself contains it — apply it with `scripts/migrate-seed.mjs` (keeps a `.before`; `test-data/` is gitignored, so that copy is the only undo) and restart `pg:dev`/`npm run pg:fresh`, since the running server holds the seed in memory. `db:copy` copies production, so running it before `npm run migrate` snapshots pre-migration data.
- Windows/PowerShell file writes: `>` and `Out-File` write UTF-16 (the BOM breaks later `JSON.parse`); `Copy-Item` restore of a tracked file flips LF→CRLF (once duplicated a `</div>`). Write with `Write`/`StrReplace`, or Node `fs.writeFileSync(path, data, 'utf8')`; never restore a tracked file via `Copy-Item`.
- Shop CSS cascade (changed 2026-12-05): the shop sheet is injected at the `%%APP_CSS%%` marker in `styles/shadcn.css` and written to `app/globals.css` inside **`@layer components`** by `scripts/prebuild.mjs`; `webapp/index.html` stays a plain `<style>` block. Tailwind v4 declares `theme, base, components, utilities`, so shop rules beat preflight and lose to utilities — **layer order, not specificity, decides**. Therefore: do NOT add `!` escapes to beat the shop sheet (a plain utility already wins); to make a shop rule beat a utility, put it in `@layer utilities` in `styles/shadcn.css` (see the dense `.litem .field label` / `.prod-extras .field label` 11px overrides). The shell's theme tokens (`:root`, `.dark`) live in `@layer base` in `styles/shadcn.css` so the shop's `@media print` dark override can still win; leaving them unlayered silently broke printing from dark mode. `--text-base` and `--text-lg` are both 16px; `text-md` exists (14px, mapped in `@theme inline` with `@source inline("text-md")` so it emits before any component uses it). `e2e/cascade.spec.mjs` pins all of this by computed style. Scope shared CSS to classes/structure, never a single element id — React peels use `#…React` ids. `lib/quote-renderer.mjs` reads `--font-sans` for the canvas (`resetFontCache()` clears the cached family).
- Shop client: `type="module"` unbundled `shop-model.mjs` / `dom.mjs` / `section-path.mjs` / `presentation-state.mjs` / flat `lib/domain-*.mjs` / `lib/sync.mjs` / `lib/view-customers.mjs` / `lib/view-production.mjs` / `lib/view-materials.mjs` / `lib/view-products.mjs` / `lib/view-calculator.mjs` / `lib/view-calendar.mjs` / `lib/view-quotation.mjs` / `lib/quote-renderer.mjs` (`createQuoteRenderer` — buyer HTML+canvas; blob keeps thin wrappers / `wireQuote` / PDF) (prebuild → `public/`; every export auto-imported by exact name — watch binding collisions, e.g. `findCatalogProduct` vs order-form helper). Product-array mutators mutate in place (do not rebind the parameter); catalog lookup export is `findCatalogProduct`. New servable module → `PREBUILD_MODULES` in `scripts/prebuild.mjs` only (`PREBUILD_INPUTS` derived; both watchers import it — a second hand-kept watch list silently 404s every page); after a `PREBUILD_MODULES` add, `npm run pg:sync` once if `pg:dev` was already up. Domain modules peel inject-state mutators (costing stays in shop-model); sync persist is `commit(mutate?)` via `createSync(deps)` in `lib/sync.mjs`; Stage A section URLs live with Playwright path smoke; React peels must locally override global shop `th,td` padding/font that zero horizontal cell padding, and Quotation must reuse vanilla row classes (`.payment-row` / `.special-row` / `.litem-nums` / `.buyer-row` / `.status-row`) instead of `w-full` flex that stacks fields; quote toolbar is a direct `.quote-layout` child (`#quotationToolbarHost`) so subgrid puts preview-actions above `#qPreview` and rate-slot `margin-left:auto` on the right; Colors/Print text heads are full-width `.line-colors-toggle` buttons with colorway chip summaries (not "N of N set"); quote lines show a Print text fold (preset + textarea per part) when the catalog product has Print text enabled; a collapsed line's `.litem-peek` repeats those color chips and the print-text summary, and opening the line hides the peek; shop remove/delete controls use Button `variant="destructive"`; next: optional Inventory / #9 bundle (`docs/ui-ux-and-architecture-plan.md`). Materials is the filament library (spool price, weight, colors) — not shelf stock. Inventory stays a future Orbyn-style stock module and does not replace Materials. Peel typography: use the shared `cardHeadClass` / `fieldLabelClass` from `quotation-panel.tsx`.

<!-- skip: done/history — do not reread every turn -->
- Done: Phase 2 steps 1–7a + #8 quote renderer (`createQuoteRenderer`), Orbyn soft-C, hard-C Customers → Quotation peels (view-model + React `CustomersPanel`/`ProductionPanel`/`MaterialsPanel`/`ProductsPanel`/`CalculatorPanel`/`CalendarPanel`/`QuotationPanel`, bridge view channel; Customers demand/cost modals and the Materials color modal stay blob-owned; Products peel-as-today with no Storefront/nested routes; Calculator rate header/sticky stay blob; Calendar DnD + peek modal stay blob; Quotation `#qPreview`/canvas/line-color/leave-guard stay blob; Stage A Order form path clear).
