# Electricity / Machine cost split + Totals reservation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Split Machine time into Electricity + Machine cost everywhere cost breakdowns show money rows, and add three reservation peso rows (with tips) above Manufacturing cost in the Customers manufacturing-cost modal Totals.

**Architecture:** Extend `lib/shop-model.mjs` so hourly rates and `pieceCost` expose `electricity` / `machineCost` (keeping `machine` as their sum). Aggregate the same fields in `quoteManufacturingBreakdown`. UI swaps the Machine time row for two always-on rows and inserts Totals reservation lines with per-row `sect-tip`s.

**Tech Stack:** Vanilla JS in `lib/shop-model.mjs` (injected by `scripts/prebuild.mjs`) and `webapp/index.html`; `node:test` in `tests/shop-model.test.mjs` and markup asserts in `tests/ui-sorting-and-texts.test.mjs`.

**Spec:** `docs/superpowers/specs/2026-12-01-electricity-machine-cost-split-design.md`

## Global Constraints

- Keep `machine` / `batchMachine` as electricity + machineCost so failure and existing callers stay correct.
- Unsplittable rates (combined `perHour` only): all money → Machine cost; Electricity ₱0; still show both rows.
- Round price stays selling-price only; no new Round manufacturing-cost toggle.
- Do not rewrite `costSnapshot` history with component fields.
- Customers Totals: three peso rows above Manufacturing cost; Products panel Totals unchanged.
- Tip copy is exactly the strings in the spec decision table.
- Never point `POSTGRES_URL` / `.env.local` at live shop for verification — use `npm test` / existing PGlite copy.
- Do not commit unless the user explicitly asks (repo rule overrides plan commit checkboxes — treat commit steps as optional).

---

## File map

| File | Responsibility |
|------|----------------|
| `lib/shop-model.mjs` | Hourly split helpers; `pieceCost` / deleted-floor / `quoteManufacturingBreakdown` fields |
| `tests/shop-model.test.mjs` | Unit coverage for split + breakdown Totals fields |
| `webapp/index.html` | `breakdownRowsFor`; Customers modal Cost breakdown + Totals tips |
| `tests/ui-sorting-and-texts.test.mjs` | Markup asserts for Totals tip strings / labels if needed |
| `docs/superpowers/specs/2026-12-01-electricity-machine-cost-split-design.md` | Status → implemented when done |
| `docs/superpowers/specs/2026-11-30-manufacturing-cost-breakdown-design.md` | Machine time → split; Totals rows |

---

### Task 1: Hourly split helpers

**Files:**
- Modify: `lib/shop-model.mjs` (around `printerPerHour` / `printerRates`, ~930–951)
- Test: `tests/shop-model.test.mjs`

**Interfaces:**
- Consumes: `nonNeg`, `num`, existing printer shape from `normalizePrinter`
- Produces:
```js
printerHourlySplit(printer, kwh)
// -> { electricityPerHour, machineCostPerHour, perHour }

printerPerHour(printer, kwh) // unchanged return: number (= split.perHour)

printerRates(src)
// each entry also has electricityPerHour, machineCostPerHour (keeps perHour)
```

- [ ] **Step 1: Write the failing tests**

Near the existing `printerPerHour` tests (~line 481):

```js
test("printerHourlySplit adds to printerPerHour", () => {
  const printer = { watts: 150, purchasePrice: 50000, lifeHours: 5000, maintPerHour: 2 };
  const kwh = 16;
  const split = printerHourlySplit(printer, kwh);
  assert.equal(split.electricityPerHour, 150 / 1000 * 16);
  assert.equal(split.machineCostPerHour, 50000 / 5000 + 2);
  assert.equal(split.perHour, split.electricityPerHour + split.machineCostPerHour);
  assert.equal(printerPerHour(printer, kwh), split.perHour);
});

test("printerRates exposes the hourly split on each printer", () => {
  const rates = deriveRates({
    watts: 150, kwh: 16, printerPrice: 50000, lifeHours: 5000, maintPerHour: 2,
    wastePct: 0, pricePerKg: 1000,
  });
  const p = rates.printers[0];
  assert.equal(p.electricityPerHour + p.machineCostPerHour, p.perHour);
});
```

Add `printerHourlySplit` to the import list from `../lib/shop-model.mjs`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/shop-model.test.mjs --test-name-pattern "printerHourlySplit|printerRates exposes"`

Expected: FAIL (`printerHourlySplit` not exported / missing fields)

- [ ] **Step 3: Implement**

Replace `printerPerHour` with a split helper and thin wrapper:

```js
export function printerHourlySplit(printer, kwh) {
  var life = num(printer && printer.lifeHours, 1);
  if (!isFinite(life) || life < 1) life = 1;
  var electricityPerHour = nonNeg(printer && printer.watts) / 1000 * nonNeg(kwh);
  var machineCostPerHour = nonNeg(printer && printer.purchasePrice) / life
    + nonNeg(printer && printer.maintPerHour);
  return {
    electricityPerHour: electricityPerHour,
    machineCostPerHour: machineCostPerHour,
    perHour: electricityPerHour + machineCostPerHour,
  };
}

export function printerPerHour(printer, kwh) {
  return printerHourlySplit(printer, kwh).perHour;
}
```

In `printerRates`, spread the split onto each entry:

```js
export function printerRates(src) {
  var kwh = nonNeg(src && src.kwh);
  return printersFromInputs(src).map(function (printer) {
    var split = printerHourlySplit(printer, kwh);
    return {
      id: printer.id,
      name: printer.name,
      watts: printer.watts,
      purchasePrice: printer.purchasePrice,
      lifeHours: printer.lifeHours,
      maintPerHour: printer.maintPerHour,
      electricityPerHour: split.electricityPerHour,
      machineCostPerHour: split.machineCostPerHour,
      perHour: split.perHour,
    };
  });
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/shop-model.test.mjs --test-name-pattern "printerHourlySplit|printerRates exposes|saved machine with no printer|printer life below"`

Expected: PASS

- [ ] **Step 5: Commit (optional — only if user asked)**

```bash
git add lib/shop-model.mjs tests/shop-model.test.mjs
git commit -m "feat: expose printer hourly electricity and machine-cost split"
```

---

### Task 2: `pieceCost` split fields + unsplittable rates

**Files:**
- Modify: `lib/shop-model.mjs` (`printerRateFor` area ~964; `pieceCost` ~1718–1781)
- Test: `tests/shop-model.test.mjs`

**Interfaces:**
- Consumes: `printerHourlySplit`, `resolvePrinterId`, `nonNeg`
- Produces on `pieceCost` return:
```js
// unit: electricity, machineCost  (machine === electricity + machineCost)
// batch: batchElectricity, batchMachineCost  (batchMachine === sum)
```
- Produces helper (internal or exported if tests need it):
```js
printerRateSplitFor(product, rates)
// -> { electricityPerHour, machineCostPerHour, perHour }
// no printers list / thin perHour-only → electricity 0, machineCostPerHour = perHour
```

- [ ] **Step 1: Write the failing tests**

```js
test("pieceCost electricity and machineCost sum to machine", () => {
  const rates = deriveRates({
    watts: 150, kwh: 16, printerPrice: 50000, lifeHours: 5000, maintPerHour: 2,
    wastePct: 0, failurePct: 0, pricePerKg: 1000, laborRate: 0,
  });
  const piece = pieceCost({
    batchQuantity: 1,
    successfulQuantity: 1,
    parts: [{ minutes: 60, durationBasis: "per_batch" }],
    laborCost: 0,
    materialRequirements: [],
  }, rates);
  assert.equal(piece.electricity + piece.machineCost, piece.machine);
  assert.equal(piece.batchElectricity + piece.batchMachineCost, piece.batchMachine);
  assert.equal(piece.batchElectricity, rates.printers[0].electricityPerHour);
  assert.equal(piece.batchMachineCost, rates.printers[0].machineCostPerHour);
});

test("unsplittable perHour rates put all money on machineCost", () => {
  const rates = { perHour: 12, failurePct: 0, laborPerMinute: 0, filaments: [], pricing: {} };
  const piece = pieceCost({
    batchQuantity: 1,
    successfulQuantity: 1,
    parts: [{ minutes: 30, durationBasis: "per_batch" }],
    laborCost: 0,
    materialRequirements: [],
  }, rates);
  assert.equal(piece.electricity, 0);
  assert.equal(piece.machineCost, 6);
  assert.equal(piece.machine, 6);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/shop-model.test.mjs --test-name-pattern "pieceCost electricity|unsplittable perHour"`

Expected: FAIL (undefined fields / wrong values)

- [ ] **Step 3: Implement `printerRateSplitFor` and update `pieceCost`**

Add next to `printerRateFor`:

```js
function printerRateSplitFor(product, rates) {
  var list = rates && Array.isArray(rates.printers) ? rates.printers : [];
  if (!list.length) {
    var combined = nonNeg(rates && rates.perHour);
    return { electricityPerHour: 0, machineCostPerHour: combined, perHour: combined };
  }
  var id = resolvePrinterId(product && product.printerId, list);
  var printer = list[0];
  for (var i = 0; i < list.length; i++) {
    if (list[i].id === id) { printer = list[i]; break; }
  }
  var hasParts = printer
    && (printer.watts != null || printer.purchasePrice != null || printer.maintPerHour != null
      || printer.electricityPerHour != null || printer.machineCostPerHour != null);
  if (!hasParts) {
    var ph = nonNeg(printer && printer.perHour);
    return { electricityPerHour: 0, machineCostPerHour: ph, perHour: ph };
  }
  if (printer.electricityPerHour != null && printer.machineCostPerHour != null) {
    return {
      electricityPerHour: nonNeg(printer.electricityPerHour),
      machineCostPerHour: nonNeg(printer.machineCostPerHour),
      perHour: nonNeg(printer.electricityPerHour) + nonNeg(printer.machineCostPerHour),
    };
  }
  return printerHourlySplit(printer, nonNeg(rates && rates.kwh));
}
```

Keep `printerRateFor` as `return printerRateSplitFor(product, rates).perHour` (or leave it calling `.perHour` the same way).

In `pieceCost`, replace the single `batchMachine` assignment:

```js
  var split = printerRateSplitFor(p, r);
  var hours = batchMinutes / 60;
  var batchElectricity = hours * split.electricityPerHour;
  var batchMachineCost = hours * split.machineCostPerHour;
  var batchMachine = batchElectricity + batchMachineCost;
```

On the return object, add unit and batch fields using the same share / totalLoss rules as `machine` / `batchMachine`:

```js
    electricity: totalLoss ? batchElectricity : batchElectricity * share,
    machineCost: totalLoss ? batchMachineCost : batchMachineCost * share,
    // ... existing machine ...
    batchElectricity: batchElectricity,
    batchMachineCost: batchMachineCost,
```

- [ ] **Step 4: Run tests**

Run: `node --test tests/shop-model.test.mjs --test-name-pattern "pieceCost electricity|unsplittable perHour|each product uses the printer|saved machine with no printer"`

Expected: PASS (existing machine assertions still hold)

- [ ] **Step 5: Commit (optional)**

```bash
git add lib/shop-model.mjs tests/shop-model.test.mjs
git commit -m "feat: split pieceCost machine into electricity and machineCost"
```

---

### Task 3: Deleted-product floor + `quoteManufacturingBreakdown`

**Files:**
- Modify: `lib/shop-model.mjs` (`deletedProductLineParts` ~2060; `emptyManufacturingBreakdown` / `quoteManufacturingBreakdown` ~2540–2705)
- Test: `tests/shop-model.test.mjs`

**Interfaces:**
- Consumes: `pieceCost` electricity fields; `printerRateSplitFor` / rates `perHour` for deleted floor
- Produces on breakdown:
```js
// electricity, machineCost (cent-rounded)
// machine === moneyCents(raw.electricity + raw.machineCost)  (compat)
// Filament cost in Totals UI = material (same field)
```

- [ ] **Step 1: Write the failing tests**

```js
test("manufacturing breakdown exposes electricity and machineCost that sum to machine", () => {
  const src = {
    filaments: [PLA],
    watts: 150, kwh: 16, printerPrice: 50000, lifeHours: 5000, maintPerHour: 2,
    wastePct: 0, failurePct: 0, laborRate: 0,
  };
  const product = Object.assign({}, SIMPLE_PRODUCT, {
    parts: [{ minutes: 60, durationBasis: "per_batch" }],
    laborCost: 0,
  });
  const slot = {
    id: "rs1", name: "Slot", at: "2026-11-01T00:00:00.000Z",
    inputs: rateSetInputs(src),
    products: rateSetProducts([product]),
  };
  const quote = {
    id: "q1", rateSetId: "rs1",
    lines: [{ id: "l1", productId: product.id, qty: 2, unitPrice: 100 }],
  };
  const out = quoteManufacturingBreakdown(
    [quote],
    (id) => (id === product.id ? product : null),
    (id) => (id === "rs1" ? slot : null),
    { rates: deriveRates(src), products: [product] },
  );
  assert.equal(out.electricity + out.machineCost, out.machine);
  assert.ok(out.electricity > 0);
  assert.ok(out.machineCost > 0);
});

test("deleted-product recovered floor puts combined perHour on machineCost", () => {
  const line = {
    qty: 1,
    production: "Case PLA 100g · 60min",
  };
  // Exercise via breakdown with no live product and no snapshot
  const rates = deriveRates({ filaments: [PLA], watts: 0, kwh: 0, printerPrice: 0, lifeHours: 1, maintPerHour: 10, wastePct: 0 });
  const out = quoteManufacturingBreakdown(
    [{ id: "q1", lines: [line] }],
    () => null,
    () => null,
    { rates: rates, products: [] },
  );
  assert.equal(out.electricity, 0);
  assert.equal(out.machineCost, out.machine);
  assert.ok(out.machine > 0);
});
```

(Adjust product id to match `SIMPLE_PRODUCT.id` — it is `"p1"` in this file.)

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/shop-model.test.mjs --test-name-pattern "manufacturing breakdown exposes electricity|deleted-product recovered floor"`

Expected: FAIL

- [ ] **Step 3: Implement**

`deletedProductLineParts` — split using default printer when available, else unsplittable `perHour`:

```js
  var minutes = parseDurationText(l && l.production);
  var split = printerRateSplitFor({}, r);
  var hours = minutes / 60;
  var electricity = hours * split.electricityPerHour;
  var machineCost = hours * split.machineCostPerHour;
  var machine = electricity + machineCost;
  return {
    material: nonNeg(material),
    electricity: nonNeg(electricity),
    machineCost: nonNeg(machineCost),
    machine: nonNeg(machine),
    grams: nonNeg(grams),
    minutes: nonNeg(minutes),
  };
```

(`deletedProductLineCost` still uses `parts.material + parts.machine`.)

In `emptyManufacturingBreakdown` / aggregation: add `electricity: 0`, `machineCost: 0` to `out` and `raw`. Wherever `raw.machine += …` runs from `pieceCost` or deleted parts, also add electricity / machineCost (batch variants on totalLoss). Keep `raw.machine` as the sum (or set it once from the two).

Update `costRows` for `displayedMoneySum` to list electricity and machineCost as separate entries **instead of** a single `raw.machine` (so rounded display matches the two UI rows):

```js
  var costRows = [
    raw.material, raw.electricity, raw.machineCost, raw.labor, raw.design, raw.hardware,
    raw.finishing, raw.packaging, raw.other, raw.failure, raw.removed,
  ];
```

`recomputedRaw` may keep adding `raw.machine` (combined) or `raw.electricity + raw.machineCost` — equivalent.

Assign:

```js
  out.electricity = moneyCents(raw.electricity);
  out.machineCost = moneyCents(raw.machineCost);
  out.machine = moneyCents(nonNeg(raw.electricity) + nonNeg(raw.machineCost));
```

- [ ] **Step 4: Run tests**

Run: `node --test tests/shop-model.test.mjs --test-name-pattern "manufacturing breakdown"`

Expected: PASS (including older breakdown tests)

- [ ] **Step 5: Commit (optional)**

```bash
git add lib/shop-model.mjs tests/shop-model.test.mjs
git commit -m "feat: aggregate electricity and machineCost in quote manufacturing breakdown"
```

---

### Task 4: Product + Customers Cost breakdown UI

**Files:**
- Modify: `webapp/index.html` (`breakdownRowsFor` ~7921; `renderCostBreakdown` Cost breakdown section ~16635)
- Test: `tests/ui-sorting-and-texts.test.mjs` (only if you assert label strings in source)

**Interfaces:**
- Consumes: `t.electricity` / `t.machineCost` / batch variants; `summary.electricity` / `summary.machineCost`
- Produces: rows labeled `Electricity` then `Machine cost` (always shown)

- [ ] **Step 1: Update `breakdownRowsFor`**

```js
  function breakdownRowsFor(t) {
    var loss = !!(t && t.totalLoss);
    var rows = [
      ["Material", loss ? t.batchMaterial : t.material],
      ["Electricity", loss ? t.batchElectricity : t.electricity],
      ["Machine cost", loss ? t.batchMachineCost : t.machineCost],
      ["Labor", loss ? t.batchLabor : t.labor]
    ];
    // ... extras / failure unchanged ...
  }
```

- [ ] **Step 2: Update Customers modal Cost breakdown rows**

In `renderCostBreakdown`, replace the Machine time row:

```js
    html += alwaysCostRow("Material", summary.material);
    html += alwaysCostRow("Electricity", summary.electricity);
    html += alwaysCostRow("Machine cost", summary.machineCost);
    html += alwaysCostRow("Labor", summary.labor);
```

- [ ] **Step 3: Markup / smoke check**

Run: `node --test tests/ui-sorting-and-texts.test.mjs`

Expected: PASS

Optionally assert source no longer contains Cost-breakdown-only `Machine time` in the modal builder (do **not** ban the Calculator tip that still says “machine time”).

- [ ] **Step 4: Manual check on PGlite copy**

With `npm run pg:dev` already on the copy: open Products → confirm breakdown shows Electricity + Machine cost; open Customers → Total manufacturing cost `i` → Cost breakdown same two rows; ₱0.00 still visible when zero.

- [ ] **Step 5: Commit (optional)**

```bash
git add webapp/index.html tests/ui-sorting-and-texts.test.mjs
git commit -m "feat: show Electricity and Machine cost rows in cost breakdowns"
```

---

### Task 5: Customers Totals reservation rows + tips

**Files:**
- Modify: `webapp/index.html` (`renderCostBreakdown` Totals section ~16629; CSS near `.cost-card` / `.demand-list` if tips clip)
- Test: `tests/ui-sorting-and-texts.test.mjs`

**Interfaces:**
- Consumes: `summary.material` (Filament cost), `summary.electricity`, `summary.machineCost`
- Produces: Totals order Total filament → Total print time → Filament cost → Electricity → Machine cost → Manufacturing cost

- [ ] **Step 1: Add a tipped row helper and Totals rows**

```js
    function costListRowWithTip(label, value, tip) {
      return "<li>"
        + "<span class=\"demand-name\"><span class=\"sect-tip\" tabindex=\"0\">" + esc(label)
        + "<span class=\"sect-tip-box\" role=\"tooltip\">" + esc(tip) + "</span></span></span>"
        + "<span class=\"demand-qty\">" + esc(value) + "</span></li>";
    }

    var html = "<section class=\"demand-section\"><h3>Totals</h3><ul class=\"demand-list\">";
    html += costListRow("Total filament", gramsLoose(summary.grams));
    html += costListRow("Total print time", minutes(summary.minutes));
    html += costListRowWithTip(
      "Filament cost",
      money(summary.material),
      "What those grams cost at each quote's rates. Set this aside to restock filament."
    );
    html += costListRowWithTip(
      "Electricity",
      money(summary.electricity),
      "Power used for the print hours. Set this aside for the electricity bill."
    );
    html += costListRowWithTip(
      "Machine cost",
      money(summary.machineCost),
      "Printer wear and maintenance for those hours. Set this aside for the machines."
    );
    html += costListRow("Manufacturing cost", money(summary.recomputedCost));
    html += "</ul></section>";
```

(Use a real apostrophe in “quote’s” to match the spec; escape via `esc`.)

- [ ] **Step 2: Ensure tips are visible in the modal**

If `.cost-scroll` / `.demand-list` clips overflow, add a focused rule so `.cost-card .sect-tip:hover` / `:focus-within` can show the box (e.g. allow overflow visible on the tipped row, or match existing cust-stat tip patterns). Do not change Products panel Totals.

- [ ] **Step 3: UI source test**

In `tests/ui-sorting-and-texts.test.mjs`, assert the tip strings (or unique fragments) appear in `webapp/index.html`:

```js
test("customers cost Totals reservation tips are present in source", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /Set this aside to restock filament/);
  assert.match(html, /Set this aside for the electricity bill/);
  assert.match(html, /Set this aside for the machines/);
});
```

Run: `node --test tests/ui-sorting-and-texts.test.mjs --test-name-pattern "reservation tips"`

Expected: PASS

- [ ] **Step 4: Manual check**

On the PGlite copy: open cost modal → Totals shows three tipped peso rows above Manufacturing cost; amounts match Material / Electricity / Machine cost in the Cost breakdown section.

- [ ] **Step 5: Commit (optional)**

```bash
git add webapp/index.html tests/ui-sorting-and-texts.test.mjs
git commit -m "feat: add reservation cost rows to customers manufacturing Totals"
```

---

### Task 6: Mark specs implemented

**Files:**
- Modify: `docs/superpowers/specs/2026-12-01-electricity-machine-cost-split-design.md` (Status)
- Modify: `docs/superpowers/specs/2026-11-30-manufacturing-cost-breakdown-design.md` (Totals / Machine time wording)

- [ ] **Step 1: Update status and cross-links**

Set electricity-split spec Status to `implemented`. In the manufacturing-cost-breakdown spec, note Cost breakdown rows are Electricity + Machine cost, and Totals includes the three reservation peso rows (point at the 2026-12-01 spec).

- [ ] **Step 2: Full unit suite**

Run: `npm test`

Expected: PASS (or only pre-existing failures unrelated to this work — do not ignore new failures)

- [ ] **Step 3: Commit (optional)**

```bash
git add docs/superpowers/specs/2026-12-01-electricity-machine-cost-split-design.md docs/superpowers/specs/2026-11-30-manufacturing-cost-breakdown-design.md
git commit -m "docs: mark electricity/machine cost split implemented"
```

---

## Spec coverage checklist

| Spec requirement | Task |
| --- | --- |
| Hourly electricity / machine cost split | 1 |
| `pieceCost` fields + keep `machine` sum | 2 |
| Unsplittable → Machine cost, Electricity 0 | 2, 3 |
| `quoteManufacturingBreakdown` aggregates | 3 |
| Product + Customers Cost breakdown UI | 4 |
| Customers Totals three rows + tip copy | 5 |
| Products panel Totals unchanged | 5 (explicit non-edit) |
| Spec status / related doc | 6 |
