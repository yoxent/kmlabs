# UI/UX + architecture plan (agent ledger)

**Default read = this file only.** History (done log + dated size snapshots): `docs/ui-ux-and-architecture-plan.history.md` — open **only** if verifying what already landed.

| | |
|---|---|
| Created | 2026-11-29 |
| Last rev | **2026-12-10** (blob 4.4 closed; rate-tab peels under `#rateHeader`) |
| Status | **Roadmap complete.** Stages, Phase 2 steps 1–8, seven peels, #8 renderer, typography/cascade, payment ledger, safety rails, Inventory, blob extract 1–3 + 4.1–4.4 — done. This file is **not** the product backlog. Open on *this* ledger: optional **#9 bundle** only |
| Specs | Inventory (built) · prior: safety-rails, typography-cascade, quote-renderer. Post-Inventory product specs live under `docs/superpowers/specs/` (first-order, ads, measured draw, …) — not queued here |
| Last plan on this roadmap | `docs/superpowers/plans/2026-12-07-inventory.md` (built). Blob extract: `docs/superpowers/plans/2026-12-05-blob-responsibility-split.md` (**complete** through 4.4; stop rule on that file) |
| History | `docs/ui-ux-and-architecture-plan.history.md` |
| Deferred product / ops | `docs/deferred-2026-12-09-open-work.md` |

**NEXT:** nothing required on this roadmap. Inventory is built. Optional only:
**#9 bundle** (if module count hurts). Pick product/ops leftovers from
`docs/deferred-2026-12-09-open-work.md`, not from this file.

---

## Open

| # | Item | Notes |
|---|---|---|
| e2e | Outside the CI job | Path+`setTab` smoke and layout checks remain. `npm run e2e:quotation` is **twenty-two** specs (`e2e/quotation-job.mjs`; includes inventory, Customers section, color rename/guard, conflict retries, the Overview section, …) — hand-over only, owner pastes. Specs not on that list stay sparse. Smoke/layout narrative: history → *Customers summary layout spec*. |
| 9 | Bundle | Optional; only if module count hurts. Unbundled `PREBUILD_MODULES` remains the rule (decision 3). |

Done items (7a, soft-C, hard-C peels, #8 quote renderer, typography/cascade, payment
ledger, safety rails, Inventory) and the 2026-12-09 post-Inventory product wave
note moved to `docs/ui-ux-and-architecture-plan.history.md`.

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
typography/cascade → safety rails → Inventory. Per-stage detail:
`docs/ui-ux-and-architecture-plan.history.md`.

**After this roadmap (not stages of it):** shop product kept landing without
reopening this ledger — Customers as its own section (`/customers`), first-order
flow tightening, commercial freeze, measured draw + product-card kWh, weekly ads
ledger (Calculator only), quotation paper/fee/picker polish, blob slices
**1–3 + 4.1–4.4** (`quote-print`, `quote-model`, docs close), and rate-editing
peels (Materials / Products / Calculator 3D) portaling under `#rateHeader`.
Standing rules live in `AGENTS.md` and their specs; open leftovers in
`docs/deferred-2026-12-09-open-work.md`.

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
- Client = shell around model + presentation + domain + sync (+ served helpers such as `display-format`, `quotation-social`, `quote-renderer`, `quote-print`, `quote-model`, `domain-inventory`, `domain-ads`)
- Sections: soft-C shell + hard-C peels; **Customers** is its own section (`/customers`, `/customers/new`), not an Orders mode; **Inventory** nested Stock/History (view id `overview` stays the default path); Calculator nest gated by access role; rate tabs portal under `#rateHeader` (see Traps)
- Notion *Architecture Principles* wrong: UI≠costing; hex palette regresses dark; `webapp/scripts/{tab}.js` = wrong shape; “CSS first” missed tokens+nav (both closed)

---

## Invariants (must not shift)

- `commit()` → 350ms debounce → `sendState`
- `kmlabs.sync.dirty`; `bootNeedsPush`; `rehomeTestQuoteNumbers`
- `esc()` semantics on `innerHTML` writes
- `merge*` + `writeState` order in `lib/state.ts`
- Every quote is editable, whatever its status (2026-12-13): an edit saves over the record, milestone dates included (`mergeQuoteRecords` keeps the write's record). What stays shut is the work — a stock tick, the Production board's schedule, the calendar's drag
- `deletedQuoteIds` preserves completed
- Cost snapshots once: `captureLineCost`/`quoteLineCost`; quote costs at named rate slot
- `targetMarkupPct` = markup on cost
- Omitted status stamps survive; production dates per colour-set
- Orders months by `paymentMonthDay` (first payment milestone); vanilla `#custMonthPick` remains the Orders DP-month chip (+`No DP date`) — not the Customers directory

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
| Rate-tab peel | Portal into the section under `#rateHeader` (`#materialsReactHost`, `#productsReactHost`, `#calculatorReactHost`). Mounting the peel in `app-main` puts Update below the table |

---

## Verify / resume

1. This file only (not history); roadmap complete — no queued product work here (`docs/deferred-2026-12-09-open-work.md` for leftovers)
2. `npm test` — re-derive pass count (don't trust stale numbers)
3. After routing/shell: `npm run e2e -- e2e/smoke.spec.mjs -g "section URLs"` — expect **9/9** (the peel-aware section helpers closed the five failures this step used to warn about; re-derive the number rather than trusting it)
4. Hook changes: `npm run guard:test`. `guard-destructive-git` also refuses `git config` writes and `git init` whose cwd is inside this checkout, linked worktrees included — a worktree shares `.git/config`, and on 2026-12-05 a fixture command typed at the repo prompt set `core.bare = true`, after which every git command in the tree failed. Fixtures go under the system temp directory; `--get`/`--list` reads and `--global` writes still pass.
5. `inspect-script`×3 skip without `test-data/shop-copy.json` (run `npm run db:copy` to run them) — `verify` stays green on a fresh clone

**Baseline hold:** floor **957** at HEAD `95a054e`, counted from the files `scripts["test:unit"]` names — the 926, 944 and 951 recorded in the history file match the same count at their commits, so the method is consistent. Raise the floor when a commit adds tests. `npm test` prints the live count: never write that number here, it moves with every uncommitted test. **Below** the floor means a test file stopped running — `tests/test-script-guard.test.mjs` names any file on disk missing from `scripts["test:unit"]`. Per-run history lives in the history file, not here.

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

`pg:dev` mirrors tree → `.pglite-dev` (`source-watch.mjs`); skips `.env.local`; the watcher mirrors deletions too (a deleted directory takes its subtree), decided at flush (after the debounce) so an editor's atomic save cannot delete a live module, and a directory gained as one path is mirrored whole, and every start and `--sync` run `pruneCopy` as the backstop (a stale proxy.ts in the copy returned 500 for every page). Copy alone insufficient — `buildApp()` regenerates CSS/JS/markup.
