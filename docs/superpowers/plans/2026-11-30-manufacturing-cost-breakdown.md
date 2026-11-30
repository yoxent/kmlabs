# Manufacturing cost breakdown Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an `i` button on the Customers Total manufacturing cost card that opens a modal with book-level Totals and Cost breakdown, recomputed from each quote's rate slot.

**Architecture:** `quoteManufacturingBreakdown` in `lib/shop-model.mjs` aggregates components via `pieceCost` + `productsWithRateSet` / slot rates (with an opaque "Recorded (product removed)" bucket). UI mirrors `demandOverlay` with two product-style `field-panel`s and a mismatch note when recomputed ≠ card `recordedCost`.

**Tech Stack:** Vanilla JS in `lib/shop-model.mjs` (injected into the client by `scripts/prebuild.mjs`) and `webapp/index.html`; `node:test` in `tests/shop-model.test.mjs` and light markup asserts in `tests/ui-sorting-and-texts.test.mjs`.

**Spec:** `docs/superpowers/specs/2026-11-30-manufacturing-cost-breakdown-design.md`

## Global Constraints

- Scope = `quotesForCustomerBook` (test quotes out).
- Split is recomputed from each quote's rate slot (+ product half); do not extend `costSnapshot` with components.
- Snapshotted + product gone → opaque `removed` bucket via `quoteLineCost`; do not invent Material/Machine.
- Page passes `fallback: { rates, products }` (open slot or live); model never reads `localStorage`.
- Totals rows: Total filament, Total print time, Manufacturing cost only (no Suggested selling price / Batch cost).
- Label `sect-tip` stays; `i` is for the numeric breakdown only.
- Do not change `recordProfitStats` rate basis in this plan.
- Do not commit unless the user explicitly asks (repo rule overrides plan commit checkboxes — treat commit steps as optional).

---

## File map

| File | Responsibility |
|------|----------------|
| `lib/shop-model.mjs` | `quoteManufacturingBreakdown`; split recovered floor into material/machine parts |
| `tests/shop-model.test.mjs` | Unit coverage for the breakdown rules |
| `webapp/index.html` | Card `has-action` + `custCostInfo`; `costOverlay` modal; wire/render |
| `tests/ui-sorting-and-texts.test.mjs` | Markup/CSS asserts for button + overlay ids |
| `docs/superpowers/specs/2026-11-30-manufacturing-cost-breakdown-design.md` | Mark status implemented when done |

---

### Task 1: `quoteManufacturingBreakdown` — empty book, happy path, test exclusion

**Files:**
- Modify: `lib/shop-model.mjs` (near `quoteProfitSummary` / `recordedOrderProductSummary`)
- Test: `tests/shop-model.test.mjs`

**Interfaces:**
- Consumes: `quotesForCustomerBook`, `findRateSetById` (via callback), `ratesFromSet` / `deriveRates`, `productsWithRateSet`, `pieceCost`, `quoteLineCost`, `lineCostIsSnapshotted`, `parseMaterialText`, `parseDurationText`
- Produces:
```js
quoteManufacturingBreakdown(quotes, findProduct, findRateSet, fallback)
// -> {
//   orders, grams, minutes,
//   material, machine, labor, design, hardware, finishing, packaging,
//   other, otherByLabel, failure, removed,
//   recomputedCost, recordedCost, slotsWithoutProducts
// }
// fallback: { rates, products }  // required object; rates from deriveRates/ratesFromSet, products array
```

- [ ] **Step 1: Write the failing tests**

Add to the import list in `tests/shop-model.test.mjs`:

```js
quoteManufacturingBreakdown,
```

Append near the profit / recorded-order summary tests (after the `recordedOrderProductSummary` block is fine):

```js
test("manufacturing breakdown of an empty book is zeros", () => {
  const out = quoteManufacturingBreakdown([], () => null, () => null, {
    rates: RATES2,
    products: [],
  });
  assert.equal(out.orders, 0);
  assert.equal(out.grams, 0);
  assert.equal(out.minutes, 0);
  assert.equal(out.material, 0);
  assert.equal(out.machine, 0);
  assert.equal(out.labor, 0);
  assert.equal(out.removed, 0);
  assert.equal(out.recomputedCost, 0);
  assert.equal(out.recordedCost, 0);
  assert.equal(out.slotsWithoutProducts, false);
});

test("manufacturing breakdown scales pieceCost by qty at the quote's rate slot", () => {
  const slot = {
    id: "rs1",
    name: "Slot",
    at: "2026-11-01T00:00:00.000Z",
    inputs: rateSetInputs({ filaments: [PLA] }),
    products: rateSetProducts([SIMPLE_PRODUCT]),
  };
  const quote = {
    id: "q1",
    rateSetId: "rs1",
    lines: [{ id: "l1", productId: "p1", qty: 3, unitPrice: 100 }],
  };
  const findP = (id) => (id === "p1" ? SIMPLE_PRODUCT : null);
  const findS = (id) => (id === "rs1" ? slot : null);
  const out = quoteManufacturingBreakdown([quote], findP, findS, {
    rates: RATES2,
    products: [SIMPLE_PRODUCT],
  });
  const folded = productsWithRateSet([SIMPLE_PRODUCT], slot.products)[0];
  const t = pieceCost(folded, ratesFromSet(slot));
  assert.equal(out.orders, 1);
  assert.equal(out.material, cents(t.material * 3));
  assert.equal(out.machine, cents(t.machine * 3));
  assert.equal(out.labor, cents(t.labor * 3));
  assert.equal(out.grams, (t.grams / t.successfulQuantity) * 3);
  assert.equal(out.minutes, (t.minutes / t.successfulQuantity) * 3);
  assert.equal(out.recomputedCost, out.material + out.machine + out.labor + out.design
    + out.hardware + out.finishing + out.packaging + out.other + out.failure + out.removed);
  assert.equal(out.slotsWithoutProducts, false);
});

test("a test quote stays out of the manufacturing breakdown", () => {
  const slot = {
    id: "rs1",
    inputs: rateSetInputs({ filaments: [PLA] }),
    products: rateSetProducts([SIMPLE_PRODUCT]),
  };
  const book = [
    { id: "q1", rateSetId: "rs1", isTest: true, lines: [{ productId: "p1", qty: 2, unitPrice: 50 }] },
  ];
  const out = quoteManufacturingBreakdown(
    book,
    (id) => (id === "p1" ? SIMPLE_PRODUCT : null),
    (id) => (id === "rs1" ? slot : null),
    { rates: RATES2, products: [SIMPLE_PRODUCT] }
  );
  assert.equal(out.orders, 0);
  assert.equal(out.recomputedCost, 0);
  assert.equal(out.recordedCost, 0);
});
```

Add a local helper in that test section (or reuse if one exists):

```js
function cents(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/shop-model.test.mjs`

Expected: FAIL — `quoteManufacturingBreakdown` is not exported / not a function.

- [ ] **Step 3: Implement the function (happy path + empty + test filter)**

In `lib/shop-model.mjs`, near `quoteProfitSummary`, add:

```js
function moneyCents(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function emptyManufacturingBreakdown() {
  return {
    orders: 0,
    grams: 0,
    minutes: 0,
    material: 0,
    machine: 0,
    labor: 0,
    design: 0,
    hardware: 0,
    finishing: 0,
    packaging: 0,
    other: 0,
    otherByLabel: {},
    failure: 0,
    removed: 0,
    recomputedCost: 0,
    recordedCost: 0,
    slotsWithoutProducts: false
  };
}

/* Book-level manufacturing split for the Customers info modal.
   Recomputes Material / Machine / Labor / extras from each quote's rate slot
   (and product half). recordedCost follows quoteLineCost (snapshots). See
   docs/superpowers/specs/2026-11-30-manufacturing-cost-breakdown-design.md. */
export function quoteManufacturingBreakdown(quotes, findProduct, findRateSet, fallback) {
  var out = emptyManufacturingBreakdown();
  var fb = fallback && typeof fallback === "object" ? fallback : {};
  var fbRates = fb.rates || deriveRates({});
  var fbProducts = Array.isArray(fb.products) ? fb.products : [];
  var book = quotesForCustomerBook(quotes);
  out.orders = book.length;
  var raw = {
    grams: 0, minutes: 0,
    material: 0, machine: 0, labor: 0,
    design: 0, hardware: 0, finishing: 0, packaging: 0,
    other: 0, failure: 0, removed: 0
  };
  var otherByLabel = {};

  book.forEach(function (q) {
    var setId = q && typeof q.rateSetId === "string" ? q.rateSetId : "";
    var set = setId && typeof findRateSet === "function" ? findRateSet(setId) : null;
    var rates = set && set.inputs ? ratesFromSet(set) : fbRates;
    var slotProducts = set && Array.isArray(set.products) ? set.products : null;
    if (set && set.inputs && !(slotProducts && slotProducts.length)) {
      out.slotsWithoutProducts = true;
    }
    var catalogue = productsWithRateSet(
      fbProducts.length ? fbProducts : [],
      slotProducts && slotProducts.length ? slotProducts : []
    );
    /* Prefer live findProduct for identity, then overlay slot figures. */
    function productFor(id) {
      var live = typeof findProduct === "function" ? findProduct(id) : null;
      if (!live) return null;
      if (!(slotProducts && slotProducts.length)) return live;
      return productsWithRateSet([live], slotProducts)[0] || live;
    }

    (Array.isArray(q && q.lines) ? q.lines : []).forEach(function (l) {
      var qty = qtyOf(l);
      var live = typeof findProduct === "function" ? findProduct(l && l.productId) : null;
      out.recordedCost += quoteLineCost(l, live, rates);

      if (qty <= 0) return;

      if (!live) {
        if (lineCostIsSnapshotted(l)) {
          raw.removed += quoteLineCost(l, null, rates);
          return;
        }
        var parts = deletedProductLineParts(l, rates);
        if (!parts) return;
        raw.material += parts.material * qty;
        raw.machine += parts.machine * qty;
        raw.grams += parts.grams * qty;
        raw.minutes += parts.minutes * qty;
        return;
      }

      var product = productFor(l.productId);
      var t = pieceCost(product, rates);
      if (!t) return;

      if (t.totalLoss) {
        raw.material += nonNeg(t.batchMaterial);
        raw.machine += nonNeg(t.batchMachine);
        raw.labor += nonNeg(t.batchLabor);
        raw.failure += nonNeg(t.batchFailure);
        raw.grams += nonNeg(t.grams);
        raw.minutes += nonNeg(t.minutes);
        return;
      }

      var successful = Math.max(0, num(t.successfulQuantity, 0));
      raw.material += nonNeg(t.material) * qty;
      raw.machine += nonNeg(t.machine) * qty;
      raw.labor += nonNeg(t.labor) * qty;
      raw.design += nonNeg(t.design) * qty;
      raw.hardware += nonNeg(t.hardware) * qty;
      raw.finishing += nonNeg(t.finishing) * qty;
      raw.packaging += nonNeg(t.packaging) * qty;
      raw.failure += nonNeg(t.failure) * qty;
      if (successful > 0) {
        raw.grams += nonNeg(t.grams) / successful * qty;
        raw.minutes += nonNeg(t.minutes) / successful * qty;
      }
      var named = t.otherLines && t.otherLines.length;
      if (named) {
        t.otherLines.forEach(function (line) {
          var amt = nonNeg(line && line.amount) * qty;
          if (!amt) return;
          var label = String((line && line.name) || "").trim();
          if (!label) {
            raw.other += amt;
            return;
          }
          otherByLabel[label] = (otherByLabel[label] || 0) + amt;
        });
      } else if (t.other) {
        raw.other += nonNeg(t.other) * qty;
      }
    });
  });

  /* Display-round component pesos so printed rows sum to recomputedCost. */
  out.material = moneyCents(raw.material);
  out.machine = moneyCents(raw.machine);
  out.labor = moneyCents(raw.labor);
  out.design = moneyCents(raw.design);
  out.hardware = moneyCents(raw.hardware);
  out.finishing = moneyCents(raw.finishing);
  out.packaging = moneyCents(raw.packaging);
  out.other = moneyCents(raw.other);
  out.failure = moneyCents(raw.failure);
  out.removed = moneyCents(raw.removed);
  out.grams = raw.grams;
  out.minutes = raw.minutes;
  out.recordedCost = moneyCents(out.recordedCost);
  var labelSum = 0;
  Object.keys(otherByLabel).forEach(function (k) {
    otherByLabel[k] = moneyCents(otherByLabel[k]);
    labelSum += otherByLabel[k];
  });
  out.otherByLabel = otherByLabel;
  out.recomputedCost = moneyCents(
    out.material + out.machine + out.labor + out.design + out.hardware
    + out.finishing + out.packaging + out.other + labelSum + out.failure + out.removed
  );
  return out;
}
```

Refactor `deletedProductLineCost` to use a shared parts helper (keep behaviour identical):

```js
function deletedProductLineParts(l, rates) {
  var parsed = parseMaterialText(l && l.production);
  if (!parsed.length) return null;
  var r = rates || deriveRates({});
  var spools = Array.isArray(r.filaments) ? r.filaments : [];
  var material = 0;
  var grams = 0;
  parsed.forEach(function (seg) {
    grams += nonNeg(seg.grams);
    material += seg.grams * deletedSegmentPerGram(seg, spools, r);
  });
  var minutes = parseDurationText(l && l.production);
  var machine = minutes / 60 * nonNeg(r.perHour);
  return {
    material: nonNeg(material),
    machine: nonNeg(machine),
    grams: nonNeg(grams),
    minutes: nonNeg(minutes)
  };
}

function deletedProductLineCost(l, rates, qty) {
  var parts = deletedProductLineParts(l, rates);
  if (!parts) return 0;
  return nonNeg(parts.material + parts.machine);
}
```

Note: `deletedProductLineCost` previously ignored the `qty` parameter for the unit return (caller multiplies). Keep that — do not multiply inside.

Remove unused `catalogue` if you introduced it — prefer only `productFor` as above.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/shop-model.test.mjs`

Expected: the three new tests PASS; existing deleted-product / profit tests still PASS.

- [ ] **Step 5: Commit (optional — only if user asked)**

```bash
git add lib/shop-model.mjs tests/shop-model.test.mjs
git commit -m "Add quoteManufacturingBreakdown for the Customers cost modal"
```

---

### Task 2: Edge cases — removed, recovered, custom, total-loss, no products half, stale snapshot, fallback

**Files:**
- Modify: `lib/shop-model.mjs` (only if Task 1 left gaps)
- Test: `tests/shop-model.test.mjs`

**Interfaces:**
- Consumes: `quoteManufacturingBreakdown` from Task 1
- Produces: same return shape; behaviour complete per spec table

- [ ] **Step 1: Write the failing tests**

```js
test("snapshotted cost with a deleted product goes into removed, not material", () => {
  const snap = captureLineCost(SIMPLE_PRODUCT, RATES2);
  const line = { id: "l1", productId: "p1", qty: 2, unitPrice: 100, costSnapshot: snap };
  const quote = { id: "q1", rateSetId: "", lines: [line] };
  const out = quoteManufacturingBreakdown([quote], () => null, () => null, {
    rates: RATES2,
    products: [],
  });
  assert.equal(out.removed, moneyCents(snap.unitCost * 2));
  assert.equal(out.material, 0);
  assert.equal(out.machine, 0);
  assert.equal(out.recordedCost, out.removed);
  assert.equal(out.recomputedCost, out.removed);
});

test("deleted product without snapshot contributes material and machine floor only", () => {
  const line = {
    id: "l1",
    productId: "gone",
    qty: 1,
    unitPrice: 95,
    production: "PLA 6.44g · 34min",
  };
  const out = quoteManufacturingBreakdown(
    [{ id: "q1", lines: [line] }],
    () => null,
    () => null,
    { rates: RATES2, products: [] }
  );
  const perGram = RATES2.filaments.find((f) => f.id === "pla").perGram;
  const material = moneyCents(6.44 * perGram);
  const machine = moneyCents((34 / 60) * RATES2.perHour);
  assert.equal(out.material, material);
  assert.equal(out.machine, machine);
  assert.equal(out.labor, 0);
  assert.equal(out.removed, 0);
  assert.equal(out.recomputedCost, moneyCents(material + machine));
});

test("a custom line adds nothing to the manufacturing breakdown", () => {
  const out = quoteManufacturingBreakdown(
    [{ id: "q1", lines: [{ id: "l1", productId: "", qty: 3, unitPrice: 100 }] }],
    () => null,
    () => null,
    { rates: RATES2, products: [] }
  );
  assert.equal(out.recomputedCost, 0);
  assert.equal(out.recordedCost, 0);
});

test("a total-loss line adds batch components once, not times qty", () => {
  const lossy = Object.assign({}, SIMPLE_PRODUCT, {
    batchQuantity: 4,
    successfulQuantity: 0,
  });
  const slot = {
    id: "rs1",
    inputs: rateSetInputs({ filaments: [PLA] }),
    products: rateSetProducts([lossy]),
  };
  const t = pieceCost(lossy, ratesFromSet(slot));
  const out = quoteManufacturingBreakdown(
    [{
      id: "q1",
      rateSetId: "rs1",
      lines: [{ id: "l1", productId: "p1", qty: 3, unitPrice: 0,
        costSnapshot: captureLineCost(lossy, ratesFromSet(slot)) }],
    }],
    (id) => (id === "p1" ? lossy : null),
    (id) => (id === "rs1" ? slot : null),
    { rates: RATES2, products: [lossy] }
  );
  assert.equal(out.material, moneyCents(t.batchMaterial));
  assert.equal(out.machine, moneyCents(t.batchMachine));
  assert.equal(out.labor, moneyCents(t.batchLabor));
  /* qty must not triple the batch */
  assert.notEqual(out.material, moneyCents(t.batchMaterial * 3));
});

test("a slot without products sets slotsWithoutProducts and uses live recipe", () => {
  const slot = {
    id: "rs1",
    inputs: rateSetInputs({ filaments: [PLA] }),
    /* no products half */
  };
  const out = quoteManufacturingBreakdown(
    [{ id: "q1", rateSetId: "rs1", lines: [{ productId: "p1", qty: 1, unitPrice: 50 }] }],
    (id) => (id === "p1" ? SIMPLE_PRODUCT : null),
    (id) => (id === "rs1" ? slot : null),
    { rates: RATES2, products: [SIMPLE_PRODUCT] }
  );
  assert.equal(out.slotsWithoutProducts, true);
  assert.ok(out.recomputedCost > 0);
});

test("stale snapshot makes recordedCost disagree with recomputedCost", () => {
  const slot = {
    id: "rs1",
    inputs: rateSetInputs({ filaments: [PLA] }),
    products: rateSetProducts([SIMPLE_PRODUCT]),
  };
  const dear = Object.assign({}, SIMPLE_PRODUCT, { laborCost: 50 });
  const stale = captureLineCost(SIMPLE_PRODUCT, ratesFromSet(slot));
  /* Slot product half still has labor 0; snapshot was cheap; live find returns dear only for identity */
  const out = quoteManufacturingBreakdown(
    [{
      id: "q1",
      rateSetId: "rs1",
      lines: [{ productId: "p1", qty: 1, unitPrice: 100, costSnapshot: stale }],
    }],
    (id) => (id === "p1" ? dear : null),
    (id) => (id === "rs1" ? slot : null),
    { rates: RATES2, products: [dear] }
  );
  /* Recompute uses slot product figures (labor 0), recorded uses snapshot */
  assert.equal(out.recordedCost, moneyCents(stale.unitCost));
  assert.equal(out.recomputedCost, moneyCents(pieceCost(
    productsWithRateSet([dear], slot.products)[0],
    ratesFromSet(slot)
  ).cost));
});

test("empty rateSetId uses fallback rates and products", () => {
  const out = quoteManufacturingBreakdown(
    [{ id: "q1", rateSetId: "", lines: [{ productId: "p1", qty: 1, unitPrice: 50 }] }],
    (id) => (id === "p1" ? SIMPLE_PRODUCT : null),
    () => null,
    { rates: RATES2, products: [SIMPLE_PRODUCT] }
  );
  const t = pieceCost(SIMPLE_PRODUCT, RATES2);
  assert.equal(out.material, moneyCents(t.material));
  assert.equal(out.recomputedCost, moneyCents(
    t.material + t.machine + t.labor + t.design + t.hardware + t.finishing + t.packaging + t.other + t.failure
  ));
});
```

Use the same `moneyCents` helper as Task 1 (`cents` / `moneyCents` — pick one name and stick to it in the test file).

- [ ] **Step 2: Run tests — expect failures where behaviour is incomplete**

Run: `node --test tests/shop-model.test.mjs`

Fix any assertion mismatches by adjusting implementation (not the spec rules).

- [ ] **Step 3: Fix implementation gaps**

Likely fixes:
- Ensure `productFor` uses slot products when present even if live product differs.
- Ensure total-loss path does not multiply by qty.
- Ensure `slotsWithoutProducts` is true when `set.inputs` exists and `products` is missing/empty.
- For stale snapshot test: recompute must use **slot** product half (labor 0), not the dear live labor.

- [ ] **Step 4: Run tests — all new + old PASS**

Run: `node --test tests/shop-model.test.mjs`

- [ ] **Step 5: Commit (optional)**

```bash
git add lib/shop-model.mjs tests/shop-model.test.mjs
git commit -m "Cover manufacturing breakdown edge cases for removed and recovered lines"
```

---

### Task 3: Card button + cost overlay markup

**Files:**
- Modify: `webapp/index.html` (customers summary ~3220; overlays after `demandOverlay` ~3410)

**Interfaces:**
- Consumes: existing `.cust-stat.has-action`, `.btn.icon.cust-info`, `.modal-overlay` / `.demand-card` patterns
- Produces: DOM ids `custCostInfo`, `costOverlay`, `costCard`, `costTitle`, `costLead`, `costBody`, `costClose`

- [ ] **Step 1: Make the manufacturing cost card `has-action`**

Replace the Total manufacturing cost `cust-stat` block so it matches Recorded orders structure:

```html
        <div class="cust-stat has-action">
          <div class="cust-stat-main">
            <div class="lab sect-tip tip-end" tabindex="0">Total manufacturing cost<span class="sect-tip-box" role="tooltip">
              <!-- keep every existing tip span unchanged -->
            </span></div>
            <div class="val" id="custCost">₱0.00</div>
            <div class="cust-note" id="custCostNote" hidden></div>
          </div>
          <button class="btn icon cust-info" type="button" id="custCostInfo" aria-haspopup="dialog" aria-controls="costOverlay" aria-label="Manufacturing cost breakdown">
            <svg viewBox="0 0 14 14" aria-hidden="true" focusable="false">
              <circle cx="7" cy="3.25" r="1.35" fill="currentColor" />
              <rect x="6" y="5.75" width="2" height="6.5" rx="1" fill="currentColor" />
            </svg>
          </button>
        </div>
```

Copy the existing tip spans verbatim from the current markup (do not rewrite tip copy).

- [ ] **Step 2: Add the overlay after `demandOverlay`**

```html
<div class="modal-overlay" id="costOverlay" hidden>
  <div class="modal-card demand-card cost-card" id="costCard" role="dialog" aria-modal="true"
       aria-labelledby="costTitle" aria-describedby="costLead" tabindex="-1">
    <h2 class="modal-title" id="costTitle">Manufacturing cost breakdown</h2>
    <p class="modal-body" id="costLead"></p>
    <div class="demand-scroll" id="costBody"></div>
    <div class="modal-actions">
      <button class="btn" type="button" id="costClose">Close</button>
    </div>
  </div>
</div>
```

- [ ] **Step 3: Minimal CSS for the two panels inside the scroll**

Near `.demand-scroll` rules (~1271), add:

```css
  .cost-card .cost-panels{
    display:grid;
    grid-template-columns:1fr 1fr;
    gap:10px;
    align-items:start;
  }
  .cost-card .cost-panels .field-panel{margin:0}
  .cost-card .cost-mismatch{
    margin-top:10px;
    font-size:12px;
    color:var(--km-muted);
    line-height:1.4;
  }
  @media (max-width:720px){
    .cost-card .cost-panels{grid-template-columns:1fr}
  }
```

- [ ] **Step 4: Smoke the markup**

Run: `node scripts/prebuild.mjs`  
Expected: `prebuild: ok`

- [ ] **Step 5: Commit (optional)**

```bash
git add webapp/index.html
git commit -m "Add manufacturing cost info button and overlay shell"
```

---

### Task 4: Wire open / render / close

**Files:**
- Modify: `webapp/index.html` (near `demandModal` / `wireCustomers` ~15490; `renderCustomers` ~15625; ensure `%%SHOP_MODEL%%` already injects the new export)

**Interfaces:**
- Consumes: `quoteManufacturingBreakdown`, `findRateSetById`, `rateSetsList`, `openSlot`, `ratesForQuote` patterns, `gramsLoose`, `minutes`, `money`, `productBreakdown`-style row HTML, `esc`
- Produces: `costModal`, `renderCostBreakdown`, `openCostBreakdown`, `closeCostBreakdown`; refresh when `renderCustomers` runs if open

- [ ] **Step 1: Fallback helper**

Near rate-slot helpers:

```js
  function costBreakdownFallback() {
    var slot = openSlot();
    if (slot && slot.inputs) {
      return {
        rates: deriveRates(slot.inputs),
        products: Array.isArray(state.products) ? state.products : []
      };
    }
    return {
      rates: compute(state.inputs),
      products: Array.isArray(state.products) ? state.products : []
    };
  }
```

- [ ] **Step 2: Modal state + render (mirror demand)**

```js
  var costModal = { open: false, trigger: null };
  var costEls = {};

  function renderCostBreakdown() {
    if (!costEls.body) return;
    var sets = rateSetsList();
    var summary = quoteManufacturingBreakdown(
      state.quotes,
      findProduct,
      function (id) { return findRateSetById(sets, id); },
      costBreakdownFallback()
    );
    var lead = demandCount(summary.orders, "order", "orders")
      + " · recomputed from each quote's rate slot. Test quotes are left out.";
    if (summary.slotsWithoutProducts) {
      lead += " Product figures for slots that did not record them use today's recipes.";
    }
    costEls.lead.textContent = lead;

    var html = "<div class=\"cost-panels\">";
    html += "<div class=\"field-panel\"><p class=\"mini-h\">Totals</p>"
      + "<div class=\"kv\"><span>Total filament</span><b>" + esc(gramsLoose(summary.grams)) + "</b></div>"
      + "<div class=\"kv\"><span>Total print time</span><b>" + esc(minutes(summary.minutes)) + "</b></div>"
      + "<div class=\"kv\"><span>Manufacturing cost</span><b>" + esc(money(summary.recomputedCost)) + "</b></div>"
      + "</div>";

    html += "<div class=\"field-panel\"><p class=\"mini-h\">Cost breakdown</p><table><tbody>";
    function row(label, amount) {
      if (!amount) return "";
      return "<tr><td>" + esc(label) + "</td><td>" + esc(money(amount)) + "</td></tr>";
    }
    html += row("Material", summary.material);
    html += row("Machine time", summary.machine);
    html += row("Labor", summary.labor);
    html += row("Design / setup", summary.design);
    html += row("Hardware / inserts", summary.hardware);
    html += row("Finishing / consumables", summary.finishing);
    html += row("Packaging", summary.packaging);
    Object.keys(summary.otherByLabel || {}).sort().forEach(function (label) {
      html += row(label, summary.otherByLabel[label]);
    });
    html += row("Other", summary.other);
    html += row("Failure allowance", summary.failure);
    html += row("Recorded (product removed)", summary.removed);
    html += "<tr class=\"sum\"><td>Manufacturing cost</td><td>"
      + esc(money(summary.recomputedCost)) + "</td></tr>";
    html += "</tbody></table></div></div>";

    if (Math.abs(summary.recomputedCost - summary.recordedCost) >= 0.005) {
      html += "<p class=\"cost-mismatch\">Recomputed total is " + esc(money(summary.recomputedCost))
        + "; the card shows " + esc(money(summary.recordedCost))
        + ". A line keeps the cost it was saved at — Updating a rate slot later, or a quote with no slot, can move the split without rewriting the card.</p>";
    }
    costEls.body.innerHTML = html;
  }

  function costFocusable() {
    return Array.prototype.filter.call(
      costEls.card.querySelectorAll("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])"),
      function (el) { return !el.disabled && el.offsetParent !== null; }
    );
  }

  function openCostBreakdown(trigger) {
    if (!costEls.overlay) return;
    costModal.open = true;
    costModal.trigger = trigger || null;
    renderCostBreakdown();
    costEls.overlay.hidden = false;
    costEls.close.focus();
  }

  function closeCostBreakdown() {
    if (!costModal.open) return;
    costModal.open = false;
    costEls.overlay.hidden = true;
    var trigger = costModal.trigger;
    costModal.trigger = null;
    if (trigger && typeof trigger.focus === "function") trigger.focus();
  }
```

Always show Material / Machine / Labor / Failure even when 0 (product panel shows them). Adjust `row` for those four to always emit; keep extras / removed conditional:

```js
    function always(label, amount) {
      return "<tr><td>" + esc(label) + "</td><td>" + esc(money(amount || 0)) + "</td></tr>";
    }
    html += always("Material", summary.material);
    html += always("Machine time", summary.machine);
    html += always("Labor", summary.labor);
    // extras via row(...) only if > 0
    html += always("Failure allowance", summary.failure);
```

- [ ] **Step 3: Wire in `wireCustomers`**

After demand wiring:

```js
    costEls.overlay = document.getElementById("costOverlay");
    costEls.card = document.getElementById("costCard");
    costEls.lead = document.getElementById("costLead");
    costEls.body = document.getElementById("costBody");
    costEls.close = document.getElementById("costClose");
    costEls.info = document.getElementById("custCostInfo");
    if (costEls.info) {
      costEls.info.addEventListener("click", function () {
        openCostBreakdown(costEls.info);
      });
    }
    if (costEls.close) costEls.close.addEventListener("click", closeCostBreakdown);
    if (costEls.overlay) {
      costEls.overlay.addEventListener("mousedown", function (ev) {
        if (ev.target === costEls.overlay) closeCostBreakdown();
      });
    }
    document.addEventListener("keydown", function (ev) {
      if (!costModal.open) return;
      if (ev.key === "Escape") { ev.preventDefault(); closeCostBreakdown(); return; }
      if (ev.key !== "Tab") return;
      var items = costFocusable();
      if (!items.length) { ev.preventDefault(); costEls.card.focus(); return; }
      var first = items[0], last = items[items.length - 1];
      var active = document.activeElement;
      if (ev.shiftKey) {
        if (active === first || !costEls.card.contains(active)) { ev.preventDefault(); last.focus(); }
      } else if (active === last || !costEls.card.contains(active)) {
        ev.preventDefault(); first.focus();
      }
    });
```

- [ ] **Step 4: Refresh when customers re-render**

Where demand already refreshes (`if (demandModal.open) renderDemandSummary();`), add:

```js
    if (costModal.open) renderCostBreakdown();
```

- [ ] **Step 5: Verify on PGlite copy**

With `npm run pg:dev` (Dev mode badge present): open Customers → click manufacturing cost `i` → confirm Totals + Cost breakdown appear; Close / Escape work; card peso still matches previous behaviour.

Run: `node --test tests/shop-model.test.mjs`  
Expected: PASS

- [ ] **Step 6: Commit (optional)**

```bash
git add webapp/index.html
git commit -m "Wire the manufacturing cost breakdown modal on Customers"
```

---

### Task 5: UI asserts + mark spec implemented

**Files:**
- Modify: `tests/ui-sorting-and-texts.test.mjs`
- Modify: `docs/superpowers/specs/2026-11-30-manufacturing-cost-breakdown-design.md` (status line)

**Interfaces:**
- Consumes: markup from Task 3–4
- Produces: regression asserts for `custCostInfo` / `costOverlay`

- [ ] **Step 1: Add failing UI tests**

```js
test("the manufacturing cost card has an info button like recorded orders", () => {
  assert.match(html, /id="custCostInfo"/);
  assert.match(html, /aria-controls="costOverlay"/);
  assert.match(html, /id="costOverlay"/);
  assert.match(html, /id="costBody"/);
  /* Button lives inside has-action with the note under the figure. */
  assert.match(html, /custCostNote[\s\S]*?<\/div>\s*<\/div>\s*<button[^>]*id="custCostInfo"/);
});
```

(If the regex is brittle against whitespace, assert the three ids and that `custCost` appears inside a `has-action` block separately.)

- [ ] **Step 2: Run UI tests**

Run: `node --test tests/ui-sorting-and-texts.test.mjs`

Expected: PASS after markup is in place.

- [ ] **Step 3: Mark spec implemented**

Change the spec header status from `approved for planning` to `implemented`.

- [ ] **Step 4: Full verify**

Run: `npm test`  
Expected: all pass (including new shop-model + UI tests).

- [ ] **Step 5: Commit (optional)**

```bash
git add tests/ui-sorting-and-texts.test.mjs docs/superpowers/specs/2026-11-30-manufacturing-cost-breakdown-design.md
git commit -m "Assert the manufacturing cost info control and mark the spec implemented"
```

---

## Self-review (plan vs spec)

| Spec requirement | Task |
| --- | --- |
| `i` button same as demand | Task 3 |
| Totals + Cost breakdown panels | Task 4 |
| Mismatch note | Task 4 |
| `quoteManufacturingBreakdown` + fallback | Tasks 1–2, 4 |
| Removed / recovered / custom / total-loss / no products half | Task 2 |
| Unit tests 1–10 | Tasks 1–2 |
| UI light asserts | Task 5 |
| Out of scope: card live rates, snapshot components | Global Constraints |

No TBD/placeholder steps remain after self-review.
