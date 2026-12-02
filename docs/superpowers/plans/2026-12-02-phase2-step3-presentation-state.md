# Phase 2 step 3 — presentation-state Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extract the mutable `ui` defaults and the pure sort/filter / anti-flicker helpers out of `webapp/index.html` into `lib/presentation-state.mjs`, serve it like `dom` / `shop-model` / `section-path`, and cover the anti-flicker signature with unit tests.

**Architecture:** A portable ES module owns presentation-only state shape and read-only helpers (no DOM). It imports costing/rank helpers from `./shop-model.mjs`. `scripts/prebuild.mjs` copies it to `public/`, rewrites the shop-model import to a content-hashed URL, and adds a named-import block into `kmlabs.js`. Client thin wrappers keep `visibleProducts()` / call-site ergonomics where they still close over `state`.

**Tech Stack:** Vanilla client JS in `webapp/index.html`; `lib/presentation-state.mjs`; `lib/shop-model.mjs`; `scripts/prebuild.mjs`; `node:test`.

**Spec:** `docs/ui-ux-and-architecture-plan.md` (Phase 2 step 3).

## Global Constraints

- Never point verification at the live shop. Use `npm test` and, when a browser check is needed, `npm run pg:dev` on `:3999` with code `test`.
- Do not commit unless the user explicitly asks (repo rule overrides plan commit checkboxes — treat commit steps as optional / skip).
- Decision 4 (domain extraction) stays out of scope. Do not move `save()` call sites or invent a domain layer.
- No DOM in `lib/presentation-state.mjs`. Leave `sync*SortHeaders`, `syncProductSortButton`, `visibleFilaments`, and view renderers in the client.
- Do not change sort semantics, signature contents, or default `ui` field values (except adding `custDpMonthKey: ""` on create so `custInit` does not need to invent it).
- Do not add a bundler. Follow the unbundled public-module pattern from step 2.
- Baseline: run `npm test` before starting and hold that floor (post–step 2 / Stage A: **641 pass / 644 total** when `shop-copy` is present; inspect-script may still need `db:copy`). New tests only raise it.
- Update `docs/ui-ux-and-architecture-plan.md` when step 3 lands — do not leave the resume lying.

---

## File map

| File | Responsibility |
|------|----------------|
| `lib/presentation-state.mjs` | `createUi`, sort/filter helpers, `productViewSignature` |
| `tests/presentation-state.test.mjs` | Direct unit tests (esp. anti-flicker signature) |
| `scripts/prebuild.mjs` | Copy + hash-rewrite shop-model import + named imports |
| `.gitignore` | Ignore `public/presentation-state.mjs` |
| `scripts/pglite-dev.mjs` | Rebuild when `lib/presentation-state.mjs` changes |
| `webapp/index.html` | Remove moved bodies; keep thin wrappers / DOM sync |
| `tests/client-modules.test.mjs` | Assert the new public module is copied and imported |
| `package.json` | Register `tests/presentation-state.test.mjs` |
| `docs/ui-ux-and-architecture-plan.md` | Mark step 3 done; next = step 4 (gated by decision 4) or step 5 |

---

## Export surface (locked)

```js
import {
  spoolPerGram,
  quoteNumberRank,
  quoteGrandTotal,
  productionStatusOf,
  PRODUCTION_STATUSES,
} from "./shop-model.mjs";

export function createUi() { /* … */ }

export const ORDER_STATUSES = ["Pending", "Quote Sent"];
export const PAY_STATUSES = ["Pending", "DP paid", "Fully Paid"];
export const DELIVERY_STATUSES = ["Pending", "Booking", "In transit", "Delivered"];

export function materialSortMode(ui) { /* … */ }
export function defaultMaterialSortDir(key) { /* … */ }
export function compareMaterials(a, b, mode) { /* … */ }

export function filterSortProducts(products, ui) { /* … */ }
export function productViewSignature(ui, products, filaments, printers, resolvePrinterId) { /* … */ }

export function defaultCustSortDir(key) { /* … */ }
export function statusRank(list, value) { /* … */ }
export function recordItemCount(q) { /* … */ }
export function compareCustomers(a, b, mode) { /* … */ }

export function compareProduction(a, b, mode) { /* … */ }
```

**Client adaptations after import:**

- `var ui = createUi();` (delete the object literal).
- Delete local `ORDER_STATUSES` / `PAY_STATUSES` / `DELIVERY_STATUSES` / `recordItemCount` — use imports.
- `function visibleProducts() { return filterSortProducts(state.products, ui); }`
- `function productViewSignature() { return productViewSignature(…) }` **cannot** shadow the import. Use the imported name at the call site:

```js
var sig = productViewSignature(
  ui,
  visibleProducts(),
  filamentsFromInputs(state.inputs),
  printersFromInputs(state.inputs),
  resolvePrinterId
);
```

  Remove the local `function productViewSignature`.
- `materialSortMode()` call sites become `materialSortMode(ui)`.
- `compareProduction(a, b)` call sites become `compareProduction(a, b, ui.prodSort || "delivery-asc")`.
- Delete local bodies of every exported helper above.

**Stay in the client:** `syncMaterialSortHeaders`, `syncProductSortButton`, `syncProductFoldButton`, `syncCustSortHeaders`, `syncProdSortHeaders`, `visibleFilaments`, `visibleRecords`, `productionVisible`, `customerMatchesSearch`.

---

### Task 1: Module + failing/passing unit tests

**Files:**
- Create: `lib/presentation-state.mjs`
- Create: `tests/presentation-state.test.mjs`
- Modify: `package.json` (`scripts.test` — append `tests/presentation-state.test.mjs`)

**Interfaces:**
- Consumes: `spoolPerGram`, `quoteNumberRank`, `quoteGrandTotal`, `productionStatusOf`, `PRODUCTION_STATUSES` from `lib/shop-model.mjs`
- Produces: the export surface above

- [ ] **Step 1: Write `tests/presentation-state.test.mjs`**

```js
import test from "node:test";
import assert from "node:assert/strict";
import {
  createUi,
  materialSortMode,
  defaultMaterialSortDir,
  compareMaterials,
  filterSortProducts,
  productViewSignature,
  defaultCustSortDir,
  compareCustomers,
  compareProduction,
  ORDER_STATUSES,
  PAY_STATUSES,
  DELIVERY_STATUSES,
  recordItemCount,
} from "../lib/presentation-state.mjs";

test("createUi returns the shop presentation defaults", () => {
  const ui = createUi();
  assert.equal(ui.search, "");
  assert.deepEqual(ui.open, {});
  assert.equal(ui.productSort, "az");
  assert.equal(ui.materialSearch, "");
  assert.equal(ui.materialSort, "name-asc");
  assert.equal(ui.custSearch, "");
  assert.equal(ui.custSort, "date-asc");
  assert.equal(ui.custShowCompleted, false);
  assert.equal(ui.custDpMonthKey, "");
  assert.equal(ui.prodView, "waiting");
  assert.equal(ui.prodGroup, "owner");
  assert.equal(ui.prodShowCompleted, true);
  assert.equal(ui.prodSearch, "");
  assert.equal(ui.prodSort, "delivery-asc");
});

test("createUi returns a fresh open map each call", () => {
  const a = createUi();
  const b = createUi();
  a.open.x = true;
  assert.equal(b.open.x, undefined);
});

test("materialSortMode normalizes legacy az/za", () => {
  assert.equal(materialSortMode({ materialSort: "az" }), "name-asc");
  assert.equal(materialSortMode({ materialSort: "za" }), "name-desc");
  assert.equal(materialSortMode({ materialSort: "price-desc" }), "price-desc");
  assert.equal(materialSortMode({}), "name-asc");
});

test("defaultMaterialSortDir and defaultCustSortDir pick natural first clicks", () => {
  assert.equal(defaultMaterialSortDir("price"), "desc");
  assert.equal(defaultMaterialSortDir("name"), "asc");
  assert.equal(defaultCustSortDir("total"), "desc");
  assert.equal(defaultCustSortDir("buyer"), "asc");
  assert.equal(defaultCustSortDir("date"), "asc");
});

test("compareMaterials sorts by name then id", () => {
  const a = { id: "2", name: "PLA", spoolPrice: 1000, netGrams: 1000 };
  const b = { id: "1", name: "ABS", spoolPrice: 1000, netGrams: 1000 };
  assert.ok(compareMaterials(a, b, "name-asc") > 0);
  assert.ok(compareMaterials(a, b, "name-desc") < 0);
});

test("filterSortProducts filters by search and honors za", () => {
  const products = [
    { id: "a", name: "Alpha Case" },
    { id: "b", name: "Beta Lid" },
  ];
  const ui = createUi();
  ui.search = "lid";
  ui.productSort = "za";
  const out = filterSortProducts(products, ui);
  assert.deepEqual(out.map((p) => p.id), ["b"]);
});

test("productViewSignature ignores typed field values (anti-flicker)", () => {
  const ui = createUi();
  ui.search = "case";
  ui.productSort = "az";
  ui.open.p1 = true;
  const products = [
    {
      id: "p1",
      name: "Case",
      printerId: "pr1",
      laborCost: 20,
      materialRequirements: [{ id: "m1" }],
      parts: [{ id: "t1" }],
      otherCosts: [{ id: "o1" }],
    },
  ];
  const filaments = [{ id: "f1", name: "PLA" }];
  const printers = [{ id: "pr1", name: "A1" }];
  function resolvePrinterId(id) {
    return id || "pr1";
  }
  const a = productViewSignature(ui, products, filaments, printers, resolvePrinterId);
  products[0].laborCost = 99;
  products[0].name = "Case"; // name IS in the signature — changing it must move the sig
  const b = productViewSignature(ui, products, filaments, printers, resolvePrinterId);
  assert.equal(a, b, "labor edits must not change the signature");

  products[0].name = "Case v2";
  const c = productViewSignature(ui, products, filaments, printers, resolvePrinterId);
  assert.notEqual(a, c, "renames must change the signature");

  ui.open.p1 = false;
  const d = productViewSignature(ui, products, filaments, printers, resolvePrinterId);
  assert.notEqual(c, d, "fold state must change the signature");
});

test("compareCustomers and compareProduction use mode strings", () => {
  const early = {
    number: "Q-1",
    buyer: "Ann",
    date: "2026-01-01",
    savedAt: "",
    deliveryDate: "2026-02-01",
    orderStatus: ORDER_STATUSES[0],
    payStatus: PAY_STATUSES[0],
    deliveryStatus: DELIVERY_STATUSES[0],
    lines: [{ qty: 1 }],
  };
  const late = {
    number: "Q-2",
    buyer: "Bob",
    date: "2026-06-01",
    savedAt: "",
    deliveryDate: "2026-03-01",
    orderStatus: ORDER_STATUSES[0],
    payStatus: PAY_STATUSES[0],
    deliveryStatus: DELIVERY_STATUSES[0],
    lines: [{ qty: 3 }, { qty: 2 }],
  };
  assert.ok(compareCustomers(early, late, "date-asc") < 0);
  assert.ok(compareCustomers(early, late, "date-desc") > 0);
  assert.ok(compareCustomers(early, late, "items-desc") > 0);
  assert.equal(recordItemCount(late), 5);

  const rowA = { quote: early, need: 10, latest: "2026-02-01" };
  const rowB = { quote: late, need: 5, latest: "2026-03-01" };
  assert.ok(compareProduction(rowA, rowB, "delivery-asc") < 0);
  assert.ok(compareProduction(rowA, rowB, "need-desc") < 0);
});

test("status list exports match the shop labels", () => {
  assert.deepEqual(ORDER_STATUSES, ["Pending", "Quote Sent"]);
  assert.deepEqual(PAY_STATUSES, ["Pending", "DP paid", "Fully Paid"]);
  assert.deepEqual(DELIVERY_STATUSES, ["Pending", "Booking", "In transit", "Delivered"]);
});
```

- [ ] **Step 2: Run the new test file — expect FAIL (module missing)**

Run: `node --test tests/presentation-state.test.mjs`  
Expected: fail to resolve `../lib/presentation-state.mjs`.

- [ ] **Step 3: Implement `lib/presentation-state.mjs`**

Move bodies from `webapp/index.html` with these adaptations:

1. `createUi` — copy the current `ui` literal fields and add `custDpMonthKey: ""`. Return a new object; `open` must be a new `{}` each call.
2. `materialSortMode(ui)` — same as today’s `materialSortMode` but read `ui` from the argument.
3. `defaultMaterialSortDir` / `compareMaterials` — identical; `compareMaterials` calls imported `spoolPerGram`.
4. `filterSortProducts(products, ui)` — body of today’s `visibleProducts`, using the `products` argument instead of `state.products`.
5. `productViewSignature(ui, products, filaments, printers, resolvePrinterId)` — body of today’s helper, but:
   - use the `products` argument (already filtered/sorted) instead of calling `visibleProducts()`
   - use `filaments` / `printers` arguments instead of `filamentsFromInputs` / `printersFromInputs`
   - call `resolvePrinterId(p.printerId, printers)` as today
6. `defaultCustSortDir`, `statusRank`, `recordItemCount` — identical.
7. `compareCustomers` — identical, but `quoteTotal(q)` becomes `quoteGrandTotal(q)`; status arrays are the module exports; `PRODUCTION_STATUSES` / `productionStatusOf` / `quoteNumberRank` imported.
8. `compareProduction(a, b, mode)` — identical, but read `mode` from the third argument (default `"delivery-asc"`) instead of `ui.prodSort`.

- [ ] **Step 4: Run `node --test tests/presentation-state.test.mjs` — expect PASS**

- [ ] **Step 5: Register the file in `package.json` `scripts.test`**

Append `tests/presentation-state.test.mjs` to the `node --test …` list.

- [ ] **Step 6: Commit (optional — only if user asks)**

---

### Task 2: Prebuild, gitignore, watcher, client-modules contract

**Files:**
- Modify: `scripts/prebuild.mjs`
- Modify: `.gitignore`
- Modify: `scripts/pglite-dev.mjs`
- Modify: `tests/client-modules.test.mjs`

**Interfaces:**
- Consumes: `lib/presentation-state.mjs`
- Produces: `public/presentation-state.mjs` with shop-model import rewritten to `./shop-model.mjs?v=<modelHash>`; named import block in `public/kmlabs.js`

- [ ] **Step 1: Extend `tests/client-modules.test.mjs`**

After the existing section-path assertions, add:

```js
await access(join(root, "public/presentation-state.mjs"));

const presentationSrc = await readFile(join(root, "lib/presentation-state.mjs"), "utf8");
const publicPresentation = await readFile(join(root, "public/presentation-state.mjs"), "utf8");
assert.match(publicPresentation, /from\s+["']\.\/shop-model\.mjs\?v=[a-f0-9]+["']/);
assert.doesNotMatch(publicPresentation, /from\s+["']\.\/shop-model\.mjs["']/);

assert.match(client, /from\s+["']\/presentation-state\.mjs\?v=[a-f0-9]+["']/);

const presentationImportBlock = importBlockForPublicModule(client, "presentation-state.mjs");
const presentationImportNames = parseImportBindingNames(presentationImportBlock);
for (const name of [
  "createUi",
  "filterSortProducts",
  "productViewSignature",
  "compareMaterials",
  "compareCustomers",
  "compareProduction",
  "materialSortMode",
  "defaultMaterialSortDir",
  "defaultCustSortDir",
  "ORDER_STATUSES",
  "PAY_STATUSES",
  "DELIVERY_STATUSES",
  "recordItemCount",
  "statusRank",
]) {
  assert.ok(presentationImportNames.includes(name), name + " must be imported");
}
```

Also assert `scripts/prebuild.mjs` mentions `presentation-state.mjs`.

- [ ] **Step 2: Run the extended client-modules test — expect FAIL**

Run: `node --test tests/client-modules.test.mjs`  
Expected: missing `public/presentation-state.mjs` and/or import.

- [ ] **Step 3: Wire `scripts/prebuild.mjs`**

Alongside the existing module reads:

```js
const presentationSource = await readFile("lib/presentation-state.mjs", "utf8");
const presentationHash = createHash("sha256").update(presentationSource).digest("hex").slice(0, 12);
```

When writing public copy, rewrite the shop-model import:

```js
const presentationPublic = presentationSource.replace(
  /from\s+["']\.\/shop-model\.mjs["']/,
  `from ${JSON.stringify("./shop-model.mjs?v=" + modelHash)}`,
);
if (presentationPublic === presentationSource) {
  console.error("prebuild: presentation-state.mjs must import ./shop-model.mjs");
  process.exit(1);
}
await writeFile("public/presentation-state.mjs", presentationPublic);
```

Add to the imports concatenation:

```js
moduleImportBlock("/presentation-state.mjs", presentationHash, exportNames(presentationSource));
```

Use `exportNames(presentationSource)` (source tree text), not the rewritten public text — export forms are unchanged.

- [ ] **Step 4: `.gitignore`** — add `/public/presentation-state.mjs`

- [ ] **Step 5: `scripts/pglite-dev.mjs` `needsBuild`** — add `/^lib\/presentation-state\.mjs$/`

- [ ] **Step 6: Re-run `node --test tests/client-modules.test.mjs` — expect PASS**

- [ ] **Step 7: Commit (optional)**

---

### Task 3: Delete inlined bodies from `webapp/index.html`

**Files:**
- Modify: `webapp/index.html`

**Interfaces:**
- Consumes: named imports generated by prebuild
- Produces: client that still boots; local wrappers only where needed

- [ ] **Step 1: Replace `var ui = { … }` with `var ui = createUi();`**

Near the old literal (today ~line 8171). Remove the object literal entirely.

- [ ] **Step 2: Remove local status arrays and `recordItemCount`**

Delete:

```js
var ORDER_STATUSES = ["Pending", "Quote Sent"];
var PAY_STATUSES = ["Pending", "DP paid", "Fully Paid"];
var DELIVERY_STATUSES = ["Pending", "Booking", "In transit", "Delivered"];
```

and the local `function recordItemCount`. Imported bindings replace them. Keep using the same names at call sites.

In `custInit`, the `if (ui.custDpMonthKey === undefined) ui.custDpMonthKey = "";` line may stay (harmless) or be removed — prefer remove once `createUi` always sets it.

- [ ] **Step 3: Replace product helpers**

Delete local `visibleProducts` body; keep:

```js
function visibleProducts() {
  return filterSortProducts(state.products, ui);
}
```

Delete local `function productViewSignature() { … }`. In `renderProducts`, call the imported function with explicit args (see Export surface).

- [ ] **Step 4: Replace material helpers**

Delete local `materialSortMode`, `defaultMaterialSortDir`, `compareMaterials`. Update call sites:

- `materialSortMode()` → `materialSortMode(ui)` (three sites: `visibleFilaments`, `syncMaterialSortHeaders`, materials click handler).

- [ ] **Step 5: Replace customer / production compare helpers**

Delete local `defaultCustSortDir`, `statusRank`, `compareCustomers`, `compareProduction`.

Update production sorts:

- `rows.sort(compareProduction)` → `rows.sort(function (a, b) { return compareProduction(a, b, ui.prodSort || "delivery-asc"); })`
- Any other `compareProduction(a, b)` → pass `ui.prodSort || "delivery-asc"`.

`visibleRecords` already calls `compareCustomers(a, b, ui.custSort || "date-asc")` — unchanged.

- [ ] **Step 6: Assert no leftover local definitions**

```js
// these must NOT remain as local function/var declarations in the script:
// function materialSortMode
// function compareMaterials
// function productViewSignature
// function compareCustomers
// function compareProduction
// function defaultMaterialSortDir
// function defaultCustSortDir
// function statusRank
// function recordItemCount
// var ORDER_STATUSES / PAY_STATUSES / DELIVERY_STATUSES
```

A quick check: `rg -n "^  function (materialSortMode|compareMaterials|productViewSignature|compareCustomers|compareProduction|defaultMaterialSortDir|defaultCustSortDir|statusRank|recordItemCount)\\(" webapp/index.html` must be empty. `visibleProducts` wrapper may remain.

- [ ] **Step 7: `node scripts/prebuild.mjs` then `node --test tests/presentation-state.test.mjs tests/client-modules.test.mjs tests/ui-sorting-and-texts.test.mjs`**

Expected: PASS. Fix any source-text tests that anchored on inlined function bodies (update to `lib/presentation-state.mjs` or the wrapper).

- [ ] **Step 8: Commit (optional)**

---

### Task 4: Docs resume + full suite

**Files:**
- Modify: `docs/ui-ux-and-architecture-plan.md`

- [ ] **Step 1: Update the architecture plan**

- Status line: Phase 2 steps 1–3 done; next is step 4 (decision 4) / step 5.
- Remaining gaps: mark step 3 done; next code step is **5** if decision 4 stays deferred, else **4**.
- Phase 2 table row 3: mark done with date **2026-12-02** (or today’s date if this lands later).
- Resuming / one-line summary: step 3 done; Decision 4 still open; **Next** = step 5 (single commit point) unless decision 4 is taken.
- Note that `ORDER_STATUSES` / `PAY_STATUSES` / `DELIVERY_STATUSES` now live in `lib/presentation-state.mjs` (imported into the client).

- [ ] **Step 2: Run full `npm test`**

Hold ≥ baseline. Record the new pass count in the plan status if it moved.

- [ ] **Step 3: Optional browser smoke on `:3999`**

If `pg:dev` is already running with code `test`: open `/products`, confirm expand/collapse and search do not blow away focus on a labor keystroke (anti-flicker). Skip if the copy is unavailable — unit tests own the signature contract.

- [ ] **Step 4: Commit (optional)**

---

## Self-review

1. **Spec coverage:** Step 3 asks for `ui`, sort/filter helpers, `productViewSignature` — Tasks 1–3 cover them. DOM sync helpers explicitly excluded.
2. **Placeholders:** None — export surface, test code, and prebuild rewrite are concrete.
3. **Types/names:** `filterSortProducts` is the extracted name; client keeps `visibleProducts` wrapper. Imported `productViewSignature` is called with five args; no local shadow.
4. **Cache:** Public presentation module must import `./shop-model.mjs?v=<hash>` so a shop-model edit busts the dependent module graph.

---

## Execution handoff

Plan saved to `docs/superpowers/plans/2026-12-02-phase2-step3-presentation-state.md`.

Continuing with **Subagent-Driven** execution (recommended) because you asked to keep working on this track after Stage A.
