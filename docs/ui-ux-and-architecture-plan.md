# UI/UX + architecture plan (agent ledger)

**Default read = this file only.** History (done log + dated size snapshots): `docs/ui-ux-and-architecture-plan.history.md` — open **only** if verifying what already landed.

| | |
|---|---|
| Created | 2026-11-29 |
| Last rev | **2026-12-05** (typography/cascade closed) |
| Status | **Roadmap complete.** All stages, all Phase 2 steps, all seven peels, #8 renderer, typography/cascade, payment ledger — done. Open: only optional Inventory / #9 bundle, plus recorded e2e debt |
| Specs | `docs/superpowers/specs/2026-12-05-safety-rails-design.md` (next work) · prior: typography-cascade, quote-renderer |
| Last plan | `docs/superpowers/plans/2026-12-05-safety-rails.md` |
| History | `docs/ui-ux-and-architecture-plan.history.md` |

**NEXT:** nothing required on this roadmap. The queued work is the **safety rails**
plan (`docs/superpowers/plans/2026-12-05-safety-rails.md`) — hooks replacing prose
rules, unrelated to the roadmap. Otherwise optional: **Inventory** (greenfield
Orbyn-style stock module) and/or **#9 bundle**.

---

## Open

| # | Item | Notes |
|---|---|---|
| e2e | Sparse flows | Path+`setTab` smoke exists; quotation/customers smokes thin; broader flows sparse. **Known test debt, pre-existing and verified against `dc7f643`:** `e2e/layout.spec.mjs` 2 failures in "customers summary"; `e2e/smoke.spec.mjs -g "section URLs"` 5 failures asserting `#panel-{section}` is visible when the Products/Calculator vanilla surfaces are hidden by their peels. |
| 9 | Bundle | Optional; only if module count hurts. |

Done items (7a, soft-C, hard-C peels, #8 quote renderer, typography/cascade, payment
ledger) moved to `docs/ui-ux-and-architecture-plan.history.md`.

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

Complete. Stage A → 7a → soft-C → hard-C (7 peels) → #8 renderer → Look chrome →
typography/cascade. Per-stage detail: `docs/ui-ux-and-architecture-plan.history.md`.

**Why soft-C won:** vanilla `view-*`×7 then React under Orbyn = double tax. Soft-C =
chrome early; peels when justified. Soft-C ≠ reimplement costing. That decision is
still the rule for any future section: view-model snapshot + dumb React UI under the
soft-C shell, blob keeps intents/effects.

---

## Phase 2 extract table

Steps 1–8 **all done** (7b dropped, 9 optional). The module seams they created are
described under *Architecture facts* below; the dated per-step log is in the history
file.

Do not reorder 1–3. *Why:* `dom.mjs` had to exist before modules could import
formatters, `shop-model` had to be served unbundled before anything could import it
in the browser, and `presentation-state` sits between them.

---

## Typography & cascade (done 2026-12-05)

Shop sheet → `@layer components` (applied in `scripts/prebuild.mjs`); 42 redundant
`!` escapes removed; weight/tracking named 1:1; `text-md` emitted; canvas reads
`--font-sans`. Two layering regressions found in review and fixed (print-from-dark;
dense quote-line labels). Full detail in the history file.

**Do not re-add `!` escapes to beat the shop sheet** — a plain utility already wins.
To make a shop rule beat a utility, put it in `@layer utilities`, not a specificity
trick; specificity cannot cross layers. Guard: `e2e/cascade.spec.mjs`.

---

## Payment ledger (done 2026-12-04)

Migration 007 backfills legacy `Fully Paid` quotes into a two-row ledger (DP due +
remainder, dated the `Fully Paid` day); the editor confirms on blur when a row is
neither DP nor total. Migration detail, the `pg:dev` seed caveat, and the verification
scripts are in the history file.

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
| `[hidden]` on a `.btn` | Does nothing: `.btn{display:inline-flex}` beats the UA `display:none`. Needs an id/class-scoped `[hidden]` rule beside it |
| Rate-tab peel | Portal into the section under `#rateHeader` (`#materialsReactHost`). Mounting in `app-main` puts Update below the table |

---

## Verify / resume

1. This file only (not history); roadmap complete — queued work is the safety-rails plan
2. `npm test` — re-derive pass count (don't trust stale numbers)
3. After routing/shell: `npm run e2e -- e2e/smoke.spec.mjs -g "section URLs"` (see *Open*: 5 pre-existing failures there)
4. Hook changes: `npm run guard:test`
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
