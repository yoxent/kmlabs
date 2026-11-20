# Public order items Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let buyers add catalog products (with colors, per-part print text, and notes) on the public order form so Send creates a proper pending quote on Customers, while product parts gain `isPrintText` that also drives Quotation.

**Architecture:** Server-built lines. A narrow public catalog endpoint exposes only `showInOrderForm` products. The browser keeps a multi-item cart. `POST /api/orders` accepts buyer fields plus item intents; the server re-reads shop state, validates eligibility/colors/print text, and builds quote lines with authoritative prices via `deriveRates` + `pieceCost`.

**Tech Stack:** Next.js App Router API routes, shared `.mjs` helpers (`lib/public-order.mjs`, new `lib/public-catalog.mjs`, `lib/quote-print.mjs`), `webapp/index.html` shop/order UI, Node test runner (`node --test`).

**Spec:** `docs/superpowers/specs/2026-11-20-public-order-items-design.md`

## Global Constraints

- Public access: catalog read + append pending quote only; never return full `app_state` or cost rates.
- Client never supplies authoritative `unitPrice`, color name/hex, or product name; server copies those from shop state.
- Packing and shipping stay `0` on public create; quote-level `notes` stay `""`.
- Delivery mode required: `Courier` | `Grab` | `Lalamove`.
- Send order requires at least one cart item.
- Public orders use one color set per line (no multi-colorway splits).
- `isPrintText` defaults `false`; drives Products, Quotation, and the public form.
- Prefer TDD for `lib/*.mjs` and API builders; UI changes in `webapp/index.html` verified manually + existing patterns.
- Do not commit unless the user explicitly asks (repo rule overrides plan commit checkboxes — treat commit steps as optional).

---

## File map

| File | Responsibility |
|------|----------------|
| `lib/public-catalog.mjs` | Build sanitized catalog from shop state; filter `showInOrderForm`; strip costs |
| `lib/public-order.mjs` | Extend `buildPublicOrder` for deliveryMode + items; server line construction |
| `lib/quote-print.mjs` | Shared `normalizePrintTexts`, legacy `printText` migration helpers |
| `app/api/orders/catalog/route.ts` | `GET` public catalog |
| `app/api/orders/route.ts` | Pass items + deliveryMode; raise body size; read state for products/inputs |
| `tests/public-catalog.test.mjs` | Catalog filter and shape |
| `tests/public-order.test.mjs` | Extend for deliveryMode, items, rejections |
| `tests/quote-print.test.mjs` | printTexts normalize + migration |
| `package.json` | Add new test files to `npm test` |
| `webapp/index.html` | `isPrintText` UI; Quotation printTexts/notes; order form cart + modal + delivery mode |

---

### Task 1: `isPrintText` on product parts

**Files:**
- Modify: `webapp/index.html` (`normalizePart`, part row HTML, change handler, `blankPart`, `duplicateProduct`)
- Test: manual Products tab (no dedicated part unit test file today)

**Interfaces:**
- Produces: `part.isPrintText === true | false` (default false) on every normalized part

- [ ] **Step 1: Extend `normalizePart`**

In `normalizePart`, after `assemblyBasis`, add:

```js
isPrintText: p && p.isPrintText === true,
```

- [ ] **Step 2: Default new/duplicated parts**

In `blankPart`, set `isPrintText: false`.
In `duplicateProduct` part copy, set `isPrintText: part.isPrintText === true`.

- [ ] **Step 3: Products UI checkbox**

In the pair-line render (print-time columns for a part), add a checkbox after assembly basis (or in the trailing actions cell):

```html
<label class="check-inline check-dot" for="pit-{partId}">
  <input type="checkbox" id="pit-{partId}"
    data-field="part:{productId}:{partId}:isPrintText"
    {checked if part.isPrintText} />
  <!-- fieldTip("Print text", "Buyer and quotation can enter the words printed on this part.", true) -->
</label>
```

Wire `change` on `plist` like `roundPrice`:

```js
if (bits[0] === "part" && bits[3] === "isPrintText") {
  var prod = findProduct(bits[1]);
  var part = prod && findPart(prod, bits[2]);
  if (!part) return;
  part.isPrintText = !!el.checked;
  save();
  return;
}
```

- [ ] **Step 4: Verify manually**

Run: `npm run dev`
Open Products → expand a product → toggle Print text on a part → refresh → flag persists. New part defaults off. Duplicate copies the flag.

- [ ] **Step 5: Commit (optional — only if user asked)**

```bash
git add webapp/index.html
git commit -m "feat: add isPrintText flag on product parts"
```

---

### Task 2: Shared printTexts helpers + quote line fields

**Files:**
- Create: `lib/quote-print.mjs`
- Create: `tests/quote-print.test.mjs`
- Modify: `package.json` (`test` script)
- Modify: `webapp/index.html` (`normalizeQuoteLine`)

**Interfaces:**
- Produces:
  - `normalizePrintTexts(raw) -> [{ part: string, text: string }]`
  - `migrateLegacyPrintText(line, productParts) -> printTexts array | undefined`
  - Quote line fields: `printTexts`, `notes` (optional string)

- [ ] **Step 1: Write failing tests**

Create `tests/quote-print.test.mjs`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import { normalizePrintTexts, migrateLegacyPrintText } from "../lib/quote-print.mjs";

test("normalizePrintTexts drops empty and trims", () => {
  assert.deepEqual(
    normalizePrintTexts([
      { part: " Curve ", text: "  Hi  " },
      { part: "X", text: "   " },
      null,
    ]),
    [{ part: "Curve", text: "Hi" }],
  );
});

test("migrateLegacyPrintText maps single flagged part", () => {
  const parts = [
    { name: "Case", isPrintText: false },
    { name: "Curve", isPrintText: true },
  ];
  assert.deepEqual(
    migrateLegacyPrintText({ printText: "Hello" }, parts),
    [{ part: "Curve", text: "Hello" }],
  );
});

test("migrateLegacyPrintText keeps unlabeled entry when not exactly one flag", () => {
  assert.deepEqual(
    migrateLegacyPrintText({ printText: "Hello" }, [
      { name: "A", isPrintText: true },
      { name: "B", isPrintText: true },
    ]),
    [{ part: "", text: "Hello" }],
  );
});
```

- [ ] **Step 2: Run tests — expect FAIL**

Run: `node --test tests/quote-print.test.mjs`
Expected: FAIL (module missing)

- [ ] **Step 3: Implement `lib/quote-print.mjs`**

```js
export function normalizePrintTexts(raw) {
  if (!Array.isArray(raw)) return [];
  var out = [];
  raw.forEach(function (row) {
    if (!row || typeof row !== "object") return;
    var text = String(row.text ?? "").replace(/\r\n/g, "\n").trim();
    if (!text) return;
    var part = typeof row.part === "string" ? row.part.trim() : "";
    out.push({ part: part, text: text });
  });
  return out;
}

export function migrateLegacyPrintText(line, productParts) {
  if (!line || typeof line.printText !== "string") return undefined;
  var text = String(line.printText).replace(/\r\n/g, "\n").trim();
  if (!text) return undefined;
  var flagged = (productParts || []).filter(function (p) {
    return p && p.isPrintText === true;
  });
  if (flagged.length === 1) {
    var name = typeof flagged[0].name === "string" ? flagged[0].name.trim() : "";
    return [{ part: name, text: text }];
  }
  return [{ part: "", text: text }];
}
```

- [ ] **Step 4: Run tests — expect PASS**

Run: `node --test tests/quote-print.test.mjs`
Expected: PASS

- [ ] **Step 5: Wire `normalizeQuoteLine` in `webapp/index.html`**

The shop script cannot import `.mjs` directly. Keep `lib/quote-print.mjs` as the tested server source of truth; mirror the two functions in the shop script next to `normalizeQuoteLine` and keep them in sync.

In `normalizeQuoteLine` add:

```js
notes: typeof l.notes === "string" ? l.notes : "",
printTexts: Array.isArray(l.printTexts) ? normalizePrintTexts(l.printTexts) : [],
printText: typeof l.printText === "string" ? l.printText : undefined,
```

When a Quotation line is rendered and `printTexts` is empty but `printText` exists, call `migrateLegacyPrintText(line, product.parts)` once and assign `line.printTexts`.

Update `package.json` test script to include:

`tests/quote-print.test.mjs` and `tests/public-catalog.test.mjs`

- [ ] **Step 6: Commit (optional)**

```bash
git add lib/quote-print.mjs tests/quote-print.test.mjs package.json webapp/index.html
git commit -m "feat: normalize quote line printTexts and notes"
```

---

### Task 3: Public catalog builder + GET route

**Files:**
- Create: `lib/public-catalog.mjs`
- Create: `tests/public-catalog.test.mjs`
- Create: `app/api/orders/catalog/route.ts`

**Interfaces:**
- Consumes: shop `state.products`, `state.inputs` filaments
- Produces: `buildPublicCatalog(state) -> { products: PublicProduct[] }`
- `PublicProduct`: `{ id, name, unitPrice, parts: [{ id, name, isPrintText, materialId, colors: [{ id, name, hex }] }] }`
- Colors: only `inStock !== false`; no spool prices

- [ ] **Step 1: Write failing tests**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { buildPublicCatalog } from "../lib/public-catalog.mjs";

const filament = {
  id: "pla",
  name: "PLA",
  colors: [
    { id: "c1", name: "Red", hex: "#ff0000", inStock: true },
    { id: "c2", name: "Blue", hex: "#0000ff", inStock: false },
  ],
};

test("catalog only includes showInOrderForm products", () => {
  const cat = buildPublicCatalog({
    inputs: { filaments: [filament], targetMarginPct: 40 },
    products: [
      {
        id: "p1",
        name: "Hidden",
        showInOrderForm: false,
        parts: [{ id: "t1", name: "A", materialId: "pla", isPrintText: false }],
      },
      {
        id: "p2",
        name: "Shown",
        showInOrderForm: true,
        parts: [{ id: "t2", name: "Curve", materialId: "pla", isPrintText: true }],
      },
    ],
  });
  assert.equal(cat.products.length, 1);
  assert.equal(cat.products[0].id, "p2");
  assert.equal(cat.products[0].parts[0].isPrintText, true);
  assert.deepEqual(
    cat.products[0].parts[0].colors.map((c) => c.id),
    ["c1"],
  );
  assert.equal(cat.products[0].parts[0].colors[0].hex, "#ff0000");
});
```

- [ ] **Step 2: Run — expect FAIL**

Run: `node --test tests/public-catalog.test.mjs`
Expected: FAIL

- [ ] **Step 3: Implement `buildPublicCatalog`**

Use `filamentsFromInputs`, `normalizeHex`, `pieceCost`, `deriveRates` from `shop-model.mjs`.

```js
import {
  deriveRates,
  filamentsFromInputs,
  normalizeHex,
  pieceCost,
} from "./shop-model.mjs";

function unitPriceFor(product, inputs) {
  var totals = pieceCost(product, deriveRates(inputs || {}));
  if (!totals || totals.totalLoss) return null;
  var n = Number(totals.priceAtMargin);
  if (!isFinite(n)) return null;
  if (product && product.roundPrice) n = Math.round(n);
  return Math.round(n * 100) / 100;
}

export function buildPublicCatalog(state) {
  var inputs = (state && state.inputs) || {};
  var filaments = filamentsFromInputs(inputs);
  var byId = {};
  filaments.forEach(function (f) {
    if (f && f.id) byId[f.id] = f;
  });
  var products = [];
  (Array.isArray(state && state.products) ? state.products : []).forEach(function (p) {
    if (!p || p.showInOrderForm !== true) return;
    if (typeof p.id !== "string" || !p.id) return;
    var parts = [];
    (Array.isArray(p.parts) ? p.parts : []).forEach(function (part) {
      if (!part || typeof part.id !== "string") return;
      var matId = typeof part.materialId === "string" ? part.materialId : "";
      var fil = byId[matId];
      var colors = [];
      (fil && Array.isArray(fil.colors) ? fil.colors : []).forEach(function (c) {
        if (!c || c.inStock === false) return;
        var hex = normalizeHex(c.hex);
        if (!hex || typeof c.id !== "string") return;
        colors.push({
          id: c.id,
          name: typeof c.name === "string" && c.name.trim() ? c.name.trim() : hex,
          hex: hex,
        });
      });
      parts.push({
        id: part.id,
        name: typeof part.name === "string" && part.name.trim() ? part.name.trim() : "Part",
        isPrintText: part.isPrintText === true,
        materialId: matId,
        colors: colors,
      });
    });
    products.push({
      id: p.id,
      name: typeof p.name === "string" && p.name.trim() ? p.name.trim() : "Product",
      unitPrice: unitPriceFor(p, inputs),
      parts: parts,
    });
  });
  return { products: products };
}
```

- [ ] **Step 4: Run tests — PASS**

- [ ] **Step 5: Add `app/api/orders/catalog/route.ts`**

```ts
import { configuredCode } from "../../../../lib/auth";
import { buildPublicCatalog } from "../../../../lib/public-catalog.mjs";
import { readState } from "../../../../lib/state";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const noStore = { "cache-control": "no-store" };

export async function GET() {
  if (configuredCode() === "") {
    return Response.json(
      { message: "The shop isn't accepting orders yet." },
      { status: 503, headers: noStore },
    );
  }
  const current = await readState();
  const catalog = buildPublicCatalog(current?.state ?? {});
  return Response.json(catalog, { status: 200, headers: noStore });
}
```

- [ ] **Step 6: Smoke the route**

With `npm run dev`, open `GET /api/orders/catalog` (no auth). Expect JSON `{ products: [...] }` with only flagged products.

- [ ] **Step 7: Commit (optional)**

```bash
git add lib/public-catalog.mjs tests/public-catalog.test.mjs app/api/orders/catalog/route.ts package.json
git commit -m "feat: add public order catalog endpoint"
```

---

### Task 4: Extend `buildPublicOrder` for delivery mode + server-built lines

**Files:**
- Modify: `lib/public-order.mjs`
- Modify: `tests/public-order.test.mjs`
- Modify: `app/api/orders/route.ts`

**Interfaces:**
- Consumes: filaments/`pieceCost`/`deriveRates`; `normalizePrintTexts`
- Changes: `buildPublicOrder(input, today, id, savedAt, shopState)` — fifth arg is shop state
- Item intent: `{ productId, qty, colors: [{ partId, colorId }], printTexts: [{ partId, text }], notes? }`
- Rejects: missing deliveryMode, zero items, hidden product, bad color, missing print text

- [ ] **Step 1: Extend tests**

Update the local `order()` helper to accept shop state and pass a valid `deliveryMode` + `items` for happy-path tests that previously assumed empty lines.

Add fixtures and cases for:

- `deliveryMode` required and stored (`Grab`)
- one line with qty, notes, `unitPrice > 0`, packing/shipping `0`
- reject hidden product id
- reject missing print text for `isPrintText` part
- reject `items: []`

See `docs/superpowers/specs/2026-11-20-public-order-items-design.md` for acceptance wording.

- [ ] **Step 2: Run — expect FAIL**

- [ ] **Step 3: Implement builder changes in `lib/public-order.mjs`**

1. Validate buyer fields as today.
2. Validate `deliveryMode` against `["Courier","Grab","Lalamove"]`.
3. Require `Array.isArray(items) && items.length >= 1`.
4. For each item, find product with matching id and `showInOrderForm === true`.
5. `qty = max(1, round(num))`.
6. For each part: if material has any in-stock colors, require a matching `colorId`; copy name/hex/materialId/part name into `colors[]`.
7. For each part with `isPrintText`, require non-empty text; push `{ part: part.name, text }`.
8. `unitPrice` from `pieceCost`/`deriveRates` (same as catalog).
9. `materialIds` = unique part material ids; `production` = short summary string.
10. `notes` = trimmed string (cap ~400).
11. Ignore client unitPrice/name/hex.
12. Set `deliveryMode` on quote; `lines` = built lines.

In `app/api/orders/route.ts`:

- Raise body limit from `4000` to `100000`.
- Move `buildPublicOrder` into the write attempt loop so it receives the same `current.state` being merged.
- Pass `shopState` as the fifth argument.

- [ ] **Step 4: Run `node --test tests/public-order.test.mjs` — PASS**

- [ ] **Step 5: Commit (optional)**

```bash
git add lib/public-order.mjs tests/public-order.test.mjs app/api/orders/route.ts
git commit -m "feat: build public order lines from shop catalog"
```

---

### Task 5: Quotation UI — printTexts + line notes; remove free + Add text

**Files:**
- Modify: `webapp/index.html` (line print panel, normalize/render, input handlers)

**Interfaces:**
- Consumes: `part.isPrintText`, `line.printTexts`, `line.notes`
- Produces: Quotation fields per flagged part; optional line notes textarea

- [ ] **Step 1: Replace `linePrintPanelHtml`**

- If product for `line.productId` has zero `isPrintText` parts: return `""` (no print UI).
- Else render one textarea per flagged part (`data-lf="printTextPart"`, `data-part="PartName"`).
- Remove `data-line-print-add` / “+ Add text” unconstrained flow.
- On input, update `line.printTexts` (upsert by part name).

- [ ] **Step 2: Legacy migration on render**

When rendering a line, if `printTexts` is empty and `typeof line.printText === "string"`, set `line.printTexts = migrateLegacyPrintText(line, parts)` once.

- [ ] **Step 3: Line notes field**

Add optional notes textarea on each quote line (near print/colors), bound to `line.notes`.

- [ ] **Step 4: Update Production helpers that read print text**

`linePrintShown` / keys that used `line.printText`: prefer joining `printTexts` texts (for example `printTexts.map(t => t.text).filter(Boolean).join(" / ")`), fall back to `printText`.

- [ ] **Step 5: Manual verify**

- Product with no flags: Quotation line has no print UI.
- Product with flagged Curve: one print field labeled Curve.
- Old quote with only `printText` still shows text after load.

- [ ] **Step 6: Commit (optional)**

```bash
git add webapp/index.html
git commit -m "feat: drive quotation print text from part isPrintText"
```

---

### Task 6: Order form UI — delivery mode, cart, Add Order modal

**Files:**
- Modify: `webapp/index.html` (store form HTML, CSS, `orderWire`)

**Interfaces:**
- Consumes: `GET /api/orders/catalog`
- Produces: client cart `orderCart[]` intents matching POST `items` shape; Send posts buyer + deliveryMode + items

- [ ] **Step 1: Form fields**

In `#orderForm`, after address, before date needed, add required Delivery mode select (`Courier` / `Grab` / `Lalamove`).

Below date needed (before errors/submit): `#orderItemList`, button `#orderAddItem` (“Add item”).

- [ ] **Step 2: Modal markup**

Reuse confirm-modal patterns (`modal-overlay` / `modal-card`):

- Title: Add order / Edit order
- Product `<select id="orderModalProduct">`
- Dynamic `#orderModalBody` (qty, colors, print texts, notes)
- Buttons: Cancel, **Add Order**

- [ ] **Step 3: Catalog load**

On store show / first Add item: `GET /api/orders/catalog` → `orderCatalog = data.products || []`.

- [ ] **Step 4: Cart logic**

```js
var orderCart = []; // { key, productId, qty, colors, printTexts, notes }
```

- Add Order validates: product; qty ≥ 1; every part with colors requires colorId; every `isPrintText` part requires text.
- Push or replace by edit key; re-render list (name, qty, pencil, remove).
- Pencil opens modal with row filled.
- Send: if `orderCart.length < 1`, error “Add at least one product.”
- POST body includes `deliveryMode` and `items` mapped with `partId` keys from the catalog.

- [ ] **Step 5: Modal body refresh**

On product change, rebuild qty/colors/print/notes from selected catalog product (clear selections when product id changes; keep when editing same product).

- [ ] **Step 6: Manual E2E**

1. Mark a product Show on order form + Print text on one part; ensure in-stock colors.
2. Public form: add two items, edit one via pencil.
3. Send → receive KM number.
4. Unlock shop → Customers: buyer, delivery mode, lines, colors, print texts, notes; packing/shipping 0.

- [ ] **Step 7: Commit (optional)**

```bash
git add webapp/index.html
git commit -m "feat: multi-item public order form with Add Order modal"
```

---

### Task 7: Full regression

**Files:** none required beyond fixing failures

- [ ] **Step 1: Run full test suite**

Run: `npm test`
Expected: all listed tests PASS

- [ ] **Step 2: Spec coverage checklist**

Confirm against `docs/superpowers/specs/2026-11-20-public-order-items-design.md`:

- [ ] `isPrintText` on parts
- [ ] Quotation no free + Add text
- [ ] Catalog security
- [ ] POST server-built lines
- [ ] Delivery mode placement + required
- [ ] Min 1 product on Send
- [ ] Multi-item cart + pencil
- [ ] Per-line notes
- [ ] Packing/shipping 0

- [ ] **Step 3: Update design doc status** to `implemented` when done.

---

## Self-review (plan vs spec)

| Spec requirement | Task |
|------------------|------|
| `isPrintText` checkbox on parts | Task 1 |
| `printTexts` + migration | Task 2, 5 |
| Line `notes` | Task 2, 5, 6 |
| Public catalog | Task 3 |
| Server-built POST lines + security | Task 4 |
| Quotation streamlining | Task 5 |
| Order UI cart/modal/delivery/min-1 | Task 6 |
| Packing/shipping 0 | Task 4 |
| Tests | Tasks 2–4, 7 |

No TBD placeholders. `buildPublicOrder` gains `shopState` as 5th argument in Task 4. Catalog `unitPrice` is display-only; POST recomputes.
