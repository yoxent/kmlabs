<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

Docs root: `.` (`docs/`, `README.md`, `AGENTS.md`; no separate docs checkout).
Notion hub = accepted decisions, not a git docs root.
Advisory stance: `.cursor/rules/advisor.mdc` owns it (relationship labels, evidence tags, "first sentence is the flaw or the answer", holding a challenged claim until new facts); account-level copy is source of truth.
Component/state conventions: `docs/react-and-agent-guidelines.md` (§3 peel, §4 state/effects). Engineering only — product/costing decisions stay in Notion.

## Product spec

Costing/catalog accepted decisions live in Notion, not git: [KMLabs — 3D Printing Costing & Product Catalog](https://app.notion.com/p/41cb3d478d4f815ea6cadaa6f0f7e9b9).

Read that hub before changing costing, products, or quotations. Child pages separate current practice from proposals. Not accepted until the hub marks it built.

## Never test against the live shop

`.env.local` → real database. `npm run dev` writes real orders; `app_state` is one JSONB row with no history — bad writes cannot be undone.

Destructive work (merge rules, save paths, migrations) on a copy: `npm run db:copy` then `npm run pg:dev` (PGlite :3999, code `test`). PGlite starts at revision 0 with no orders — **real orders mean it found `.env.local` (production).**

`.cursor/hooks/` holds four shell guards (live DB, file rewrite, destructive git, junction delete). Cursor: `.cursor/hooks.json` → `cursor-guards.mjs`; agents that never read that file: `freebuff-guards.mjs`. Both import `guard-host.mjs` → `guard-runner.mjs` (per-judge deadline + startup budget). `npm run guard:test` covers eight files. Detail in `README.md`.

## Verify, do not recall

Reading implementing code is not watching it run. Load-bearing claims ("cannot overwrite", "old figure survives") → run and paste output. Else do not spend the tokens.

**Has this check ever been seen to fail?** One that never has has not been shown to work. Break the thing deliberately and watch the test go red before trusting it.

## The browser suite is the owner's to run

An agent does not run `npx playwright test` or `npm run e2e:quotation`. Hand over the command; owner pastes red/green. Write what the test should show, not that a run passed. Unit/typecheck still yours.

Hand-over: per-test timeout 60s in `playwright.config.mjs` (fixture waits 30s for `window.KM`; Playwright's 30s default expires a cold `.pglite-e2e` mid-setup). `npm run e2e -- <port> <spec…>` (`scripts/e2e.mjs`): free port from 4010 if omitted; any `e2e/<name>.spec.mjs`; flags last; `--dry` prints only. Defaults to `e2e/fixtures/catalogue.json`; refuses a busy port (`reuseExistingServer` would reuse wrong code); restores `test-data/shop-copy.json` into `.pglite-e2e/test-data/` after. Keeps `test-results/` + `playwright-report/` on failure; clears on next pass. Bare form: `KMLABS_E2E_SEED="e2e/fixtures/catalogue.json" KMLABS_E2E_PORT=<free> npx playwright test <specs> --project=desktop --reporter=list`. CI job: `npm run e2e:quotation` → `scripts/e2e.mjs --quotation` (forces catalogue; list in `e2e/quotation-job.mjs`). `.pglite-e2e` is fixed — concurrent runs need a worktree (never junction `node_modules`); port alone does not separate the copy.

## Database migrations

`npm run migrate` applies pending `migrations/*.sql` into `schema_migrations` (idempotent by name; also in `npm run build` on Vercel). Shell hook refuses unless `KMLABS_LIVE=1` is in the command. Reads `.env.local` → **writes the live database** — only such command in the dev set. Prefer over `node scripts/migrate.mjs` (skips `.env.local`). No `POSTGRES_URL` → PGlite applies every migration at startup (`pg:dev`; `db:copy` only copies `app_state`). With `POSTGRES_URL`, schema is only as current as the last migrate.

## Access model

`KMLABS_ACCESS_CODE` gates every shop read/write (required even when `EDDYB_ACCESS_CODE` is set). Optional `EDDYB_ACCESS_CODE` → `role=eddyb`; KMLabs alone → `role=kmlabs`. Same `app_state`; role on `auth_sessions` / `GET`/`POST /api/session`. Exception: public order form may append one pending quote.

`POST /api/session` → HttpOnly `SameSite=Strict` cookie (not in page JS; end session by deleting its `auth_sessions` row). Default 12h; Trust this device → 30d. Wrong codes count in `auth_attempts` per address; a correct code of either kind never does; blocked address can still unlock with the code. Matching non-empty secrets → unlock as `eddyb`.

Calculator nest: `/calculator` (3D), `/calculator/cricut`, `/calculator/laser`. `kmlabs` sees Calculator + 3D only; Cricut/Laser deep links clamp to `/calculator`. `eddyb` sees all three (Cricut/Laser placeholders). `calculatorKind` is client path state, not `app_state`.

## Shared data and concurrent edits

One `app_state` JSONB row; every save is a **full-state write**. Protection: `writeState` (`lib/state.ts`) + `merge*` (`lib/shop-model.mjs`). Core merge list + known gap: `docs/deferred-edit-conflicts.md`. Quote-cost rules below are only here.

**Optimistic concurrency.** `baseRevision` on writes; moved revision → `409`; client re-fetches, merges its records, retries once. This device's refused write stays: products/inputs it changed since last pull overlay the reply (untouched entries stay the reply's — dirty page does not pull); a quote both hold keeps the later `savedAt` (unsaved local stamp means the reply's copy wins). Re-sending the reply's older copy dropped a payment row and a filing on retry. Proofs: `e2e/payments-ledger.spec.mjs`, `e2e/category-chips.spec.mjs`, `e2e/calculator-input-conflict.spec.mjs` (unconditional `inputs` restore).

**A behind page must not destroy data.** Merge; do not trust the payload:

- products: keep unmentioned unless tombstoned (`mergeProducts` + `mergeTombstones`). `deletedProductIds` **server-owned** — discard client copy; rebuild as stored ∪ this request's deletions
- quotes: completed locked — stored record re-imposed (`mergeQuoteRecords`); delete order is the only removal path
- scalars/libraries: unknown keys kept (`mergeSharedInputs`); filaments/printers: sent list wins (deletes stick) — dirty-409 retry re-adds unread rows (`keepUnreadLibraryRows` / `noteLibraryRead`); a read-and-deleted row stays deleted (stale-A can resurrect a B delete: `docs/deferred-edit-conflicts.md`); assembly offsets backfilled (`mergeSharedAssembly`)
- Show on order form: only from the value the page read (`mergeShowInOrderForm`)
- costs: re-impose `costSnapshot`/`costHistory` when incoming line has none (`mergeQuoteCostSnapshots`); match by quote `number` or product+qty when ids differ
- status milestone dates: keep stamps the write omits (`mergeStatusDates`); first day a non-Pending status was reached, calendar can override. Open: four status dropdowns + date boxes, save via **Update quote**. Completed: refuse (`completedOrderBlocksEdit`; UI disabled). Empty clear cannot erase. Calendar refuses completed too (`applyDeliveryDate`)
- rate sets only grow (`mergeRateSets`); text presets: write list wins, else stored survives (`mergeTextPresets`) — stale device can resurrect a removed phrase; accepted 2026-12-07, no tombstone
- inventory (`state.inventory = { warnGrams, movements[], skipped[] }`): append-only, **union by id** (`mergeInventory`); stock never derived by diffing `completedPrints` — a movement exists only from an intent (Receive, Adjust, Production tick, `Done`). Integer `deltaGrams` per movement. 409 retry: carry own Receive/Adjust; keep tick↔movement pairs (`carryUnsentInventory`, `keepUnreversedTicks`); lost clicks reported (`lost`, toasted), never silently dropped. Cross-check: `ledgerDisagreements` (`tests/inventory-builder-parity.test.mjs`). `warnGrams` last-write-wins. Pairing + open race: `docs/deferred-edit-conflicts.md` ("Inventory ledger")

**Quote cost is written once.** `quoteLineCost` prefers capture over live rates; recost only when that quote picks a saved rate set. Seams: `quoteLineCost`, `mergeQuoteCostSnapshots`, `mergeRateSets`. Spec: `docs/superpowers/specs/2026-11-28-quote-cost-snapshot-design.md`.

Deleted-product lines cost from kept production text (e.g. `"Case PLA 100g · 60min"`) — material + machine time only, a **floor**. `quoteProfitSummary` keeps `recovered` / `live` / `uncosted` separate. Test quotes (`isTest`) are never money: `quotesForCustomerBook` and `quoteProfitSummary` both drop them.

**Known gap:** within one record, shared scalars still last-write-wins (except Show on order form). See `docs/deferred-edit-conflicts.md`.

**Presence is a warning, not a lock** (`app/api/presence`, `lib/edit-claim.mjs`; refresh 15s, expire 60s). Do not block without stale-lock release.

**Polling.** Stamp every 3s while visible; full pull only when revision moved; skip when `pullIsSafe` (unsaved work on this device).

## Learned User Preferences

- Prefer in-app modals over browser `prompt`/`confirm`/`alert` for rename and similar flows.
- Prune named plans/architecture/specs (explicit target); distill for rules/skills/AGENTS; user-level sources win; meaning over tokens; done/history at bottom under a skip note.
- Do not auto-assign rate slots onto existing live quotes.
- Prefer real labels over placeholder-as-label (Contact, Address, access gate); keep deliberate empty+muted money placeholders. Prefer tooltips/compact hints over inline copy that shifts quotation line layouts.
- Quotation lines: unit price read-only from the quote's rate slot (charge via discount, per-piece or total qty); title-case buyer name on Save/Update. Unsaved quotation: plain-language `beforeunload` (quotation-only) — see leave-guard fact.
- Verify-first / do-not-act: report findings; wait for explicit go-ahead before editing code or live data. Before specs/plans: check gaps, duplicates, redundancy, breaking risks. "Not working"?: verify source → `public/` → real interaction; rule out missing save (open → Update quote; delivered → saves on change) before calling it a bug. `/gap-check` (invocation-only) after decisions, before code, and after mid/big changes; fix gaps before the next step. Never write "Measured" from a search that returned nothing — prove the command hits a known case first (PowerShell quoting). New e2e: `npm run e2e`, break deliberately, watch red before trust. Bugs outside the task → `docs/bugs/<date>-<slug>.md`. "User discretion" edges → record as gap, do not address now.
- Agent rails: after go-ahead, `npm test` / project guards; feed failures back; human/`/gap-check` only after green (or CDP on `pg:dev` when tests cannot see the seam). Typecheck alone is not enough for merge/cost/UI claims. Depth by kind (chore thin; bug + systematic-debugging; feature/peel/merge/costing plan-first). Sandbox: owner runs browser specs (paste summary + failing block); shop verify on `pg:dev` :3999 codes `test`/`admintest`; never push `main`; CI check `verify`; worktree for parallel/destructive; never junction `node_modules`. Detail: `.cursor/rules/agent-rails.mdc`.
- Domain module gap audits: call sites/use-case first; then all shop tabs/scenarios; check prebuild exact-name import collisions; do not stop at happy-path Products API shape.
- Widen content panels so dense tables fit without horizontal scrollbars.
- **Any decision I have to answer comes with your recommendation and the reason, in the same message.** Name the option you would take and why beside the choices — never a bare menu. If even, say so and name the deciding fact. If guessing, name what would change it. UI/section options: also justify against thinner leftovers and shipped tab patterns.
- Shop chrome: History paths (A done; Order form from unlocked shop clears `/{section}` → `/`; public popstate must not rewrite to last tab; re-unlock restores in-memory path); Orbyn soft-C shell done; hide sidebar/header until unlock; hard-C peels Orders→Quotation done (blob keeps preview/canvas/leave-guard/DnD/modals); skip hash routes. Former Customers section is now `orders` (`/orders`, `ordersView`/`OrdersPanel`/`lib/view-orders.mjs`); `cust*`/`.cust-*`/`customerBookByDpMonth` keep names; stored `customers` tab id is a live section again (directory moved 2026-12-07). Before reshaping chrome, check OrbynAdmin for shell/UI only — do not rebase shop logic onto its mocks. Peel pattern project-wide: view-model snapshot + React dumb UI under soft-C (blob owns intents/effects). Theme customizer is device-local localStorage — never `app_state`. Defaults: Auto, Neutral, radius 0.65, Geist, Floating sidebar, Icon collapse, Full width.
- Prefer `/sync-docs-then-commit` (user-level skill) as default commit path; `/commit` only for code-only when docs already correct. Explicit "sync but don't commit" / "no commit" → sync docs only. User commits themselves → sync docs only, no second commit. Update `AGENTS.md`/specs in the same commit as the behavior change.
- Queued prompts can repeat finished work — check tree/history first; reopen only when something changed or the ask differs.

## Learned Workspace Facts

- Dual unlock: see Access model. PGlite sandbox codes `test` (`kmlabs`) / `admintest` (`eddyb` — sandbox value of `EDDYB_ACCESS_CODE`, not a third secret). Modules: `lib/access-role.mjs` / `lib/calculator-access.mjs` + bridge helpers.
- Pricing: markup on cost via `targetMarkupPct` (not margin on price; ~55% margin ≈ ~122% markup); manufacturing breakdown separates electricity from machine time; surfaces filament + electricity peso totals for cash reserve.
- Quotation lines: catalog-only pickers (alphabetical + search; no Custom item); `discountScope` per-piece vs total-qty; rate slot previews prices (Orders totals need Update Quote); Product Other costs are rate-slot-scoped; renames may propagate on Update without copying slot-specific rows. Buyer card: one `CustomerPicker` (`#qCustomerSearchReact` over `customerPicks` from `customerGroups` — filed by `customerId`, unfiled `name:<normalized>`, plus draft's own row pre-save); **no typed name** — create only via Customers → Add Customer (`newCustomerId` once, in `customers.addCustomer`). Pick writes `customerId`+`buyer` and loads contact/address/handles when the customer has them (never blanks typed work). Search haystack: `customerSearchText` / `customer-search.mjs` (`customerSearchTerm`, `customerTextMatches`) shared with directory — pins in `tests/view-quotation.test.mjs`, `tests/hard-c-customers.test.mjs`. Stale contact/address: `data-customer-hint` + **Update to latest** (title on the button); completed locked; no live mirroring. `normalizeQuote` must name `customerId`; `quotationSetField("customerId", …)` accepts minted id or `""` only. Contact suggestions: `contactSuggestions` from `quotesForCustomerBook` (no test quotes). Spec: `e2e/customer-pick.spec.mjs` (in CI job). The seventeen shop browser specs are outside `npm test` — `e2e/toolbar-save.spec.mjs`, `e2e/customers-mode.spec.mjs`, `e2e/customer-card.spec.mjs` (rename; pick loads contact/address/handles — open Client fold before `#qContactReact`; hint `title` on Update button; poll aliases after Merge), `e2e/customers-filter-empty.spec.mjs`, `e2e/customers-sort.spec.mjs`, `e2e/customer-pick.spec.mjs`, `e2e/line-edit.spec.mjs`, `e2e/payments-ledger.spec.mjs`, `e2e/saved-picker.spec.mjs`, `e2e/delivered-status-correction.spec.mjs`, `e2e/category-chips.spec.mjs`, `e2e/calculator-input-conflict.spec.mjs`, `e2e/stale-page-conflict.spec.mjs`, `e2e/inventory.spec.mjs`, `e2e/quote-color-guard.spec.mjs`, `e2e/product-rename.spec.mjs` (two-part seed; scope Products/Calendar peels — `docs/bugs/2026-12-08-products-peel-duplicate-ids.md`), `e2e/commercial-freeze.spec.mjs` — and `npm run e2e:quotation` runs all seventeen (thirty-eight tests) through `scripts/e2e.mjs --quotation` (forces catalogue). Per-worktree `KMLABS_E2E_PORT` (see browser-suite section).
- **Customers is its own section.** `/customers` (All) + `/customers/new` (Add); both roles. Enumerate: `SHOP_SECTIONS`/`CUSTOMER_VIEWS`/`pathForCustomers`, `TABS`/`#panel-customers`, `SHOP_NAV`/`CUSTOMER_NAV_CHILDREN`, `CustomersNavItem`, route `app/(shop)/customers/[[...view]]`, panels under `data-customers-react`. View mode is client path state, never stored. Directory: `lib/view-customers.mjs` from `customerGroups`; own search `ui.custDirSearch` and sort `ui.custDirSort` (Balance/Last activity; raw cents + `savedAt`). Row: `valueLabel` / `balanceLabel` (dash when nothing owed) / `activityLabel`; filed id only on `title`+`data-customer-id` (not cell text); unfiled wears `by name`. Row → `customers.showCustomer` filters Orders (`customerFilter` on snapshot; **Show all quotes**). No completed filter on directory. **File/Unfile/Merge** via `state.customerAliases` (`fileCustomerByName`/`unfileCustomer`/`mergeCustomers`; write-list-wins prune; no quote rewrite; Merge pins target name). **Add Customer** only mint path; `findCustomerMatch` warns on number/name (filed preferred; number wins between filed); Open newest open-or-closed / Add anyway / Add as customer for unfiled. **Rename** → `state.customerNames` + open quotes' buyer; map wins over newest quote name; prune ids with no quotes. Vanilla directory mirrors snapshot + sort headers (`customers.sortBy` / `syncSortHeaders`). Specs: `e2e/customers-mode.spec.mjs`, `e2e/customers-filter-empty.spec.mjs`, `e2e/customers-sort.spec.mjs`, `e2e/customer-card.spec.mjs` (all in `e2e:quotation`).
- Quotation leave guard: `beforeunload` when `quoteDraftIsDirty` (blank new draft exempt); `current` device-local until Save/Update. Same dialog covers rate slots.
- Quotation print guard: button refuses blank print-enabled parts (`quotePrintTextGaps`; per line; `requirePrintTexts`). `KM.quotation.save`/`KM.orders.save` skip it; nothing server-side. Tests: `tests/quote-print-guard.test.mjs`; no browser spec yet.
- Product rename labels: catalog is name of record via `lineProductLabel` — no stored `line.name` rewrite on rename (409 safety). Name edit also `renderQuote`/`renderCalendar`. Production's local `productLabel`/"Unlisted product" stays (sort sentinel). Spec: `e2e/product-rename.spec.mjs` (in `e2e:quotation`).
- Measured draw + kWh: printer `avgWatts` → `printerDrawWatts` (else nameplate `watts`); electricity = energy × `inputs.kwh`; product shows `[data-product-energy]`; rate sets carry `avgWatts`. Spec/tests: `docs/superpowers/specs/2026-12-08-measured-draw-and-kwh.md`, `tests/measured-draw.test.mjs`.
- Weekly ads ledger: `state.adWeeks`; month from week start (`adsByMonth`); `mergeAdWeeks` keeps unread weeks; Calculator Ads card only; never a rate. Month chip also sales + `adsSharePct` via `quoteSalesByDpMonth`. Spec/tests: `docs/superpowers/specs/2026-12-08-weekly-ads-ledger.md`, `tests/domain-ads.test.mjs`, `tests/view-calculator.test.mjs`. Not built: ads on Orders.
- Quote stock strip: `stockPreflight` → `snap.stockWarn` + Open Inventory; Save never blocked. `stockWarnGrams` shared with `noteLowStock`. Tests: `tests/quote-stock-preflight.test.mjs`.
- Start-by callout: after save, `latestStartFor` excluding this quote's load; Open Calendar. No delivery / empty answer → nothing.
- Print fold summary: `linePrintFoldSummary` (preset words; custom → fee; blank flagged → `Needs text · …`). `linePrintShown` stays Production's words-only reader.
- Print text helper: Products switch copy only; `isPrintText` unchanged.
- Zero-fee hint: dismissible under fee fold when packing/rush/shipping all ₱0; `localStorage["kmlabs-fee-hint-<id>"]`; derived in view, never stored.
- Commercial freeze: `quoteSentFrozen` / `sentQuoteBlocksEdit` — frozen writers (lines/colors/print/rate/buyer); fulfillment stays writable; Pending asks confirm. Client-side. Tests: `tests/commercial-freeze.test.mjs`; `e2e/commercial-freeze.spec.mjs` (in job).
- Delivered confirm: open prints or Production not Done → `openConfirm` (never a block). Calendar chip done-ness by kind (`calendarChipDone` / `calendarSummaryHtml`).
- Custom print fee: on `printTexts` row (`customFee`); default ₱15; `normalizeQuotePrintFees` on save; in goods via `quoteCustomPrintTotal` / Custom print `feeGroup`. Tests: `tests/custom-print-fee.test.mjs`.
- Quotation color guard: button refuses unpicked colorable parts (`quoteColorGaps` / `requireColors`); out-of-stock colors demand nothing. `KM.*.save` skip it. One-part write: `setOnlyPartColor`. Specs: `e2e/quote-color-guard.spec.mjs` (in job), `e2e/one-part-color-sync.spec.mjs` (outside). Always `colorTheLine`/`ensurePalette` before button Save when a palette is required. Bug: `docs/bugs/2026-12-06-filament-library-overwrite.md`.
- Completed customers mute in list; Orders Social icon-only (narrow); calendar completed muted/strikethrough; production does not hide completed by default. Production dates per color-set; check stamps Started + date; uncheck clears. `setProductionFold` no-ops when report matches (open `<details>` fire `toggle` on create — pin `tests/hard-c-production.test.mjs`).
- Filament net mass entered in kg (grams stored). New products default `laborCost` 20; do not rewrite existing; warn when labor is 0.
- `.superpowers/` gitignored — do not re-track. Spent one-shots stay in `scripts/one-shot/` (README row each); never wire into build/test/npm scripts.
- Quote payments: `payments[]` `{id,amount,date}`; DP due display-only at half goods; `payStatus` threshold-only (over-DP intentional); never equate paid to DP; backfilled ladder takes nearest later stamp, not today; `showPayments` default on; mirror `#qPaymentList` from draft before save read. Orders months by `paymentMonthDay` (first payment milestone). Legacy without `payments` keep status-only balance.
- Completed quotes: only `migrations/*.sql` can repair (`mergeQuoteRecords` re-imposes). PGlite: seed overwrite hides migrations until `scripts/migrate-seed.mjs` + restart; `db:copy` before migrate snapshots pre-migration data.
- Windows: never `>`/`Out-File` (UTF-16) or `Copy-Item` restore of tracked files (LF→CRLF); use Write/StrReplace or Node utf8. PS 5.1: no `&&` — use `;`. PGlite: `pg:dev`/`pg:restart`/`pg:kill`/`pg:list` (prefer over raw taskkill). After `PREBUILD_MODULES` add with `pg:dev` up → `npm run pg:sync`/`pg:restart`.
- Shop CSS: injected at `%%APP_CSS%%` into `app/globals.css` **`@layer components`** (`scripts/prebuild.mjs`). Tailwind v4 layer order decides — no `!` to beat shop sheet; beat a utility from `@layer utilities` in `styles/shadcn.css`. Theme tokens in `@layer base` so print dark override wins. Scope shared CSS to classes, never a sole element id (`#…React` for peels). Pin: `e2e/cascade.spec.mjs`.
- Shop client: unbundled `type="module"` libs under `lib/` (views, `domain-*`, `sync`, `quote-renderer`, …) → `public/` via prebuild; every export auto-imported by exact name (watch collisions). New servable module → `PREBUILD_MODULES` + `buildApp` block + `.gitignore` + `tests/client-modules.test.mjs`. Product mutators mutate in place; lookup export `findCatalogProduct`. Sync: `commit(mutate?)` via `createSync`. Peels: override shop `th,td` padding; tolerate older snapshots (default missing arrays); Quotation reuses vanilla row classes; toolbar is `.quote-layout` child `#quotationToolbarHost`. Categories: stored `state.categories` + product `categoryId`; pure `addCategory`/`renameCategory`/`removeCategory`; both `normalizeProduct` + `normalizeState` must name them; write-list-wins; case-folded names. Materials = filament library (not shelf stock). New section → `SHOP_SECTIONS` + `shop-nav` + `TABS` (dynamic `[section]` route). Peel typography: `cardHeadClass`/`fieldLabelClass`.
- Inventory: `/inventory` + `/inventory/history` (both roles); `lib/domain-inventory.mjs` / `lib/view-inventory.mjs` / peels. Integer grams; row after Receive/count; tick/untick consume/reverse; skip unexplained shortages; `Done` deducts new ticks; refuse completed; test quotes write no new consume. Low at `<= warnGrams` (default 250); Production Low/Out pill + mute-until-tomorrow dialog. Adjust sum box (`evaluateGramsSum`). Stock writes only via Production tick, Done, `applyStockForSave`. `printsAt` stamps ticks. Spec: `docs/superpowers/specs/2026-12-06-inventory-design.md`; `e2e/inventory.spec.mjs`. Nested sidebar e2e: `getByRole("button", { name, exact: true })` inside `[data-sidebar="sidebar"]`.

<!-- skip: done/history — do not reread every turn -->
- Vercel: `POSTGRES_URL` / `POSTGRES_URL_NON_POOLING` + both access codes **Production only**. No Supabase auth/packages/vars — sessions are the access-code cookie. Preview: no DB/code; `deployConfigErrors` allows missing env only when `VERCEL_ENV==="preview"`; pages 503 `not_configured`. `vercel.json` `git.deploymentEnabled`: only `main` deploys.
- Done: Phase 2 1–7a + #8 quote renderer; Orbyn soft-C; hard-C peels Orders→Quotation (blob keeps preview/canvas/leave-guard/DnD/modals; Materials color + demand/cost modals blob-owned); Stage A Order form path clear.
