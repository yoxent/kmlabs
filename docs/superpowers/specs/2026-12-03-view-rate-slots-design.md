# Rate-slot UI extract (Phase 2 step 7a)

Date: 2026-12-03  
Status: landed 2026-12-03  
Ledger: `docs/ui-ux-and-architecture-plan.md` (7a)  
History: `docs/ui-ux-and-architecture-plan.history.md`

## Problem

Rate-slot **chrome and dialogs** still live in `webapp/index.html` while dirty/
open/restore already live in `lib/domain-rate-slots.mjs` and rate rules in
`shop-model.mjs`. That blocks soft-C (Orbyn shell around the blob) from having a
clear shared UI seam, and leaves the rate-slot UI gap in the architecture ledger open.

## Decision

Extract shared rate-slot UI into flat `lib/view-rate-slots.mjs` via
`createRateSlotUi(deps)` (same factory+alias pattern as `createSync`).

**Export surface (locked):** `export function createRateSlotUi` **only**.
Prebuild auto-imports every named export into `kmlabs.js` by exact name —
extra exports (`viewTile`, etc.) risk collisions and dead bindings. Keep
`viewTile` / `viewPanel` private inside the factory. Unit tests drive the
public API with fakes (e.g. capture HTML via fake `openConfirm`).

### Approach 1 boundary

| In module | Stays client |
|---|---|
| `syncRateBar`, `syncRateSetPicker` | Persist: `openRateSlot`, `rateCommit`, `rateDiscard`, `newRateSlot`, `rateRenameSlot`, `rateDeleteSlot` (+ tombstones behind delete) |
| `wireRateSlots` (+ single `beforeunload`) | `commit` / `render*` / `syncInputs` / libraries — only via those persist helpers |
| `guardRateDraft`, `newRateSlotFlow`, `askRateSlotName` | `applyTab` / `RATE_TABS` header show-hide (calls `syncRateBar`) |
| `openRateSlotPicker`, `wireSavedRateRows`, `handleRateRowAction` | Materials `#rateStrip` chip paint (not rate-slot UI) |
| `openRateSlotView` (+ private `viewTile`/`viewPanel`) | `openConfirm` / `closeConfirm` (client clears `is-rate-view` on close) |

### Deps bag (client injects)

| Kind | Names |
|---|---|
| Persist | `openRateSlot`, `rateCommit`, `rateDiscard`, `newRateSlot`, `rateRenameSlot`, `rateDeleteSlot` |
| Read | `getState` (quotes/`current`/`tab`/`rateSets`), `openSlot`, `rateSetsList`, `rateIsDirty`, `rateDirtySummary`, `defaultRateSetName`, `findProduct`, `newestRateSetId` (client helper used by `syncRateSetPicker`) |
| Format (client-only today) | `shortDate`, `kgText` |
| UI | `openConfirm`, `toast`; confirm-card element for `wireSavedRateRows` (e.g. `getConfirmCard` or `modalEls.confirmCard`) |

### Imports (module → packages; not deps)

From `shop-model.mjs`: `rateSetLabel`, `rateSetDigest`, `rateSetUsage`, `perHundredGrams`, `findRateSetById` (and any other already-exported helpers the moved bodies use).  
From `dom.mjs`: `esc`, `nf` (and `stamp` only if a moved body needs it).

### DOM contract

- **Own:** `#rateHeader`, `#rateHeaderPick`, `#rateHeaderName`, `#rateHeaderDirty`, `#rateHeaderUpdate`, `#rateHeaderRevert`, `#rateHeaderView`, `#rateHeaderRename`, `#rateHeaderManage`, `#btnRateNew`. Markup stays in HTML — module only queries/writes.
- **Do not own:** `#rateStrip` (Materials chips elsewhere).
- Dialogs only via `openConfirm` dep. `openRateSlotView` may add `is-rate-view` on `#confirmCard`; client `closeConfirm` already removes it — keep that split.
- Preserve `askRateSlotName` overload: 3rd arg may be `seed` string **or** `done` function.

### Wiring order

1. `createRateSlotUi({…})` then alias returned methods to existing local names (`var syncRateBar = rateUi.syncRateBar`, …) so `createSync({ syncRateBar: function () { return syncRateBar(); } })` late-binding keeps working.
2. Call `wireRateSlots()` **once**, **after** `modalEls` / `openConfirm` init (same boot locus as today). Do not re-enter — would double `beforeunload`.

### Prebuild

- Add `lib/view-rate-slots.mjs` to `PREBUILD_MODULES` only (no second watcher list).
- Public copy: hash-rewrite `./shop-model.mjs` **and** `./dom.mjs` (mirror `sync.mjs`).
- `.gitignore`: `public/view-rate-slots.mjs`.
- Fail build if those imports are missing after rewrite.

### Soft-C awareness

Orbyn = shell/UI later. No restyle, no React, no shadcn dialogs in this tranche.
ID + behavior contract so soft-C can remount chrome without rewriting persist.

## Out of scope

- soft-C / hard-C / Orbyn layout
- vanilla `view-*` for other tabs (7b dropped)
- moving persist / tombstones / `shortDate`/`kgText` into `dom` (deps instead)
- moving `#rateStrip` Materials paint
- step 8 quote canvas; step 9 bundle
- Orbyn mock-data rebase

## File map

| File | Role |
|---|---|
| `lib/view-rate-slots.mjs` | `createRateSlotUi` only |
| `tests/view-rate-slots.test.mjs` | factory + fake `openConfirm` / dirty guard |
| `tests/rate-slot-shape.test.mjs` | **retarget** bar/rename source checks → `lib/view-rate-slots.mjs` (see below) |
| `webapp/index.html` | factory + aliases; remove moved function bodies |
| `scripts/prebuild.mjs` | `PREBUILD_MODULES` + shop-model/dom hash rewrite |
| `.gitignore` | `public/view-rate-slots.mjs` |
| `tests/client-modules.test.mjs`, `tests/prebuild-sources.test.mjs` | module served |
| ledger + history + `AGENTS.md` | 7a done; next soft-C |

## Source-test retarget (`rate-slot-shape`)

Today these slices **`webapp/index.html`** and will fail after a correct extract:

| Check | After |
|---|---|
| `function syncRateBar()` + tooltip (`Saved`+`shortDate`, `rateSetUsage`) | Read `lib/view-rate-slots.mjs` (or public copy) for the same strings inside the factory |
| `getElementById("rateHeaderRename")` + `askRateSlotName` + `rateRenameSlot` | Assert wiring lives in module `wireRateSlots` / handlers; markup id may stay in HTML |
| `openRateSlot` / `rateCommit` / `rateRenameSlot` bodies | **Still** in `index.html` (Approach 1) — leave those asserts |

Other rate-slot-shape cases (normalizer, `RATE_TABS`, CSS, recalculate gone) unchanged.

## Verification

- `npm test` holds **≥740**; new/retargeted tests only raise the floor
- prebuild + client-modules: public module present; hashed shop-model+dom imports
- `npm run e2e -- e2e/smoke.spec.mjs -g "section URLs"` after extract
- Never live shop (`pg:dev` `:3999`, code `test`)
- Behavior unchanged: dirty bar, Update/Revert, picker/view/rename/delete,
  single `beforeunload` when dirty, open-slot guard, `is-rate-view` clear on close

## Break-point checklist (implementer)

- [x] Only `createRateSlotUi` exported
- [x] `#rateStrip` not touched by this module
- [x] `shortDate` / `kgText` passed as deps
- [x] shop-model helpers imported, not reimplemented
- [x] `wireRateSlots` once, after modals
- [x] `rate-slot-shape` retargeted before claiming green
- [x] prebuild rewrites both `shop-model` and `dom` imports
