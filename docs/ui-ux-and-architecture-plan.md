# UI/UX + architecture plan (agent ledger)

**Default read = this file only.** History (done log + dated size snapshots): `docs/ui-ux-and-architecture-plan.history.md` — open **only** if verifying what already landed.

| | |
|---|---|
| Created | 2026-11-29 |
| Remeasure | 2026-12-02 `f3e9b4c` → `f5b4ec3` |
| Roadmap rev | **2026-12-03** |
| Status | P0–1 + P2 steps **1–8 done** + **soft-C done** + **hard-C Customers → Quotation peels done**; d3=unbundled; d5=**A→soft-C→hard-C**; **NEXT=optional Inventory / #9 bundle** |
| Specs | `docs/superpowers/specs/2026-12-04-quote-renderer-design.md` (prior: hard-C quotation) |
| Last plan | `docs/superpowers/plans/2026-12-04-quote-renderer.md` |
| History | `docs/ui-ux-and-architecture-plan.history.md` |

**NEXT:** Optional **Inventory** (greenfield) and/or **#9 bundle** if module count hurts. Soft-C shell hosts the blob; seven section peels + quote renderer (#8) landed.

---

## Open

| # | Item | Notes |
|---|---|---|
| ~~7a~~ | ~~Rate-slot UI~~ | **Done 2026-12-03.** `lib/view-rate-slots.mjs` / `createRateSlotUi`. Spec/plan under `docs/superpowers/`. |
| ~~soft-C~~ | ~~Orbyn shell~~ | **Done 2026-12-03.** `(shop)` layout + sidebar/header; `ShopUI` once; `__kmlabsShop` bridge; `#tabbarShell` + vanilla `header.topbar` hidden. |
| ~~hard-C Customers~~ | ~~First peel~~ | **Done 2026-12-03.** `lib/view-customers.mjs` + `CustomersPanel`; bridge `getView`/`subscribeView`; vanilla `#panel-customers` surface hidden when React active. Demand/cost modals stay blob. |
| ~~hard-C Production~~ | ~~Second peel~~ | **Done 2026-12-03.** `lib/view-production.mjs` `productionView` + `ProductionPanel`; Calendar `focusQuoteId`; vanilla board hidden when React active. |
| ~~hard-C Materials~~ | ~~Third peel~~ | **Done 2026-12-03.** `lib/view-materials.mjs` `materialsView` + `MaterialsPanel`; color modal and kg bounds stay blob; vanilla table hidden when React active. |
| ~~hard-C Products~~ | ~~Fourth peel~~ | **Done 2026-12-04.** `lib/view-products.mjs` `productsView` + `ProductsPanel`; peel-as-today (accordion + Texts); Add product page CTA; no Storefront/nested routes; delete/confirm stay blob. |
| ~~hard-C Calculator~~ | ~~Fifth peel~~ | **Done 2026-12-04.** `lib/view-calculator.mjs` `calculatorView` + `CalculatorPanel`; Machine/Loss/Pricing + printers; rate header / sticky / leave-guard stay blob. |
| ~~hard-C Calendar~~ | ~~Sixth peel~~ | **Done 2026-12-04.** `lib/view-calendar.mjs` `calendarView` + `CalendarPanel` (portal into `#calendarReactHost`); DnD + peek modal stay blob via `data-cal-*`. |
| ~~hard-C Quotation~~ | ~~Seventh peel~~ | **Done 2026-12-04.** `lib/view-quotation.mjs` `quotationView` + `QuotationPanel` (portal `#quotationReactHost`; settings into `#quotationPreviewSettingsHost`); `#qPreview` + canvas + line-color modal + leave-guard stay blob. |
| hard-C | Further peels | Section peels complete. Inventory optional (greenfield). |
| e2e | Sparse flows | Path+`setTab` smoke exists; quotation/customers smokes thin; broader flows sparse. |
| ~~8~~ | ~~Quote renderer~~ | **Done 2026-12-04.** `lib/quote-renderer.mjs` `createQuoteRenderer`; HTML `#qPreview` + canvas PNG; blob thin wrappers; content-model parity tests. |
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
| Look | Chrome matches Orbyn shape (floating sidebar brand row, `h-16` header w/ Order form + theme); panel restyle later as needed | chrome **done 2026-12-03**; panels later |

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

1. This file only (not history); next=**optional Inventory / #9 bundle** (#8 quote renderer landed 2026-12-04)
2. `npm test` — re-derive pass count (don’t trust stale numbers)
3. After routing/shell: `npm run e2e -- e2e/smoke.spec.mjs -g "section URLs"`
4. Hook changes: `npm run guard:test` (was 10/10 @ 2026-12-02)
5. `inspect-script`×3 need `npm run db:copy` if no `test-data/shop-copy.json`

**Baseline hold:** **897** (post quote renderer #8; was 883 Quotation peel → 869 Calendar → … → 660 step3).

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
