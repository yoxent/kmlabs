# Phase 2 step 4 tranche — products domain

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking. Commit only if the user asks.

**Goal:** Extract catalog identity (add / insertDuplicate / remove) and duplicate-name helpers into `lib/domain-products.mjs`, with thin client wrappers that still build seeds and own tombstones/UI.

**Architecture:** Pure in-place mutators on the `products` array; client supplies fully built records (`uid`, blanks, labor default, deep-clone). Prebuild copies the module with no shop-model rewrite. Domain lookup is `findCatalogProduct` so the client `findProduct(id)` wrapper and auto-imports do not collide.

**Tech Stack:** Node test runner, flat `lib/domain-*.mjs` → `public/` via `scripts/prebuild.mjs`, shop client in `webapp/index.html`.

**Spec:** `docs/superpowers/specs/2026-12-02-domain-products-design.md`

## Global Constraints

- Never live shop; `npm run verify` + section-URL e2e if prebuild touched.
- Hold floor (≥**698** before this tranche).
- No cascade on delete (quotes / rateSets / orderFormBase / materials stay untouched).
- Nested part/material edits, discounts, print-qty, status stamps stay out.
- `DEFAULT_NEW_PRODUCT_LABOR` and duplicate deep-clone stay in `webapp/index.html` (`tests/ui-sorting-and-texts.test.mjs` asserts them).

## File map

| File | Role |
|---|---|
| `lib/domain-products.mjs` | Name helpers + catalog list mutators |
| `tests/domain-products.test.mjs` | Unit tests |
| `package.json` | Register test file |
| `scripts/prebuild.mjs` | Hash, import block, copy to `public/` (no shop-model rewrite) |
| `tests/client-modules.test.mjs` | Assert wire |
| `.gitignore` | `/public/domain-products.mjs` |
| `webapp/index.html` | Thin wrappers; remove moved helpers |
| Docs / AGENTS | Mark landed; re-derive pass count |

---

### Task 1: Domain module + unit tests

**Files:**
- Create: `lib/domain-products.mjs`
- Create: `tests/domain-products.test.mjs`
- Modify: `package.json` (`test` script — append `tests/domain-products.test.mjs`)

**Interfaces:**
- Consumes: nothing
- Produces:
  - `productNameKey(name) → string`
  - `copyProductName(products, sourceName) → string`
  - `duplicateProductIds(products) → { [id]: true }`
  - `findCatalogProduct(products, id) → product | null`
  - `addProduct(products, product) → { ok, product?, reason? }`
  - `insertDuplicate(products, sourceId, copy) → { ok, product?, reason? }`
  - `removeProduct(products, id) → { ok, deletedId?, reason? }`

- [x] **Step 1: Write failing tests**

Create `tests/domain-products.test.mjs`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import {
  productNameKey,
  copyProductName,
  duplicateProductIds,
  findCatalogProduct,
  addProduct,
  insertDuplicate,
  removeProduct,
} from "../lib/domain-products.mjs";

test("productNameKey trims and lowercases", () => {
  assert.equal(productNameKey("  Case  "), "case");
  assert.equal(productNameKey(null), "");
});

test("copyProductName adds _copy until free; empty stem uses Untitled product", () => {
  const products = [{ id: "a", name: "Case" }, { id: "b", name: "Case_copy" }];
  assert.equal(copyProductName(products, "Case"), "Case_copy_copy");
  assert.equal(copyProductName([], ""), "Untitled product_copy");
  assert.equal(copyProductName([], "  "), "Untitled product_copy");
});

test("duplicateProductIds flags every id sharing a name key", () => {
  const products = [
    { id: "a", name: "Case" },
    { id: "b", name: " case " },
    { id: "c", name: "Lid" },
  ];
  const ids = duplicateProductIds(products);
  assert.equal(ids.a, true);
  assert.equal(ids.b, true);
  assert.equal(ids.c, undefined);
});

test("findCatalogProduct looks up by id", () => {
  const products = [{ id: "p1", name: "A" }];
  assert.equal(findCatalogProduct(products, "p1").name, "A");
  assert.equal(findCatalogProduct(products, "nope"), null);
  assert.equal(findCatalogProduct(null, "p1"), null);
});

test("addProduct unshifts and refuses missing id", () => {
  const products = [{ id: "old", name: "Old" }];
  const product = { id: "new", name: "_New product" };
  const result = addProduct(products, product);
  assert.equal(result.ok, true);
  assert.equal(products[0], product);
  assert.equal(products.length, 2);
  assert.equal(addProduct(products, { name: "x" }).reason, "missing-product");
  assert.equal(addProduct(null, product).ok, false);
});

test("insertDuplicate splices after source; missing source fails", () => {
  const products = [
    { id: "a", name: "A" },
    { id: "b", name: "B" },
  ];
  const copy = { id: "a2", name: "A_copy" };
  const result = insertDuplicate(products, "a", copy);
  assert.equal(result.ok, true);
  assert.deepEqual(
    products.map(function (p) {
      return p.id;
    }),
    ["a", "a2", "b"],
  );
  assert.equal(insertDuplicate(products, "missing", { id: "x" }).reason, "missing");
  assert.equal(insertDuplicate(products, "a", { name: "no-id" }).reason, "missing-product");
});

test("removeProduct splices in place and returns deletedId", () => {
  const products = [
    { id: "a", name: "A" },
    { id: "b", name: "B" },
    { id: "c", name: "C" },
  ];
  const same = products;
  const result = removeProduct(products, "b");
  assert.equal(result.ok, true);
  assert.equal(result.deletedId, "b");
  assert.equal(products, same);
  assert.deepEqual(
    products.map(function (p) {
      return p.id;
    }),
    ["a", "c"],
  );
  assert.equal(removeProduct(products, "nope").reason, "missing");
});
```

- [x] **Step 2: Run tests — expect FAIL** (module missing)

Run: `node --test tests/domain-products.test.mjs`  
Expected: fail to resolve `../lib/domain-products.mjs`

- [x] **Step 3: Implement `lib/domain-products.mjs`**

```js
export function productNameKey(name) {
  return String(name || "").trim().toLowerCase();
}

export function copyProductName(products, sourceName) {
  const stem = String(sourceName || "").trim() || "Untitled product";
  const taken = {};
  const list = Array.isArray(products) ? products : [];
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (p) taken[productNameKey(p.name)] = true;
  }
  let name = stem + "_copy";
  while (taken[productNameKey(name)]) name += "_copy";
  return name;
}

export function duplicateProductIds(products) {
  const counts = {};
  const list = Array.isArray(products) ? products : [];
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (!p) continue;
    const key = productNameKey(p.name);
    counts[key] = (counts[key] || 0) + 1;
  }
  const ids = {};
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (!p || !p.id) continue;
    if (counts[productNameKey(p.name)] > 1) ids[p.id] = true;
  }
  return ids;
}

export function findCatalogProduct(products, id) {
  if (!Array.isArray(products) || !id) return null;
  for (let i = 0; i < products.length; i++) {
    if (products[i] && products[i].id === id) return products[i];
  }
  return null;
}

export function addProduct(products, product) {
  if (!Array.isArray(products)) return { ok: false, reason: "missing-products" };
  if (!product || typeof product !== "object" || typeof product.id !== "string" || !product.id) {
    return { ok: false, reason: "missing-product" };
  }
  products.unshift(product);
  return { ok: true, product: product };
}

export function insertDuplicate(products, sourceId, copy) {
  if (!Array.isArray(products)) return { ok: false, reason: "missing-products" };
  if (!sourceId) return { ok: false, reason: "missing" };
  if (!copy || typeof copy !== "object" || typeof copy.id !== "string" || !copy.id) {
    return { ok: false, reason: "missing-product" };
  }
  let at = -1;
  for (let i = 0; i < products.length; i++) {
    if (products[i] && products[i].id === sourceId) {
      at = i;
      break;
    }
  }
  if (at < 0) return { ok: false, reason: "missing" };
  products.splice(at + 1, 0, copy);
  return { ok: true, product: copy };
}

export function removeProduct(products, id) {
  if (!Array.isArray(products)) return { ok: false, reason: "missing-products" };
  if (!id) return { ok: false, reason: "missing-id" };
  let at = -1;
  for (let i = 0; i < products.length; i++) {
    if (products[i] && products[i].id === id) {
      at = i;
      break;
    }
  }
  if (at < 0) return { ok: false, reason: "missing" };
  products.splice(at, 1);
  return { ok: true, deletedId: id };
}
```

- [x] **Step 4: Run tests — expect PASS**

Run: `node --test tests/domain-products.test.mjs`  
Expected: all tests pass

- [x] **Step 5: Register in `package.json`**

Append `tests/domain-products.test.mjs` to the `test` script list (after `tests/domain-colorways.test.mjs` if present).

---

### Task 2: Prebuild + client wire

**Files:**
- Modify: `scripts/prebuild.mjs`
- Modify: `tests/client-modules.test.mjs`
- Modify: `.gitignore`
- Modify: `webapp/index.html`

**Interfaces:**
- Consumes: Task 1 exports
- Produces: served `/domain-products.mjs?v=…` imports; client wrappers

- [x] **Step 1: Wire prebuild** (mirror `domain-quote-lines` — copy source as-is, no shop-model rewrite)

In `scripts/prebuild.mjs`:
- `readFile("lib/domain-products.mjs")`
- hash + `moduleImportBlock("/domain-products.mjs", …)`
- `await writeFile("public/domain-products.mjs", domainProductsSource);` with comment that there is no shop-model import

- [x] **Step 2: Extend `tests/client-modules.test.mjs` + `.gitignore`**

Assert `domain-products.mjs` in prebuild source, `public/` access after prebuild, public === lib source, client import `from "/domain-products.mjs?v=…"`, import names include:

`productNameKey`, `copyProductName`, `duplicateProductIds`, `findCatalogProduct`, `addProduct`, `insertDuplicate`, `removeProduct`

Add `/public/domain-products.mjs` to `.gitignore` next to the other domain entries.

- [x] **Step 3: Thin `webapp/index.html`**

1. Remove local `productNameKey`, `copyProductName`, `duplicateProductIds` function bodies (imports supply them).
2. Replace local `findProduct` body with:

```js
function findProduct(id) {
  return findCatalogProduct(state.products, id);
}
```

3. Replace add / duplicate / delete call sites:

```js
function applyAddProduct(product) {
  return addProduct(state.products, product);
}

function applyDuplicateProduct(sourceId, copy) {
  return insertDuplicate(state.products, sourceId, copy);
}

function applyRemoveProduct(id) {
  return removeProduct(state.products, id);
}
```

- `#btnAddProduct` handler: build `p` as today → `applyAddProduct(p)` → on ok: `ui.open`, `commit`, `render`, focus (unchanged).
- `duplicateProduct(id)`: keep deep-clone + `copyProductName(state.products, source.name)` + labor default → `applyDuplicateProduct(id, copy)` → on ok: `ui.open`, `commit`, `render`, focus, toast. On `!ok` return early (no toast).
- Delete confirm `onConfirm`: `var result = applyRemoveProduct(id); if (!result.ok) return;` then `delete ui.open[id]; rememberDeletedProduct(result.deletedId); commit(); render(); toast(...)`. **Do not** reassign `state.products = filter(...)`.

4. `syncProductNameFlags` keeps using imported `duplicateProductIds(state.products)`.

5. Leave `DEFAULT_NEW_PRODUCT_LABOR`, blank builders, `rememberDeletedProduct`, and labor ternary strings untouched so `tests/ui-sorting-and-texts.test.mjs` still matches.

- [x] **Step 4: Run client-modules + domain + ui-sorting tests**

```bash
node --test tests/domain-products.test.mjs tests/client-modules.test.mjs tests/ui-sorting-and-texts.test.mjs
```

Expected: pass

---

### Task 3: Docs + verify

**Files:**
- Modify: `docs/ui-ux-and-architecture-plan.md`
- Modify: `docs/superpowers/specs/2026-12-02-domain-extraction-design.md`
- Modify: `docs/superpowers/specs/2026-12-02-domain-products-design.md` (status → implemented)
- Modify: `AGENTS.md` Learned Workspace Facts (products landed; remaining step-4 list)

- [x] **Step 1: Mark products landed** in architecture plan step 4 list, baseline note, resume section; move products from “Next module” to “Landed” in domain-extraction design; set products design Status to implemented.

- [x] **Step 2: `npm run verify`**

Expected: all checks pass; record new pass count (was **698**). Update architecture baseline to the measured number.

- [x] **Step 3: Section-URL e2e** (prebuild touched)

```bash
npm run e2e -- e2e/smoke.spec.mjs -g "section URLs"
```

Expected: 9 passed

- [x] **Step 4: Check off plan boxes** in this file when done.

---

## Spec coverage (self-review)

| Spec requirement | Task |
|---|---|
| Name helpers + findCatalogProduct | 1 |
| add / insertDuplicate / remove in-place | 1 |
| No shop-model import / prebuild copy | 2 |
| Client builds seeds; labor strings stay | 2 |
| findProduct(id) wrapper; no findProduct export | 1–2 |
| Tombstone / ui.open / toast client-side | 2 |
| No cascade | 1 (removeProduct only splices) + tests |
| Docs + verify ≥698 + section e2e | 3 |
