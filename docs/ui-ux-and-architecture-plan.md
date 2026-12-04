# UI/UX + architecture plan (agent ledger)

**Default read = this file only.** History (done log + dated size snapshots): `docs/ui-ux-and-architecture-plan.history.md` — open **only** if verifying what already landed.

| | |
|---|---|
| Created | 2026-11-29 |
| Remeasure | 2026-12-02 `f3e9b4c` → `f5b4ec3` |
| Roadmap rev | **2026-12-03** |
| Status | P0–1 + P2 steps **1–8 done** + **soft-C done** + **hard-C 7 section peels done** + **typography/cascade done**; d3=unbundled; d5=**A→soft-C→hard-C**; **NEXT=nothing required; optional Inventory / #9** |
| Specs | `docs/superpowers/specs/2026-12-05-typography-cascade-design.md` (prior: quote-renderer, hard-C quotation) |
| Last plan | `docs/superpowers/plans/2026-12-05-typography-cascade.md` |
| History | `docs/ui-ux-and-architecture-plan.history.md` |

**NEXT:** nothing required — the original roadmap is complete. Remaining work is optional: **Inventory** (greenfield Orbyn-style stock module) and/or **#9 bundle** if module count ever hurts. Two pre-existing e2e gaps are recorded in the Open table below.

---

## Open

| # | Item | Notes |
|---|---|---|
| ~~7a~~ | ~~Rate-slot UI~~ | **Done 2026-12-03.** `lib/view-rate-slots.mjs` / `createRateSlotUi`. Spec/plan under `docs/superpowers/`. |
| ~~soft-C~~ | ~~Orbyn shell~~ | **Done 2026-12-03.** `(shop)` layout + sidebar/header; `ShopUI` once; `__kmlabsShop` bridge; `#tabbarShell` + vanilla `header.topbar` hidden. |
| ~~hard-C~~ | ~~7 section peels~~ | **Done 2026-12-03→04.** Customers → Production → Materials → Products → Calculator → Calendar → Quotation. Each: `lib/view-*.mjs` + `*Panel` + vanilla surface hidden when React active. |
| ~~8~~ | ~~Quote renderer~~ | **Done 2026-12-04.** `lib/quote-renderer.mjs` `createQuoteRenderer`; HTML `#qPreview` + canvas PNG; blob thin wrappers; content-model parity tests. |
| ~~type~~ | ~~Typography system + panel restyle~~ | **Done 2026-12-05.** Shop sheet into `@layer components`; 42 redundant `!` escapes removed (32 bare + 10 arbitrary-variant); weight/tracking named 1:1 (8 + 11 tokens, round-trip proved identical); `text-md` emitted; canvas reads `--font-sans`; `e2e/cascade.spec.mjs` pins all of it by computed style. Fixed two regressions the layering itself introduced → *Typography & cascade* below. |
| ~~pay~~ | ~~Payment ledger guard~~ | **Done 2026-12-04.** Migration 007 backfill; blur confirm (DP / total / over-total), on-focus revert, one-button when nothing to revert, balance line, Add payment disabled while blank or settled → *Payment ledger* below. |
| e2e | Sparse flows | Path+`setTab` smoke exists; quotation/customers smokes thin; broader flows sparse. **Known test debt, pre-existing and verified against `dc7f643`:** `e2e/layout.spec.mjs` 2 failures in "customers summary"; `e2e/smoke.spec.mjs -g "section URLs"` 5 failures asserting `#panel-{section}` is visible when the Products/Calculator vanilla surfaces are hidden by their peels. |
| 9 | Bundle | Optional; only if module count hurts. |

---

## Decisions (closed)

| # | Decision |
|---|---|
| 1 | Mobile: **(b)** 4 tabs + More (2026-11-29) |
| 2 | P0 ships alone: **yes** |
| 3 | Modules: **(a) unbundled** (esbuild=step9 optional) |
| 4 | Domain extract: **yes after step 5** (done) |
| 5 | URLs/shell: **A → soft-C → incremental peels** (A 2026-12-02; soft-C rev 2026-12-03). Skip B hashes. Skip “7 vanilla views before shell.” Orbyn=shell only. |

---

## Roadmap

| Stage | What | Status |
|---|---|---|
| A | History sync; same markup per `/{section}` | **done** |
| 7a | `view-rate-slots` / `createRateSlotUi` | **done** |
| soft-C | Orbyn React layout mounts blob | **done 2026-12-03** |
| hard-C | Peel one section at a time | **done 2026-12-04** — Customers → Quotation (seven section peels) |
| 8 | Quote renderer (`createQuoteRenderer`) | **done 2026-12-04** |
| Look | Chrome matches Orbyn shape (floating sidebar brand row, `h-16` header w/ Order form + theme) | chrome **done 2026-12-03**. Panel restyle **not separate** — folded into `type` (its 44 `!` overrides *are* the unrestyled panels) |

**Why soft-C:** vanilla `view-*`×7 then React under Orbyn = double tax. Soft-C = chrome early; peels when justified. Soft-C ≠ reimplement costing.

---

## Phase 2 extract table

| # | Step | Risk | Status |
|---|---|---|---|
| 1 | `lib/dom.mjs` | VL | done |
| 2 | Serve `shop-model` unbundled | L | done |
| 3 | `presentation-state.mjs` | L | done |
| 4 | `domain-*` (8 modules) | M | done |
| 5 | `commit(mutate?)` | M | done |
| 6 | `lib/sync.mjs` `createSync` | L | done |
| 7a | `view-rate-slots` Approach1 | M | **done 2026-12-03** |
| 7b | All-tabs vanilla `view/` before C | — | **dropped 2026-12-03** |
| 8 | One quote renderer | H | **done 2026-12-04** |
| 9 | Bundle | L | optional |

Do not reorder 1–3.

---

## Typography & cascade (done 2026-12-05)

Layered the shop sheet under `@layer components` (applied in `scripts/prebuild.mjs`,
so `webapp/index.html` stays a plain `<style>` block), removed the 42 `!` escapes
that layering made redundant (32 bare + 10 inside arbitrary variants), named every
font weight and letter-spacing value 1:1 (8 + 11 tokens; a round-trip expansion of
the vars proved no value moved), mapped `text-md` so the 14px body has a class, and
pointed the buyer canvas at `--font-sans`.

**Two regressions the layering itself introduced, caught in final review:**

1. **Printing from dark mode printed light text on a dark block.** The shop's
   `@media print { html.dark { … } }` override lost to the shell's `.dark` block,
   because unlayered beats layered regardless of specificity. The shell's theme
   tokens now live in `@layer base`, so the shop override wins again.
2. **Dense quote-line labels grew 11px → 12.5px.** `.litem .field label` and
   `.prod-extras .field label` intend `--text-xs`, but the peels put a `text-sm`
   utility on the same labels, and a utilities-layer class beats every
   component-layer rule. Those two rules moved into `@layer utilities` in
   `styles/shadcn.css`, where specificity decides again — no `!` needed.

Both are guarded by `e2e/cascade.spec.mjs` (7 tests, proven non-vacuous against the
broken cascade). That spec also pins each panel's computed heading metrics, the
order-form `.field label`, print flattening, and the `text-md` utility.

**Do not re-add `!` escapes to beat the shop sheet** — a plain utility already wins.
To make a shop rule beat a utility, put it in `@layer utilities`, not a specificity
trick; specificity cannot cross layers.

---

## Payment ledger (done 2026-12-04)

**`migrations/007_backfill_payment_ledger.sql`** gives every `Fully Paid` quote with
no `payments` key the two rows it would have had. Split B: row 1 = the DP actually
due (half the goods), row 2 = the rest of the grand total; both dated the `Fully Paid`
day. Two halves of the grand total were rejected — that overstates the DP whenever
fees exist and row 1 would stop matching the DP printed on the quote. `payStatus`,
status dates and prices untouched; `payments: []` left alone.

- SQL, not a state write: `mergeQuoteRecords` re-imposes any completed record, so `/api/state/write` silently drops these.
- **`pg:dev` caveat:** migrations run at startup, then `loadSeed` overwrites `payload`. A migration is invisible on `pg:dev` until the seed itself contains it — apply with `scripts/migrate-seed.mjs` (keeps a `.before`; `test-data/` is gitignored, so that copy is the only undo) and restart.
- Verified by `scripts/check-payment-backfill.mjs`: runs the SQL against the real payload in throwaway PGlite and compares every figure to the model. `scripts/audit-payment-rows.mjs` re-checks stored rows against the editor rules.
- On seed data: `No DP date` 5 → 2, November 12 → 15.

**Payment editor guard (done).** `paymentAmountCheck` asks on blur when a row is
neither the DP nor the full total — over-total outranks ambiguous, so one number
never raises two questions. Wording states the difference; it never calls the figure
wrong, because paying above the DP is ordinary (customer settled what they had, then
added items). Cancel reverts to the value captured **on focus** (typing overwrites
the stored amount, so blur has nothing left to restore); a row that was blank offers
one button. `canAddPayment` blocks a second row while the last is blank or the sum
already covers the total. Balance line beside the rows uses `quotePaymentSummary`.

- `[hidden]` on a `.btn` does nothing: `.btn{display:inline-flex}` beats the UA `display:none`. Id-scoped `#confirmCancel[hidden]` added beside the existing `#confirmAlt` rule.

---

## Not doing

- Full framework rewrite to acquire tests
- Per-tab script forwarders first (slices rate slots)
- oklch→flat hex
- Split formatters beyond `dom.mjs` list
- Type whole client closure
- CRDT/OT (`docs/deferred-edit-conflicts.md`)
- Rebase shop **logic** onto Orbyn mock API/data
- Hash routes (B)
- Gate soft-C on full vanilla `view/`
- Treat rate-dialog HTML as permanent chrome

---

## Architecture facts

- Rules in `shop-model.mjs` (portable: no `import`/`import.meta`/`process`/`require`); no `CostingService`
- `presentation-state.mjs` **does** import `shop-model` (prebuild → `./shop-model.mjs?v=`)
- Client = shell around model + presentation + domain + sync
- Notion *Architecture Principles* wrong: UI≠costing; hex palette regresses dark; `webapp/scripts/{tab}.js` = wrong shape; “CSS first” missed tokens+nav (both closed)

---

## Invariants (must not shift)

- `commit()` → 350ms debounce → `sendState`
- `kmlabs.sync.dirty`; `bootNeedsPush`; `rehomeTestQuoteNumbers`
- `esc()` semantics on `innerHTML` writes
- `merge*` + `writeState` order in `lib/state.ts`
- Completed orders read-only (statuses+milestone dates); `mergeQuoteRecords` re-imposes; fix dates via migration/`--apply`, not unlock
- `deletedQuoteIds` preserves completed
- Cost snapshots once: `captureLineCost`/`quoteLineCost`; quote costs at named rate slot
- `targetMarkupPct` = markup on cost
- Omitted status stamps survive; production dates per colour-set
- Customers monthly: `statusDates.payment["DP paid"]`; `#custMonthPick` (+`No DP date`)

---

## Traps

| Trap | Rule |
|---|---|
| Live DB | Never; `pg:dev` `:3999` code `test`. Real orders ⇒ found `.env.local` |
| Shop CSS layer | Sheet is in `@layer components` (prebuild). **Layer order beats specificity** — a plain utility already wins; never add `!` escapes. To beat a utility, move the rule into `@layer utilities` in `styles/shadcn.css`. Shell theme tokens sit in `@layer base` so the shop's print-dark override can win. Guard: `e2e/cascade.spec.mjs` |
| PREBUILD | One list: `PREBUILD_MODULES` in `scripts/prebuild.mjs`; `PREBUILD_INPUTS` derived; watchers import it. Local copy → silent module 404. Guard: `tests/prebuild-sources.test.mjs` |
| pg:dev edit | Watcher mirrors; check `↻`. Delete ⇒ `npm run pg:sync`. Cold: `pg:sync` + `buildApp()` |
| Cost snapshot flake | Pin `storedAt(...)`; wall-clock `at` flakes |
| `pieceShare`≡`productionPieceShare` | OK unify |
| `scaledMeasure`≠`scaledAssemblyTime` | Different bases — not a rename |
| Quote canvas/preview | Migrate `drawQuoteCanvas`+`renderQuotePreview` together |
| `mergeShowInOrderForm` / `mergeSharedAssembly` | Depend on version HWM — don’t tidy |
| `seedState` v3 vs migrate v4 | Harmless `bootNeedsPush`; don’t build on it |
| `rateIsDirty` | Compare working vs **stored** slot, not last keystroke |
| `syncFlushOnUnload` | Keep `baseRevision` **and** dirty flag |
| a11y measure | Accessible name, not `textContent` / `aria-hidden` tips |
| Rate-tab peel | Portal into the section under `#rateHeader` (`#materialsReactHost`). Mounting in `app-main` puts Update below the table |

---

## Verify / resume

1. This file only (not history); **nothing required next** — optional Inventory / #9 bundle
2. `npm test` — re-derive pass count (don't trust stale numbers)
3. After routing/shell: `npm run e2e -- e2e/smoke.spec.mjs -g "section URLs"`
4. Hook changes: `npm run guard:test` (was 10/10 @ 2026-12-02)
5. `inspect-script`×3 need `npm run db:copy` if no `test-data/shop-copy.json`

**Baseline hold:** **926** (verified 2026-12-05; was 925 canvas font → 923 → 922 type tokens → 919 escapes → 917 layering → 914 payment rules → … → 660 step3).

---

## Measure methods (2026-12-02)

| What | How |
|---|---|
| Lines | prebuild `<style>`/`<body>`/`<script>` slices |
| Fn count | `^  function` @2-space; `async function` separate |
| Fan-in | once/body to next 2-space fn; strip strings/comments. Bare `\besc\s*\(` over script ≠ fan-in (436) |
| Largest fn | to next 2-space `function`/`const`/`let`/`var` (not next named — `findMaterial` trap) |
| Contrast | computed `color`/`backgroundColor`→WCAG; accessible name |

---

## Tooling

`pg:dev` mirrors tree → `.pglite-dev` (`source-watch.mjs`); skips `.env.local`; never deletes. Copy alone insufficient — `buildApp()` regenerates CSS/JS/markup.
