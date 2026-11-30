# Markup pricing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Switch the Calculator pricing dial from target margin to target markup, auto-convert stored values once via key rename, and keep every existing suggested selling price the same.

**Architecture:** Add `normalizePricingInputs` that renames `targetMarginPct` → `targetMarkupPct` with a one-shot conversion. Change `priceFromUnit` so `requiredNet = unit × (1 + markup%/100)`, then keep the existing retained / fee / tax / promo path. Wire normalize through `rateSetInputs` and client `normalizeState` / `FIELDS`. Prebuild injects `lib/shop-model.mjs` into the client — edit the model once.

**Tech Stack:** `lib/shop-model.mjs` (ESM + prebuild into `webapp` / `public/kmlabs.js`); `webapp/index.html` UI; `node:test` under `tests/`.

**Spec:** `docs/superpowers/specs/2026-12-01-markup-pricing-design.md`

## Global Constraints

- Same listed prices after convert: `markup% = margin% / (100 − margin%) × 100` (55 → ≈122.222…, 75 → 300).
- One editable dial only (`targetMarkupPct`). Keep read-only `actualMargin` as profit ÷ net sales.
- Double-convert guard: if `targetMarkupPct` is present, ignore leftover `targetMarginPct`.
- `priceImpossible` only when `retained ≤ 0`. `thinTake` when not impossible and `(taxPct + feePct) ≥ 90`. Do not add markup into that sum.
- Default empty-state markup **122**; field `min` 0, `max` **999**.
- Do not rewrite quote `unitPrice` or `costSnapshot`.
- Never point tests at live Postgres / `.env.local` — use `npm test` / PGlite copy only.
- User asked to proceed with subagent-driven development: **commit after each task** when that task’s Step 5 says to.

---

## File map

| File | Responsibility |
|------|----------------|
| `lib/shop-model.mjs` | Helpers, `priceFromUnit`, `deriveRates`, `rateSetInputs`, `rateSetDigest` |
| `tests/shop-model.test.mjs` | Normalize, identity, impossible/thin, digest/fingerprint, fixture key |
| `tests/derived-unit-price.test.mjs` | Fixture key → `targetMarkupPct` (+ equivalent %) |
| `tests/public-order.test.mjs` | Fixture key |
| `tests/public-catalog.test.mjs` | Fixture key |
| `webapp/index.html` | `FIELDS` / `DEFAULTS`, warnings, View tile, `normalizeState` path |
| `tests/ui-sorting-and-texts.test.mjs` or small HTML assert in existing test | Label / default / max if covered |
| `docs/superpowers/specs/2026-12-01-markup-pricing-design.md` | Status → implemented when done |

---

### Task 1: Pricing helpers + normalizePricingInputs

**Files:**
- Modify: `lib/shop-model.mjs` (near top, after `nonNeg`)
- Test: `tests/shop-model.test.mjs`

**Interfaces:**
- Produces:
```js
export function marginToMarkupPct(marginPct) // number → number; margin in [0,100)
export function markupToMarginPct(markupPct) // number → number
export function normalizePricingInputs(inputs)
// returns a shallow-copied inputs object:
// - if targetMarkupPct present (including 0): keep it, omit targetMarginPct
// - else if targetMarginPct present and < 100: set targetMarkupPct via marginToMarkupPct, omit old key
// - else: leave neither forced (caller applies DEFAULTS)
```

- [ ] **Step 1: Write the failing tests**

```js
import {
  marginToMarkupPct,
  markupToMarginPct,
  normalizePricingInputs,
} from "../lib/shop-model.mjs";

test("margin and markup convert both ways", () => {
  assert.ok(Math.abs(marginToMarkupPct(55) - 122.22222222222223) < 1e-9);
  assert.ok(Math.abs(markupToMarginPct(122.22222222222223) - 55) < 1e-9);
  assert.equal(marginToMarkupPct(75), 300);
  assert.equal(markupToMarginPct(0), 0);
});

test("normalizePricingInputs converts margin once and drops the old key", () => {
  const out = normalizePricingInputs({ targetMarginPct: 55, taxPct: 0 });
  assert.equal(Object.prototype.hasOwnProperty.call(out, "targetMarginPct"), false);
  assert.ok(Math.abs(out.targetMarkupPct - 122.22222222222223) < 1e-9);
  assert.equal(out.taxPct, 0);
});

test("normalizePricingInputs prefers targetMarkupPct when both keys exist", () => {
  const out = normalizePricingInputs({ targetMarginPct: 55, targetMarkupPct: 200 });
  assert.equal(out.targetMarkupPct, 200);
  assert.equal(Object.prototype.hasOwnProperty.call(out, "targetMarginPct"), false);
});

test("normalizePricingInputs leaves already-markup inputs stable", () => {
  const once = normalizePricingInputs({ targetMarkupPct: 122.22222222222223 });
  const twice = normalizePricingInputs(once);
  assert.equal(twice.targetMarkupPct, once.targetMarkupPct);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/shop-model.test.mjs --test-name-pattern "margin and markup|normalizePricingInputs"`

Expected: FAIL (exports missing)

- [ ] **Step 3: Implement**

```js
export function marginToMarkupPct(marginPct) {
  var m = Math.min(99.999999, Math.max(0, num(marginPct, 0)));
  if (m >= 100) return NaN;
  return m / (100 - m) * 100;
}

export function markupToMarginPct(markupPct) {
  var u = Math.max(0, num(markupPct, 0));
  return u / (100 + u) * 100;
}

export function normalizePricingInputs(inputs) {
  var src = inputs && typeof inputs === "object" ? inputs : {};
  var out = {};
  Object.keys(src).forEach(function (k) {
    if (k === "targetMarginPct" || k === "targetMarkupPct") return;
    out[k] = src[k];
  });
  if (Object.prototype.hasOwnProperty.call(src, "targetMarkupPct")) {
    out.targetMarkupPct = nonNeg(src.targetMarkupPct);
    return out;
  }
  if (Object.prototype.hasOwnProperty.call(src, "targetMarginPct")) {
    var m = num(src.targetMarginPct, NaN);
    if (isFinite(m) && m < 100) out.targetMarkupPct = marginToMarkupPct(m);
    return out;
  }
  return out;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: same command as Step 2. Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add lib/shop-model.mjs tests/shop-model.test.mjs
git commit -m "Add markup conversion helpers and one-shot input normalize"
```

---

### Task 2: priceFromUnit + deriveRates use markup

**Files:**
- Modify: `lib/shop-model.mjs` (`priceFromUnit` ~10–75, `deriveRates` ~1662–1700)
- Test: `tests/shop-model.test.mjs`

**Interfaces:**
- Consumes: `normalizePricingInputs` (optional at deriveRates entry — Task 3 may also call it from `rateSetInputs`; **this task** must make `deriveRates` accept `targetMarkupPct` and map to `pricing.markupPct`)
- Produces: `priceFromUnit(unit, rates)` reads `rates.markupPct` (fallback: if only legacy `marginPct` passed in tests, treat as margin and convert — or update all callers; prefer **only `markupPct`**, update callers)
- `priceImpossible` when `retained <= 0` only
- `thinTake` when `!priceImpossible && (taxPct + feePct) >= 90`
- `takeTotal` = `taxPct + feePct` (for warning copy; no markup in the sum)
- Return still includes `actualMargin`; expose `markupPct` on the return object (and on `deriveRates` result) instead of target `marginPct`

- [ ] **Step 1: Write the failing tests**

```js
test("markup and converted margin produce the same priceAtMargin", () => {
  const unit = 84.97;
  const cases = [
    { m: 55, tax: 0, fee: 0, promo: 0, fixed: 0 },
    { m: 55, tax: 3, fee: 0, promo: 0, fixed: 0 },
    { m: 55, tax: 3, fee: 5, promo: 10, fixed: 2 },
    { m: 70, tax: 3, fee: 2, promo: 0, fixed: 0 },
  ];
  for (const c of cases) {
    const markup = marginToMarkupPct(c.m);
    const viaMarkup = priceFromUnit(unit, {
      markupPct: markup, taxPct: c.tax, feePct: c.fee, promoPct: c.promo, fixedFee: c.fixed,
    }).priceAtMargin;
    // Legacy reference: old margin formula inlined for the test expectation
    const requiredNet = unit / (1 - c.m / 100);
    const retained = (1 - c.promo / 100) * (1 - (c.tax + c.fee) / 100);
    const legacy = (requiredNet + c.fixed) / retained;
    assert.ok(Math.abs(viaMarkup - legacy) < 1e-9, JSON.stringify(c));
  }
});

test("priceImpossible only when retained is gone", () => {
  const ok = deriveRates({ targetMarkupPct: 300, taxPct: 20, platformFeePct: 10 });
  assert.equal(ok.priceImpossible, false);
  const bad = deriveRates({ targetMarkupPct: 122, taxPct: 60, platformFeePct: 40 });
  assert.equal(bad.priceImpossible, true);
});

test("thinTake when tax plus fee is at least 90", () => {
  const thin = deriveRates({ targetMarkupPct: 122, taxPct: 50, platformFeePct: 40 });
  assert.equal(thin.priceImpossible, false);
  assert.equal(thin.thinTake, true);
  const fine = deriveRates({ targetMarkupPct: 122, taxPct: 3, platformFeePct: 0 });
  assert.equal(fine.thinTake, false);
});

test("suggested price at markup 122.222… matches old margin 55 for 84.97 cost", () => {
  const pr = priceFromUnit(84.97, { markupPct: marginToMarkupPct(55) });
  assert.ok(Math.abs(pr.priceAtMargin - 188.82222222222225) < 1e-9);
});
```

Also change the existing impossible-pricing test (~718) that used `targetMarginPct: 70, taxPct: 20, platformFeePct: 10` — under the new rule that combo is **not** impossible; replace it with tax+fee ≥ 100 (or delete it in favor of the new tests above).

Change shared `ratesInput.targetMarginPct: 0` → `targetMarkupPct: 0`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/shop-model.test.mjs --test-name-pattern "markup and converted|priceImpossible only|thinTake when|suggested price at markup"`

Expected: FAIL

- [ ] **Step 3: Implement**

Replace `priceFromUnit` target path:

```js
export function priceFromUnit(unit, rates) {
  var r = rates || {};
  var markupPct = Math.min(999, Math.max(0, num(r.markupPct, 0)));
  var taxPct = Math.min(99, Math.max(0, num(r.taxPct, 0)));
  var feePct = Math.min(99, Math.max(0, num(r.feePct, 0)));
  var promoPct = Math.min(99, Math.max(0, num(r.promoPct, 0)));
  var wholesalePct = Math.min(99, Math.max(0, num(r.wholesalePct, 0)));
  var fixedFee = Math.max(0, num(r.fixedFee, 0));
  var shippingPerUnit = Math.max(0, num(r.shipping, 0));

  var taxFactor = 1 - taxPct / 100;
  var promoFactor = 1 - promoPct / 100;
  var takeRateFactor = 1 - (taxPct + feePct) / 100;
  var retained = promoFactor * takeRateFactor;
  var takeTotal = taxPct + feePct;
  var priceImpossible = retained <= 0;
  var thinTake = !priceImpossible && takeTotal >= 90;

  var requiredNet = unit * (1 + markupPct / 100);
  var priceAtMargin = (!priceImpossible && isFinite(requiredNet))
    ? (requiredNet + fixedFee) / retained
    : NaN;
  // … rest unchanged (roundedPrice, promoPrice, fees, net, profit, actualMargin, wholesale)
  // On early wipe when priceImpossible, same as today
  return {
    markupPct: markupPct, taxPct: taxPct, feePct: feePct, promoPct: promoPct,
    // …
    takeTotal: takeTotal, priceImpossible: priceImpossible, thinTake: thinTake,
    requiredNet: requiredNet, priceAtMargin: priceAtMargin,
    // …
  };
}
```

In `deriveRates`:

```js
var src = normalizePricingInputs(inp || {});
// …
var pricing = {
  markupPct: src.targetMarkupPct,
  taxPct: src.taxPct,
  feePct: src.platformFeePct,
  promoPct: src.promoPct,
  wholesalePct: src.wholesaleDiscountPct,
  fixedFee: src.platformFixedFee,
  shipping: 0
};
var flags = priceFromUnit(0, pricing);
return {
  // …
  pricing: pricing,
  markupPct: flags.markupPct,
  taxPct: flags.taxPct,
  feePct: flags.feePct,
  // remove target marginPct from return; keep thinTake / priceImpossible / takeTotal
};
```

Fix any in-file references to `flags.marginPct` / `r.marginPct` as the **target**.

- [ ] **Step 4: Run focused tests + a quick deriveRates smoke**

Run: Step 2 pattern plus `node --test tests/shop-model.test.mjs --test-name-pattern "zero margin|impossible pricing"`  
Expected: PASS (after rewriting impossible test)

- [ ] **Step 5: Commit**

```bash
git add lib/shop-model.mjs tests/shop-model.test.mjs
git commit -m "Price from markup on cost instead of margin on price"
```

---

### Task 3: rateSetInputs + rateSetDigest normalize

**Files:**
- Modify: `lib/shop-model.mjs` (`rateSetInputs`, `rateSetDigest`)
- Test: `tests/shop-model.test.mjs`

**Interfaces:**
- `rateSetInputs(inputs)` must run `normalizePricingInputs` on the scalar copy so every saved/loaded slot converts once
- `rateSetDigest` exposes `calculator.targetMarkupPct` (not `targetMarginPct`)

- [ ] **Step 1: Write the failing tests**

```js
test("rateSetInputs converts targetMarginPct to targetMarkupPct", () => {
  const copy = rateSetInputs({ targetMarginPct: 55, taxPct: 0, filaments: [], printers: [] });
  assert.equal(Object.prototype.hasOwnProperty.call(copy, "targetMarginPct"), false);
  assert.ok(Math.abs(copy.targetMarkupPct - 122.22222222222223) < 1e-9);
});

test("converted live inputs and matching rate set stay fingerprint-equal", () => {
  const live = rateSetInputs({ targetMarginPct: 55, kwh: 16, wastePct: 5, filaments: [], printers: [] });
  const slot = rateSetInputs({ targetMarkupPct: live.targetMarkupPct, kwh: 16, wastePct: 5, filaments: [], printers: [] });
  assert.equal(rateSetFingerprint(live), rateSetFingerprint(slot));
});

test("rateSetDigest reports targetMarkupPct", () => {
  const d = rateSetDigest({ inputs: { targetMarginPct: 75 } });
  assert.equal(d.calculator.targetMarkupPct, 300);
});
```

Import `rateSetInputs`, `rateSetFingerprint`, `rateSetDigest` if not already.

- [ ] **Step 2: Run — expect FAIL**

`node --test tests/shop-model.test.mjs --test-name-pattern "rateSetInputs converts|fingerprint-equal|rateSetDigest reports"`

- [ ] **Step 3: Implement**

At end of scalar copy in `rateSetInputs`, replace with:

```js
export function rateSetInputs(inputs) {
  var src = normalizePricingInputs(inputs && typeof inputs === "object" ? inputs : {});
  var copy = {};
  Object.keys(src).forEach(function (k) {
    if (k === "filaments" || k === "printers") return;
    if (k === "pricePerKg") return;
    copy[k] = src[k];
  });
  // filaments / printers from original `inputs` argument (pre-normalize) via filamentsFromInputs(inputs)
  var raw = inputs && typeof inputs === "object" ? inputs : {};
  copy.filaments = filamentsFromInputs(raw).map(/* unchanged */);
  copy.printers = printersFromInputs(raw).map(/* unchanged */);
  return copy;
}
```

In `rateSetDigest.calculator`, use `targetMarkupPct: nonNeg(inputs.targetMarkupPct)` after reading through `rateSetInputs(s.inputs)` or normalize the inputs object first:

```js
var inputs = rateSetInputs(s.inputs && typeof s.inputs === "object" ? s.inputs : {});
// then calculator.targetMarkupPct: nonNeg(inputs.targetMarkupPct)
```

(If digest already reads raw `s.inputs`, switch it to normalized.)

- [ ] **Step 4: PASS**

- [ ] **Step 5: Commit**

```bash
git add lib/shop-model.mjs tests/shop-model.test.mjs
git commit -m "Normalize markup on rate-set copy and digest"
```

---

### Task 4: Remaining test fixtures

**Files:**
- Modify: `tests/derived-unit-price.test.mjs`, `tests/public-order.test.mjs`, `tests/public-catalog.test.mjs`, any leftover `targetMarginPct` in `tests/shop-model.test.mjs`

**Interfaces:** None new — `deriveRates({ targetMarkupPct })` only.

- [ ] **Step 1: Replace fixtures**

| Old margin | New markup |
| --- | --- |
| 0 | 0 |
| 20 | `marginToMarkupPct(20)` or `25` |
| 23 | ≈ `29.870…` — use `marginToMarkupPct(23)` in test or hardcode |
| 40 | ≈ `66.666…` |
| 50 | `100` |
| 70 | ≈ `233.333…` |

In `derived-unit-price.test.mjs`:

```js
const low = deriveRates({ filaments: [PLA], targetMarkupPct: 25 }); // was 20% margin
const high = deriveRates({ filaments: [PLA], targetMarkupPct: 100 }); // was 50%
```

Keep behavioral asserts (low ≠ high, etc.).

- [ ] **Step 2: Run**

`node --test tests/derived-unit-price.test.mjs tests/public-order.test.mjs tests/public-catalog.test.mjs tests/shop-model.test.mjs`

Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add tests/derived-unit-price.test.mjs tests/public-order.test.mjs tests/public-catalog.test.mjs tests/shop-model.test.mjs
git commit -m "Point rate fixtures at targetMarkupPct"
```

---

### Task 5: Calculator UI + warnings + View tile

**Files:**
- Modify: `webapp/index.html` (`FIELDS` ~3646, `DEFAULTS` ~3657, warnings ~7856–7870, View tile ~17361, `normalizeState` ~4593)
- Test: add asserts in `tests/ui-sorting-and-texts.test.mjs` or `tests/derived-unit-price.test.mjs`-style HTML read — prefer a small test that reads `webapp/index.html` for the field key/label/default

**Interfaces:**
- `FIELDS` entry: `{ key:"targetMarkupPct", group:"pricing", label:"Target markup", tip:"%", step:"1", min:0, max:999, money:false, suf:"%" }`
- `DEFAULTS.targetMarkupPct: 122` (remove `targetMarginPct`)
- `normalizeState`: after building inputs from FIELDS, run `normalizePricingInputs(state.inputs)` (or merge so old saves convert). Also map each `rateSets[].inputs` through `rateSetInputs` / `normalizePricingInputs` on load if not already.
- Warnings use `c.markupPct` and `c.takeTotal` (= tax+fee). Impossible copy must not say target + fee + tax = 100% from markup. Suggested copy:

**Impossible:**  
`<b>No price can hit this target.</b> Platform fee X% + tax Y% = Z%. Once those reach 100% nothing is left to cover cost, so the price is not shown. Lower a rate to fix this.`

**Thin:**  
`<b>Fees leave little room for cost.</b> Platform fee X% + tax Y% = Z%, leaving (100−Z)% of the selling price before markup. At 100% no price can hit target.`

- View tile: `viewTile("Markup", nf(d.calculator.targetMarkupPct, 2), "%")`

- [ ] **Step 1: Failing HTML/source tests**

```js
test("calculator field is target markup with room above 99", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /key:"targetMarkupPct"/);
  assert.match(html, /label:"Target markup"/);
  assert.match(html, /targetMarkupPct:122/);
  assert.doesNotMatch(html, /key:"targetMarginPct"/);
  assert.match(html, /viewTile\("Markup"/);
});
```

- [ ] **Step 2: FAIL then implement UI**

Ensure `normalizeState` converts old keys; if FIELDS loop only copies known keys, call `normalizePricingInputs` on `raw.inputs` **before** reading FIELDS so converted markup lands in state.

For rate sets on load, map `state.rateSets = (state.rateSets||[]).map(s => Object.assign({}, s, { inputs: rateSetInputs(s.inputs) }))` once in normalizeState (or equivalent existing path).

- [ ] **Step 3: PASS source test + `npm test` focused if needed**

- [ ] **Step 4: Commit**

```bash
git add webapp/index.html tests/*.mjs
git commit -m "Show target markup on the Calculator and rate view"
```

---

### Task 6: Spec status + full suite

**Files:**
- Modify: `docs/superpowers/specs/2026-12-01-markup-pricing-design.md` — `Status: implemented`

- [ ] **Step 1: Run** `npm test` — Expected: PASS

- [ ] **Step 2: Mark spec implemented**

- [ ] **Step 3: Commit**

```bash
git add docs/superpowers/specs/2026-12-01-markup-pricing-design.md
git commit -m "Mark markup pricing design implemented"
```

---

## Spec coverage

| Requirement | Task |
| --- | --- |
| Identity margin↔markup prices | 2 |
| Normalize + double-convert guard | 1, 3, 5 |
| Digest / fingerprint equality | 3 |
| UI label, default 122, max 999 | 5 |
| ₱189 / 84.97 fixture | 2 |
| Formula + actualMargin kept | 2 |
| Rename storage key | 1–5 |
| Convert all rate sets | 3, 5 |
| No quote price/cost rewrite | Global / no task |
| priceImpossible / thinTake rules | 2, 5 |
| View tile Markup | 5 |
