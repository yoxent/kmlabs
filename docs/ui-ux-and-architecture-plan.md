# UI/UX + architecture plan (agent ledger)

**Default read = this file only.** History (done log + dated size snapshots): `docs/ui-ux-and-architecture-plan.history.md` — open **only** if verifying what already landed.

| | |
|---|---|
| Created | 2026-11-29 |
| Remeasure | 2026-12-02 `f3e9b4c` → `f5b4ec3` |
| Roadmap rev | **2026-12-03** |
| Status | P0–1 + P2 steps **1–8 done** + **soft-C done** + **hard-C 7 section peels done**; d3=unbundled; d5=**A→soft-C→hard-C**; **NEXT=typography/cascade, else optional Inventory / #9** |
| Specs | `docs/superpowers/specs/2026-12-04-quote-renderer-design.md` (prior: hard-C quotation) |
| Last plan | `docs/superpowers/plans/2026-12-04-quote-renderer.md` |
| History | `docs/ui-ux-and-architecture-plan.history.md` |

**NEXT:** **Typography & cascade** (see below) — one item covering the type tokens *and* the panel restyle, since the 44 `!` overrides are the unrestyled panels. Then optional **Inventory** (greenfield) and/or **#9 bundle** if module count hurts. Soft-C shell hosts the blob; seven section peels + quote renderer (#8) landed.

---

## Open

| # | Item | Notes |
|---|---|---|
| ~~7a~~ | ~~Rate-slot UI~~ | **Done 2026-12-03.** `lib/view-rate-slots.mjs` / `createRateSlotUi`. Spec/plan under `docs/superpowers/`. |
| ~~soft-C~~ | ~~Orbyn shell~~ | **Done 2026-12-03.** `(shop)` layout + sidebar/header; `ShopUI` once; `__kmlabsShop` bridge; `#tabbarShell` + vanilla `header.topbar` hidden. |
| ~~hard-C~~ | ~~7 section peels~~ | **Done 2026-12-03→04.** Customers → Production → Materials → Products → Calculator → Calendar → Quotation. Each: `lib/view-*.mjs` + `*Panel` + vanilla surface hidden when React active. |
| ~~8~~ | ~~Quote renderer~~ | **Done 2026-12-04.** `lib/quote-renderer.mjs` `createQuoteRenderer`; HTML `#qPreview` + canvas PNG; blob thin wrappers; content-model parity tests. |
| type | Typography system + panel restyle | **Open 2026-12-04.** One item, not two: the 44 `!` overrides *are* the unrestyled panels. Family + size guarded; weight (8 ad hoc) / tracking (11 ad hoc) not tokenized; no `text-md` utility; canvas PNG opts out of `--font-sans`. Scope ≈ ½ day → *Typography & cascade* below. |
| ~~pay~~ | ~~Payment ledger guard~~ | **Done 2026-12-04.** Migration 007 backfill; blur confirm (DP / total / over-total), on-focus revert, one-button when nothing to revert, balance line, Add payment disabled while blank or settled → *Payment ledger* below. |
| e2e | Sparse flows | Path+`setTab` smoke exists; quotation/customers smokes thin; broader flows sparse. |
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

## Typography & cascade (open, 2026-12-04)

Family and size are systems; weight and tracking are not. A font swap is one
line today but not *safe*. This item also owns the **panel restyle** — the 44 `!`
occurrences are what an unrestyled panel looks like when it fights the cascade, so
there is nothing to restyle separately once they are gone.

**Utilities do apply outside a `.field`.** The Quotation line count rendered 11px
from `text-xs` (measured), so this is scoped to `.field` descendants — not a
blanket failure. Do not "fix" a size that is already correct.

| Axis | State |
|---|---|
| Family | `--font-sans` on `<html>` (theme customizer, device-local `localStorage`); `webapp/index.html:69` is the sheet's only `font-family`; body / React peels / `#qPreview` all inherit it |
| Size | `--text-xs/sm/md/lg/xl` = 11 / 12.5 / 14 / 16 / 20px; `tests/ui-type-scale.test.mjs` rejects raw `px` except `0`, `0px`, 24 / 30 / 36 |
| Weight | **not tokenized** — 400, 500, 550, 600, 650, 680, 700, 750 |
| Tracking | **not tokenized** — `0` plus ten em values |

**The cascade inversion (root cause of the Quotation type bug).** Tailwind v4 emits
utilities inside `@layer utilities` (`node_modules/tailwindcss/index.css:1` declares
`@layer theme, base, components, utilities`). The shop block is injected
**unlayered** (`%%APP_CSS%%` at `app/globals.css:7`, before Tailwind's `@layer base`
at 2843). Unlayered beats every layered rule **regardless of specificity** — which
is why `.field label` wins over `text-xs` and why raising specificity never helps.
It is not a specificity contest; `!` was the peel's only lever.

- Consequence: the peel carries **44 `!` occurrences** across `components/shop` — count of *occurrences*, not distinct sites. Symptom, not style.
- Fix shape: wrap the shop block in `@layer components`. Utilities then win naturally; the `!` sites become droppable.
- Verify before trusting: `!important` beats normal declarations **across** layers, so the **34 `!important`** in the shop block — **13 of them inside `@media print`** — must be re-checked in print.
- Staging: this is a **global visual change** — every place shop CSS silently won over a shadcn/Tailwind class shifts at once. Snapshot computed styles on all seven panels before/after.
- `--text-base` (1rem) ≡ `--text-lg` (16px); `--text-md` (14px) exists as a token but has **no utility emitted**, so the shop's 14px body has no class name. Peels reach for `text-base`/`text-lg` where vanilla writes `--text-md`/`--text-lg`.
- `lib/quote-renderer.mjs` `qImgFont()` hardcodes `-apple-system … Inter, Roboto, Arial` — the buyer PNG does not follow `--font-sans`, and measures while it draws (`fontBox`), so a family change moves every `measureText`.

**Order:** layer the block → drop the freed `!` → weight/tracking tokens → canvas font stack.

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

1. This file only (not history); next=**Typography & cascade** (payment ledger guard landed 2026-12-04), then optional Inventory / #9 bundle
2. `npm test` — re-derive pass count (don't trust stale numbers)
3. After routing/shell: `npm run e2e -- e2e/smoke.spec.mjs -g "section URLs"`
4. Hook changes: `npm run guard:test` (was 10/10 @ 2026-12-02)
5. `inspect-script`×3 need `npm run db:copy` if no `test-data/shop-copy.json`

**Baseline hold:** **914** (verified 2026-12-04; was 913 payment rules → 902 → 897 quote renderer → 883 Quotation peel → 869 Calendar → … → 660 step3).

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
