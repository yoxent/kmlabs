# Phase 2 step 7a — view-rate-slots Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move rate-slot chrome/dialogs from `webapp/index.html` into `lib/view-rate-slots.mjs` via `createRateSlotUi(deps)` without changing dirty/Update/Revert/picker/view behavior.

**Architecture:** Flat public module (prebuild). Export **only** `createRateSlotUi`. Client injects persist + `shortDate`/`kgText`/`newestRateSetId`/`openConfirm`; module imports `esc`/`nf` and shop-model rate helpers. Approach 1: persist orchestration stays in the client.

**Tech Stack:** Vanilla ES modules; `scripts/prebuild.mjs`; `node:test`; Playwright section smoke.

**Spec:** `docs/superpowers/specs/2026-12-03-view-rate-slots-design.md`

## Global Constraints

- Never verify against the live shop. `npm test` / `pg:dev` `:3999` code `test`.
- Do **not** commit unless the user explicitly asks (skip plan commit steps).
- Hold **≥740** tests; raise only with new/retargeted coverage.
- Export **only** `createRateSlotUi` (prebuild auto-imports all exports by name).
- Do **not** touch `#rateStrip` Materials paint.
- Do **not** move `openRateSlot` / `rateCommit` / `rateDiscard` / `newRateSlot` / rename/delete/tombstones.
- Do **not** start soft-C, hard-C, Orbyn, or other `view-*` tabs.
- Add module only via `PREBUILD_MODULES`; hash-rewrite `./shop-model.mjs` **and** `./dom.mjs`.
- `wireRateSlots()` once, after modal init; no double `beforeunload`.

## File map

| File | Responsibility |
|------|----------------|
| `lib/view-rate-slots.mjs` | `createRateSlotUi(deps)` |
| `tests/view-rate-slots.test.mjs` | export surface + factory smoke w/ fakes |
| `tests/rate-slot-shape.test.mjs` | retarget bar/rename source checks |
| `webapp/index.html` | remove moved bodies; factory + aliases |
| `scripts/prebuild.mjs` | serve + hash rewrite |
| `.gitignore` | `public/view-rate-slots.mjs` |
| `tests/client-modules.test.mjs` | assert public + import |
| ledger / history / `AGENTS.md` | 7a done → next soft-C |

---

### Task 1: Scaffold module + unit test + prebuild

**Files:**
- Create: `lib/view-rate-slots.mjs`
- Create: `tests/view-rate-slots.test.mjs`
- Modify: `scripts/prebuild.mjs`, `.gitignore`, `tests/client-modules.test.mjs`

**Interfaces:**
- Produces: `export function createRateSlotUi(deps)` returning at least stubs for the API names below (real bodies in Task 2).

- [x] **Step 1: Failing test — export surface + stub API**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRateSlotUi } from "../lib/view-rate-slots.mjs";

test("view-rate-slots exports only createRateSlotUi", async () => {
  const src = await readFile(new URL("../lib/view-rate-slots.mjs", import.meta.url), "utf8");
  const exports = [...src.matchAll(/^export (?:async )?(?:function|const|let|var|class) ([A-Za-z0-9_$]+)/gm)].map((m) => m[1]);
  assert.deepEqual(exports, ["createRateSlotUi"]);
});

test("createRateSlotUi returns the rate-slot UI API", () => {
  const api = createRateSlotUi({
    getState: () => ({ quotes: [], tab: "products", current: null, rateSets: [] }),
    openSlot: () => null,
    rateSetsList: () => [],
    rateIsDirty: () => false,
    rateDirtySummary: () => "",
    defaultRateSetName: () => "Slot",
    findProduct: () => null,
    newestRateSetId: () => "",
    shortDate: () => "",
    kgText: () => "",
    openConfirm: () => {},
    toast: () => {},
    getConfirmCard: () => null,
    openRateSlot: () => false,
    rateCommit: () => ({ captured: 0, recosted: 0, set: null }),
    rateDiscard: () => false,
    newRateSlot: () => null,
    rateRenameSlot: () => null,
    rateDeleteSlot: () => {},
  });
  for (const name of [
    "syncRateBar", "syncRateSetPicker", "wireRateSlots", "guardRateDraft",
    "newRateSlotFlow", "askRateSlotName", "openRateSlotPicker", "openRateSlotView",
    "wireSavedRateRows", "handleRateRowAction",
  ]) {
    assert.equal(typeof api[name], "function", name);
  }
});
```

- [x] **Step 2: Run test — expect FAIL** (module missing)

Run: `node --test tests/view-rate-slots.test.mjs`  
Expected: FAIL cannot find module / createRateSlotUi

- [x] **Step 3: Minimal `lib/view-rate-slots.mjs`**

```js
import { esc, nf } from "./dom.mjs";
import {
  rateSetLabel,
  rateSetDigest,
  rateSetUsage,
  perHundredGrams,
  findRateSetById,
} from "./shop-model.mjs";

/**
 * Rate-slot chrome + dialogs. Persist orchestration stays in the client (deps).
 * Export surface locked: createRateSlotUi only.
 */
export function createRateSlotUi(deps) {
  function syncRateBar() { /* Task 2 */ }
  function syncRateSetPicker() { /* Task 2 */ }
  function wireRateSlots() { /* Task 2 */ }
  function guardRateDraft(trigger, onLeave, opts) { /* Task 2 */ }
  function newRateSlotFlow(trigger) { /* Task 2 */ }
  function askRateSlotName(trigger, title, seed, done, confirmLabel) { /* Task 2 */ }
  function openRateSlotPicker(trigger) { /* Task 2 */ }
  function wireSavedRateRows(host) { /* Task 2 */ }
  function handleRateRowAction(t) { return false; }
  function openRateSlotView(id) { /* Task 2 */ }

  return {
    syncRateBar,
    syncRateSetPicker,
    wireRateSlots,
    guardRateDraft,
    newRateSlotFlow,
    askRateSlotName,
    openRateSlotPicker,
    openRateSlotView,
    wireSavedRateRows,
    handleRateRowAction,
  };
}
```

Keep imports used (or prefix void) so prebuild rewrite has real `from "./shop-model.mjs"` / `from "./dom.mjs"` lines — after Task 2 bodies use them for real.

- [x] **Step 4: Run unit test — expect PASS**

- [x] **Step 5: Wire prebuild**

In `scripts/prebuild.mjs`:
1. Append `"lib/view-rate-slots.mjs"` to `PREBUILD_MODULES`.
2. `readFile` source + hash like `sync`.
3. Add `moduleImportBlock("/view-rate-slots.mjs", …, exportNames(…))` to the imports chain.
4. Write public file:

```js
const viewRateSlotsPublic = rewriteShopModelImport(viewRateSlotsSource, "view-rate-slots.mjs").replace(
  /from\s+["']\.\/dom\.mjs["']/,
  `from ${JSON.stringify("./dom.mjs?v=" + domHash)}`,
);
if (!viewRateSlotsPublic.includes("shop-model.mjs?v=")) {
  console.error("prebuild: view-rate-slots.mjs must import ./shop-model.mjs");
  process.exit(1);
}
if (!viewRateSlotsPublic.includes("dom.mjs?v=")) {
  console.error("prebuild: view-rate-slots.mjs must import ./dom.mjs");
  process.exit(1);
}
await writeFile("public/view-rate-slots.mjs", viewRateSlotsPublic);
```

5. `.gitignore`: add `/public/view-rate-slots.mjs`
6. `tests/client-modules.test.mjs`: `access` public file; assert `kmlabs.js` imports `createRateSlotUi` from `view-rate-slots.mjs` (mirror sync assertions).

- [x] **Step 6: `node scripts/prebuild.mjs` then `node --test tests/view-rate-slots.test.mjs tests/client-modules.test.mjs tests/prebuild-sources.test.mjs`**

Expected: PASS

- [ ] **Step 7: Commit** — skip unless user asks

---

### Task 2: Move UI bodies + client aliases

**Files:**
- Modify: `lib/view-rate-slots.mjs` (full bodies)
- Modify: `webapp/index.html` (delete moved functions; wire factory)

**Interfaces:**
- Consumes: Task 1 factory shape + deps from spec
- Produces: behavior-identical chrome/dialogs

**Move verbatim** from `webapp/index.html` into closures inside `createRateSlotUi` (adapt free vars → `deps.*` or imports):

| Function | Approx locus (drifts) | Adapt |
|---|---|---|
| `syncRateSetPicker` | ~5536 | `deps.getState()`, `deps.newestRateSetId()`, `findRateSetById` import, `esc`/`rateSetLabel` import, `deps.openSlot()` |
| `syncRateBar` | ~5611 | `deps.openSlot`, `rateIsDirty`, `rateDirtySummary`, `getState().quotes`, `shortDate`, `nf`/`esc`/`perHundredGrams`/`rateSetDigest`/`rateSetUsage`/`rateSetLabel` |
| `guardRateDraft` | ~16383 | `deps.rateCommit`/`rateDiscard`/`openConfirm`/`toast`/`getState().tab` |
| `wireRateSlots` | ~16420 | header button ids; `deps.*` persist; call `guardRateDraft`/`askRateSlotName`/… local |
| `newRateSlotFlow` | ~16510 | |
| `askRateSlotName` | ~16543 | **preserve overload** (3rd arg seed \| done) |
| `openRateSlotPicker` | ~16568 | |
| `wireSavedRateRows` | ~16613 | host from arg or `deps.getConfirmCard()` |
| `handleRateRowAction` | ~16625 | |
| `openRateSlotView` + `viewTile` + `viewPanel` | ~16680+ | private helpers; `deps.kgText`/`findProduct`/`shortDate` |

Do **not** move: `openRateSlot`, `rateCommit`, `rateDiscard`, `newRateSlot`, `rateRenameSlot`, `rateDeleteSlot`, `applyRateSetToQuote`, tombstones, `newestRateSetId`, `shortDate`, `kgText`, `rateDirtySummary`.

- [x] **Step 1: Paste/adapt bodies into `createRateSlotUi`** until module is complete; `viewTile`/`viewPanel` stay non-exported inner functions.

- [x] **Step 2: Client wiring in `webapp/index.html`**

**Scope rule (landed):** declare outer forwarders at the same scope as `applyTab` / `createSync` (not inside `bootApp`). Assign `rateUi = createRateSlotUi({…})` in boot once deps exist, then `wireRateSlots()`. Inner `var syncRateBar = rateUi.…` shadows and leaves `applyTab` unbound → `ReferenceError`.

```js
  /* outer — same scope as applyTab / createSync */
  var rateUi = null;
  function syncRateBar() { return rateUi.syncRateBar(); }
  function syncRateSetPicker() { return rateUi.syncRateSetPicker(); }
  function wireRateSlots() { return rateUi.wireRateSlots(); }
  function guardRateDraft(trigger, onLeave, opts) { return rateUi.guardRateDraft(trigger, onLeave, opts); }
  function newRateSlotFlow(trigger) { return rateUi.newRateSlotFlow(trigger); }
  function askRateSlotName(trigger, title, seed, done, confirmLabel) {
    return rateUi.askRateSlotName(trigger, title, seed, done, confirmLabel);
  }
  function openRateSlotPicker(trigger) { return rateUi.openRateSlotPicker(trigger); }
  function openRateSlotView(id) { return rateUi.openRateSlotView(id); }
  function wireSavedRateRows(host) { return rateUi.wireSavedRateRows(host); }
  function handleRateRowAction(t) { return rateUi.handleRateRowAction(t); }

  /* inside bootApp, after persist helpers / modalInit: */
  rateUi = createRateSlotUi({ /* deps: getState, openSlot, … rateDeleteSlot */ });
  wireRateSlots();
```

- [x] **Step 3: Delete** the old `function syncRateBar`… / dialog function **definitions** from `index.html` (leave call sites). Confirm no duplicate `function wireRateSlots`.

- [x] **Step 4: Ensure** single `wireRateSlots();` remains after modal init.

- [x] **Step 5: Run** `node scripts/prebuild.mjs` && `node --test tests/view-rate-slots.test.mjs`

- [ ] **Step 6: Commit** — skip unless user asks

---

### Task 3: Retarget rate-slot-shape + full suite

**Files:**
- Modify: `tests/rate-slot-shape.test.mjs`

- [x] **Step 1: Update source checks**

```js
const viewRateSrc = await readFile(new URL("../lib/view-rate-slots.mjs", import.meta.url), "utf8");

// was: html indexOf "function syncRateBar()"
test("the Saved rates card is gone, because the header carries it", () => {
  assert.ok(!html.includes("id=\"savedRatesCard\""));
  assert.ok(!html.includes("function renderSavedRates"));
  assert.match(viewRateSrc, /Saved \" \+ shortDate\(/); // or deps.shortDate pattern after adapt
  assert.match(viewRateSrc, /rateSetUsage\(/);
});

test("the header can rename the open slot", () => {
  assert.ok(html.includes('id="rateHeaderRename"'));
  assert.match(viewRateSrc, /rateHeaderRename/);
  assert.match(viewRateSrc, /askRateSlotName\(/);
  assert.equal(viewRateSrc.includes("window.prompt"), false);
  assert.match(viewRateSrc, /rateRenameSlot\(/); // via deps
});
```

Adjust string patterns to match **actual** adapted source (`deps.shortDate`, `deps.rateRenameSlot`, etc.).

Leave `openRateSlot` / `rateCommit` / `rateRenameSlot` **function** body tests on `html`.

- [x] **Step 2: Run** `node --test tests/rate-slot-shape.test.mjs` — PASS

- [x] **Step 3: Run** `npm test` — expect **≥740** (or 740 + new tests)

- [x] **Step 4: Run** `npm run e2e -- e2e/smoke.spec.mjs -g "section URLs"` (with `pg:dev` on `:3999`)

- [ ] **Step 5: Commit** — skip unless user asks

---

### Task 4: Docs

**Files:**
- `docs/ui-ux-and-architecture-plan.md` — 7a done; **NEXT=soft-C**
- `docs/ui-ux-and-architecture-plan.history.md` — append Done row
- `AGENTS.md` — next = soft-C after rate-slot UI
- Spec status already accepted; note “landed” date if desired

- [x] **Step 1: Update ledger/history/AGENTS**
- [x] **Step 2: Re-read break-point checklist in spec — all checked**
- [ ] **Step 3: Commit** — skip unless user asks

---

## Self-review (plan vs spec)

| Spec requirement | Task |
|---|---|
| `createRateSlotUi` only export | 1 |
| Approach 1 boundary | 2 |
| `#rateHeader*` not `#rateStrip` | 2 |
| `shortDate`/`kgText`/`newestRateSetId` deps | 2 |
| shop-model + dom imports + hash rewrite | 1 |
| `rate-slot-shape` retarget | 3 |
| e2e section smoke | 3 |
| docs next soft-C | 4 |
