# Customers monthly DP preview + cost modal dedupe Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Customers monthly preview (orders / value / cost / profit) bucketed by DP-paid month, plus dedupe redundant peso rows in the manufacturing cost modal.

**Architecture:** Pure bucketing helpers in `lib/shop-model.mjs` (injected into the client via prebuild). Customers UI adds a compact month switcher under the lifetime cards. Cost modal Totals drops reservation peso rows; tips move onto Cost breakdown Material / Electricity / Machine cost.

**Tech Stack:** Vanilla JS in `lib/shop-model.mjs` + `webapp/index.html`; `node:test` in `tests/shop-model.test.mjs` and `tests/ui-sorting-and-texts.test.mjs`.

**Spec:** `docs/superpowers/specs/2026-12-02-customers-monthly-dp-preview-design.md`

## Global Constraints

- Month key is `statusDates.payment["DP paid"]` → `YYYY-MM` sliced from the ISO day (no timezone shift).
- Missing DP → `__none__` / "No DP date"; never invent a payment day.
- Full mirror metrics: orders, value, manufacturing cost, profit via `quoteProfitSummary` on each bucket.
- Hide completed does not change lifetime or monthly figures.
- Test quotes stay out (`quotesForCustomerBook`).
- Cost modal: reservation pesos once (in breakdown with tips); Manufacturing cost stays as Totals headline + breakdown sum row.
- Monthly filter on cost/demand modals is out of scope.
- Never point `POSTGRES_URL` / `.env.local` at live shop for verification — use `npm test` / existing PGlite copy (`npm run pg:dev`).
- Do not commit unless the user explicitly asks (repo rule overrides plan commit checkboxes — treat commit steps as optional / skip).

---

## File map

| File | Responsibility |
|------|----------------|
| `lib/shop-model.mjs` | `monthLabelFromKey`, `customerBookByDpMonth`, `pickCustomerDpMonthKey` |
| `tests/shop-model.test.mjs` | Unit coverage for bucketing + default key |
| `webapp/index.html` | Month panel markup/CSS/wiring; cost modal dedupe |
| `tests/ui-sorting-and-texts.test.mjs` | Markup asserts for month panel + tip placement |
| `docs/superpowers/specs/2026-12-02-customers-monthly-dp-preview-design.md` | Status → built when done |
| `docs/superpowers/specs/2026-12-01-electricity-machine-cost-split-design.md` | Totals reservation rows → tips on breakdown |
| `docs/superpowers/specs/2026-11-30-manufacturing-cost-breakdown-design.md` | Totals narrative align |

---

### Task 1: DP-month book helpers

**Files:**
- Modify: `lib/shop-model.mjs` (near `quoteProfitSummary` / status-date helpers, after `quotesForCustomerBook` ~2622 or after `statusDateFor` ~3993)
- Test: `tests/shop-model.test.mjs`

**Interfaces:**
- Consumes: `quotesForCustomerBook`, `statusDateFor`, `isIsoDate`, `quoteProfitSummary`
- Produces:
```js
monthLabelFromKey(key)
// "2025-12" -> "December 2025"; "__none__" -> "No DP date"; junk -> ""

customerBookByDpMonth(quotes, findProduct, rates)
// -> {
//   months: [{
//     key, label, count, value, cost, profit,
//     uncosted, live, estimated, recovered
//   }],  // newest YYYY-MM first; empty months omitted
//   unassigned: same shape with key "__none__" | null
// }

pickCustomerDpMonthKey(book, preferredKey, todayYm)
// book = return of customerBookByDpMonth
// todayYm = "YYYY-MM"
// If preferredKey is still a valid month key or "__none__" (when unassigned), keep it.
// Else: todayYm if present in months; else months[0].key; else "__none__" if unassigned; else "".
```

- [ ] **Step 1: Write the failing tests**

Add import of the three new symbols next to existing shop-model imports. Near the status-date / profit-summary tests:

```js
test("monthLabelFromKey formats YYYY-MM and No DP date", () => {
  assert.equal(monthLabelFromKey("2025-12"), "December 2025");
  assert.equal(monthLabelFromKey("2026-01"), "January 2026");
  assert.equal(monthLabelFromKey("__none__"), "No DP date");
  assert.equal(monthLabelFromKey(""), "");
  assert.equal(monthLabelFromKey("bad"), "");
});

test("customerBookByDpMonth buckets by DP paid day", () => {
  const line = { qty: 1, unitPrice: 100, productId: "", production: "" };
  const dec = {
    id: "q-dec",
    lines: [line],
    statusDates: applyStatusProgression({}, "payment", "DP paid", "2025-12-15"),
  };
  const nov = {
    id: "q-nov",
    lines: [{ qty: 1, unitPrice: 50, productId: "", production: "" }],
    statusDates: applyStatusProgression({}, "payment", "DP paid", "2025-11-01"),
  };
  const pending = { id: "q-pend", lines: [line], payStatus: "Pending" };
  const testQ = {
    id: "q-test",
    isTest: true,
    lines: [line],
    statusDates: applyStatusProgression({}, "payment", "DP paid", "2025-12-20"),
  };
  const book = customerBookByDpMonth([dec, nov, pending, testQ], () => null, RATES2);
  assert.equal(book.months.length, 2);
  assert.equal(book.months[0].key, "2025-12");
  assert.equal(book.months[0].label, "December 2025");
  assert.equal(book.months[0].count, 1);
  assert.equal(book.months[0].value, 100);
  assert.equal(book.months[1].key, "2025-11");
  assert.equal(book.months[1].count, 1);
  assert.ok(book.unassigned);
  assert.equal(book.unassigned.key, "__none__");
  assert.equal(book.unassigned.count, 1);
  assert.equal(book.unassigned.value, 100);
});

test("Fully Paid progression backfills DP into a month", () => {
  const dates = applyStatusProgression({}, "payment", "Fully Paid", "2026-02-10");
  const q = {
    id: "q1",
    lines: [{ qty: 1, unitPrice: 20, productId: "", production: "" }],
    statusDates: dates,
  };
  const book = customerBookByDpMonth([q], () => null, RATES2);
  assert.equal(book.months.length, 1);
  assert.equal(book.months[0].key, "2026-02");
  assert.equal(book.unassigned, null);
});

test("pickCustomerDpMonthKey keeps preferred then falls back", () => {
  const line = { qty: 1, unitPrice: 10, productId: "", production: "" };
  const book = customerBookByDpMonth([
    {
      id: "a",
      lines: [line],
      statusDates: applyStatusProgression({}, "payment", "DP paid", "2025-10-01"),
    },
    {
      id: "b",
      lines: [line],
      statusDates: applyStatusProgression({}, "payment", "DP paid", "2025-08-01"),
    },
    { id: "c", lines: [line] },
  ], () => null, RATES2);
  assert.equal(pickCustomerDpMonthKey(book, "2025-08", "2025-12"), "2025-08");
  assert.equal(pickCustomerDpMonthKey(book, "2025-12", "2025-12"), "2025-10",
    "today missing → most recent month");
  assert.equal(pickCustomerDpMonthKey(book, "", "2025-10"), "2025-10");
  assert.equal(pickCustomerDpMonthKey(book, "__none__", "2025-12"), "__none__");
  assert.equal(pickCustomerDpMonthKey(book, "gone", "2099-01"), "2025-10");
  const onlyNone = customerBookByDpMonth([{ id: "c", lines: [line] }], () => null, RATES2);
  assert.equal(pickCustomerDpMonthKey(onlyNone, "", "2025-12"), "__none__");
  assert.equal(pickCustomerDpMonthKey({ months: [], unassigned: null }, "", "2025-12"), "");
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/shop-model.test.mjs`

Expected: FAIL — `monthLabelFromKey` / `customerBookByDpMonth` / `pickCustomerDpMonthKey` not exported (or ReferenceError on import).

- [ ] **Step 3: Implement the helpers**

In `lib/shop-model.mjs`:

```js
var MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function monthLabelFromKey(key) {
  var k = String(key || "");
  if (k === "__none__") return "No DP date";
  if (!/^\d{4}-\d{2}$/.test(k)) return "";
  var month = Number(k.slice(5, 7));
  if (month < 1 || month > 12) return "";
  return MONTH_NAMES[month - 1] + " " + k.slice(0, 4);
}

function dpMonthKeyForQuote(q) {
  var day = statusDateFor(q, "payment", "DP paid");
  if (!isIsoDate(day)) return "__none__";
  return day.slice(0, 7);
}

function bucketSummary(quotes, findProduct, rates, key) {
  var sum = quoteProfitSummary(quotes, findProduct, rates);
  return {
    key: key,
    label: monthLabelFromKey(key),
    count: sum.count,
    value: sum.value,
    cost: sum.cost,
    profit: sum.profit,
    uncosted: sum.uncosted,
    live: sum.live,
    estimated: sum.estimated,
    recovered: sum.recovered,
  };
}

export function customerBookByDpMonth(quotes, findProduct, rates) {
  var book = quotesForCustomerBook(quotes);
  var byMonth = {};
  var none = [];
  book.forEach(function (q) {
    var key = dpMonthKeyForQuote(q);
    if (key === "__none__") {
      none.push(q);
      return;
    }
    if (!byMonth[key]) byMonth[key] = [];
    byMonth[key].push(q);
  });
  var months = Object.keys(byMonth).sort().reverse().map(function (key) {
    return bucketSummary(byMonth[key], findProduct, rates, key);
  });
  var unassigned = none.length
    ? bucketSummary(none, findProduct, rates, "__none__")
    : null;
  return { months: months, unassigned: unassigned };
}

export function pickCustomerDpMonthKey(book, preferredKey, todayYm) {
  var months = book && Array.isArray(book.months) ? book.months : [];
  var unassigned = book && book.unassigned ? book.unassigned : null;
  function hasMonth(key) {
    for (var i = 0; i < months.length; i++) {
      if (months[i].key === key) return true;
    }
    return false;
  }
  var preferred = String(preferredKey || "");
  if (preferred === "__none__" && unassigned) return "__none__";
  if (preferred && hasMonth(preferred)) return preferred;
  var today = String(todayYm || "");
  if (today && hasMonth(today)) return today;
  if (months.length) return months[0].key;
  if (unassigned) return "__none__";
  return "";
}
```

Place `monthLabelFromKey` / `customerBookByDpMonth` / `pickCustomerDpMonthKey` where `statusDateFor` is already defined (or after `quoteProfitSummary` if you forward-declare — prefer after `statusDateFor` so `dpMonthKeyForQuote` can call it without hoisting issues; function declarations are fine either way in this file's style).

If helpers sit before `statusDateFor`, use the existing function once it is defined — in this file exports are function declarations / `export function`, so order among `export function`s is fine as long as nothing runs at load. Prefer placing the new block **immediately after** `statusDateFor`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/shop-model.test.mjs`

Expected: PASS for the new tests (full file green).

- [ ] **Step 5: Commit (optional — only if user asked)**

```bash
git add lib/shop-model.mjs tests/shop-model.test.mjs
git commit -m "$(cat <<'EOF'
Add customer book bucketing by DP-paid month.

EOF
)"
```

---

### Task 2: Cost modal reservation dedupe

**Files:**
- Modify: `webapp/index.html` (`renderCostBreakdown` ~16897–16978)
- Modify: `tests/ui-sorting-and-texts.test.mjs` (~267–271)
- Modify: `docs/superpowers/specs/2026-12-01-electricity-machine-cost-split-design.md` (Totals reservation section)
- Modify: `docs/superpowers/specs/2026-11-30-manufacturing-cost-breakdown-design.md` (Totals panel row list)

**Interfaces:**
- Consumes: existing `quoteManufacturingBreakdown` fields; tip strings already in source
- Produces: Totals = filament g + print time + Manufacturing cost; tips on breakdown Material / Electricity / Machine cost

- [ ] **Step 1: Update the UI markup assert**

Replace the tip test so tips are still required, and Totals no longer builds the three peso rows via the old tip helper pattern next to Totals-only labels. Concrete assert:

```js
test("customers cost reservation tips live on Cost breakdown rows", () => {
  assert.match(html, /Set this aside to restock filament/);
  assert.match(html, /Set this aside for the electricity bill/);
  assert.match(html, /Set this aside for the machines/);
  /* Totals must not still emit Filament cost as a tipped Totals row.
     The tip strings stay, but the Totals section only lists physical rows + Manufacturing cost. */
  const renderAt = html.indexOf("function renderCostBreakdown");
  assert.ok(renderAt > 0);
  const render = html.slice(renderAt, renderAt + 4500);
  assert.match(render, /costListRowWithTip\(\s*"Material"/);
  assert.match(render, /costListRowWithTip\(\s*"Electricity"/);
  assert.match(render, /costListRowWithTip\(\s*"Machine cost"/);
  assert.doesNotMatch(render, /costListRowWithTip\(\s*"Filament cost"/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/ui-sorting-and-texts.test.mjs`

Expected: FAIL — still uses `Filament cost` tipped rows in Totals; Material not tipped.

- [ ] **Step 3: Change `renderCostBreakdown`**

In Totals section, keep only:

```js
var html = "<section class=\"demand-section\"><h3>Totals</h3><ul class=\"demand-list\">";
html += costListRow("Total filament", gramsLoose(summary.grams));
html += costListRow("Total print time", minutes(summary.minutes));
html += costListRow("Manufacturing cost", money(summary.recomputedCost));
html += "</ul></section>";
```

In Cost breakdown, replace the three `alwaysCostRow` calls for Material / Electricity / Machine cost with tipped rows (same tip copy as before):

```js
html += costListRowWithTip(
  "Material",
  money(summary.material || 0),
  "What those grams cost at each quote's rates. Set this aside to restock filament."
);
html += costListRowWithTip(
  "Electricity",
  money(summary.electricity || 0),
  "Power used for the print hours. Set this aside for the electricity bill."
);
html += costListRowWithTip(
  "Machine cost",
  money(summary.machineCost || 0),
  "Printer wear and maintenance for those hours. Set this aside for the machines."
);
```

Leave Labor / extras / Failure / Recorded / Manufacturing cost sum row as today (`alwaysCostRow` / `costRowIfPositive` / `is-total`).

- [ ] **Step 4: Align prior specs**

In `2026-12-01-electricity-machine-cost-split-design.md`:

- Customers Totals table: remove the three reservation peso rows from the required Totals list; state tips live on Cost breakdown Material / Electricity / Machine cost.
- Tests bullet that required Totals peso rows → breakdown tips instead.
- Decision log row "Customers Totals" → "Tips on breakdown rows; Totals = filament / time / Manufacturing cost".

In `2026-11-30-manufacturing-cost-breakdown-design.md` UI copy table: Totals panel = Total filament, Total print time, Manufacturing cost (no Filament cost / Electricity / Machine cost pesos).

- [ ] **Step 5: Run tests**

Run:

```bash
node --test tests/ui-sorting-and-texts.test.mjs tests/shop-model.test.mjs
```

Expected: PASS.

Manual (PGlite already on `:3999` with code `test`): Customers → Total manufacturing cost `i` → Totals shows three rows only; Cost breakdown has tipped Material / Electricity / Machine cost; no duplicate reservation pesos.

- [ ] **Step 6: Commit (optional — only if user asked)**

```bash
git add webapp/index.html tests/ui-sorting-and-texts.test.mjs \
  docs/superpowers/specs/2026-12-01-electricity-machine-cost-split-design.md \
  docs/superpowers/specs/2026-11-30-manufacturing-cost-breakdown-design.md
git commit -m "$(cat <<'EOF'
Dedupe manufacturing cost modal reservation pesos into the breakdown.

EOF
)"
```

---

### Task 3: Monthly preview panel UI

**Files:**
- Modify: `webapp/index.html` (CSS near `.cust-summary` ~1343; markup after `.cust-summary` ~3326; `custInit` ~13937; `renderCustomers` ~16653; `wireCustomers`)
- Modify: `tests/ui-sorting-and-texts.test.mjs`

**Interfaces:**
- Consumes: `customerBookByDpMonth`, `pickCustomerDpMonthKey`, `monthLabelFromKey`, `recordProfitStats` rates path (`compute(state.inputs)`), `todayISO`, `money`, `esc`
- Produces: `#custMonthPanel` with prev/next, title, unassigned control, four metric cells; `ui.custDpMonthKey`

- [ ] **Step 1: Write failing markup/CSS asserts**

```js
test("customers monthly DP preview shell is present", () => {
  assert.match(html, /id="custMonthPanel"/);
  assert.match(html, /id="custMonthPrev"/);
  assert.match(html, /id="custMonthNext"/);
  assert.match(html, /id="custMonthTitle"/);
  assert.match(html, /id="custMonthNone"/);
  assert.match(html, /id="custMonthCount"/);
  assert.match(html, /id="custMonthValue"/);
  assert.match(html, /id="custMonthCost"/);
  assert.match(html, /id="custMonthProfit"/);
  assert.match(html, /Monthly preview/);
  assert.match(html, /Orders land in the month their DP was paid/);
  const css = styleBlock();
  assert.match(css, /\.cust-month-panel/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/ui-sorting-and-texts.test.mjs`

Expected: FAIL — ids missing.

- [ ] **Step 3: Add CSS**

After `.cust-summary{...}` (~1343):

```css
  .cust-month-panel{
    background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-xl);
    box-shadow:var(--shadow);padding:12px 14px;margin:0 0 14px;
  }
  .cust-month-panel[hidden]{display:none}
  .cust-month-head{
    display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px 16px;
    margin-bottom:10px;
  }
  .cust-month-label{
    font-size:10.5px;letter-spacing:.07em;text-transform:uppercase;color:var(--km-muted);font-weight:650;
  }
  .cust-month-nav{display:flex;align-items:center;gap:8px;min-width:0}
  .cust-month-title{
    font-size:15px;font-weight:680;color:var(--ink);letter-spacing:-.01em;
    font-variant-numeric:tabular-nums;min-width:9ch;text-align:center;
  }
  .cust-month-metrics{
    display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px 12px;
  }
  .cust-month-metric .lab{
    font-size:10.5px;letter-spacing:.07em;text-transform:uppercase;color:var(--km-muted);font-weight:650;
  }
  .cust-month-metric .val{
    font-size:18px;font-weight:680;color:var(--ink);font-variant-numeric:tabular-nums;
    letter-spacing:-.01em;margin-top:2px;
  }
  .cust-month-metric .val.profit-val{color:var(--green)}
  .cust-month-metric .val.profit-val.is-loss{color:var(--danger)}
  .cust-month-none.is-on{font-weight:680;text-decoration:underline;text-underline-offset:3px}
  @media (max-width:720px){
    .cust-month-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}
  }
```

Optional light transition on title only:

```css
  .cust-month-title{transition:opacity .15s ease}
  .cust-month-title.is-swap{opacity:.35}
```

- [ ] **Step 4: Add markup**

Immediately after the closing `</div>` of `.cust-summary` (before `.products-head`):

```html
      <div class="cust-month-panel" id="custMonthPanel" hidden>
        <div class="cust-month-head">
          <div>
            <div class="cust-month-label sect-tip" tabindex="0">Monthly preview · by DP paid
              <span class="sect-tip-box" role="tooltip">Orders land in the month their DP was paid. Lifetime totals above still cover the whole book. Test quotes are left out.</span>
            </div>
          </div>
          <div class="cust-month-nav">
            <button class="btn small" type="button" id="custMonthPrev" aria-label="Previous month">‹</button>
            <div class="cust-month-title" id="custMonthTitle">—</div>
            <button class="btn small" type="button" id="custMonthNext" aria-label="Next month">›</button>
            <button class="btn small" type="button" id="custMonthNone" hidden>No DP date</button>
          </div>
        </div>
        <div class="cust-month-metrics">
          <div class="cust-month-metric">
            <div class="lab">Orders</div>
            <div class="val" id="custMonthCount">0</div>
          </div>
          <div class="cust-month-metric">
            <div class="lab">Value</div>
            <div class="val" id="custMonthValue">₱0.00</div>
          </div>
          <div class="cust-month-metric">
            <div class="lab">Mfg cost</div>
            <div class="val" id="custMonthCost">₱0.00</div>
          </div>
          <div class="cust-month-metric">
            <div class="lab">Profit</div>
            <div class="val profit-val" id="custMonthProfit">₱0.00</div>
          </div>
        </div>
      </div>
```

- [ ] **Step 5: Wire state + render**

Extend `custInit` id list with:
`custMonthPanel`, `custMonthPrev`, `custMonthNext`, `custMonthTitle`, `custMonthNone`, `custMonthCount`, `custMonthValue`, `custMonthCost`, `custMonthProfit`.

Initialize once (near other `ui.` fields, or in `custInit`):

```js
if (ui.custDpMonthKey === undefined) ui.custDpMonthKey = "";
```

Add helpers near `recordProfitStats`:

```js
function customerDpMonthBook() {
  return customerBookByDpMonth(
    state.quotes,
    findProduct,
    compute(state.inputs)
  );
}

function todayYearMonth() {
  return String(todayISO() || "").slice(0, 7);
}

function bucketForDpKey(book, key) {
  if (key === "__none__") return book.unassigned || null;
  var months = book.months || [];
  for (var i = 0; i < months.length; i++) {
    if (months[i].key === key) return months[i];
  }
  return null;
}

function renderCustomerMonthPreview() {
  if (!cEls.custMonthPanel) return;
  var book = customerDpMonthBook();
  var empty = !(book.months && book.months.length) && !book.unassigned;
  cEls.custMonthPanel.hidden = empty;
  if (empty) return;

  ui.custDpMonthKey = pickCustomerDpMonthKey(book, ui.custDpMonthKey, todayYearMonth());
  var bucket = bucketForDpKey(book, ui.custDpMonthKey);
  if (!bucket) return;

  if (cEls.custMonthTitle) cEls.custMonthTitle.textContent = bucket.label;
  if (cEls.custMonthCount) cEls.custMonthCount.textContent = String(bucket.count);
  if (cEls.custMonthValue) cEls.custMonthValue.textContent = money(bucket.value);
  if (cEls.custMonthCost) cEls.custMonthCost.textContent = money(bucket.cost);
  if (cEls.custMonthProfit) {
    cEls.custMonthProfit.textContent = money(bucket.profit);
    cEls.custMonthProfit.classList.toggle("is-loss", bucket.profit < 0);
  }

  var monthKeys = (book.months || []).map(function (m) { return m.key; });
  var onNone = ui.custDpMonthKey === "__none__";
  var idx = monthKeys.indexOf(ui.custDpMonthKey);
  if (cEls.custMonthPrev) {
    cEls.custMonthPrev.disabled = onNone ? !monthKeys.length : idx >= monthKeys.length - 1;
  }
  if (cEls.custMonthNext) {
    cEls.custMonthNext.disabled = onNone ? !monthKeys.length : idx <= 0;
  }
  if (cEls.custMonthNone) {
    var n = book.unassigned ? book.unassigned.count : 0;
    cEls.custMonthNone.hidden = !book.unassigned;
    cEls.custMonthNone.textContent = "No DP date (" + n + ")";
    cEls.custMonthNone.classList.toggle("is-on", onNone);
    cEls.custMonthNone.setAttribute("aria-pressed", onNone ? "true" : "false");
  }
}
```

Nav semantics (months sorted newest-first):

- **Next (›)** = newer → lower index → `monthKeys[idx - 1]`
- **Prev (‹)** = older → higher index → `monthKeys[idx + 1]`
- From `__none__`, ‹ / › jump to oldest / newest month when months exist (‹ → `monthKeys[monthKeys.length - 1]`, › → `monthKeys[0]`), or disable both if no months.

Call `renderCustomerMonthPreview()` at the end of the lifetime-card updates inside `renderCustomers` (after profit card, before or after demand/cost modal refresh).

In `wireCustomers`, bind:

```js
if (cEls.custMonthPrev) cEls.custMonthPrev.addEventListener("click", function () {
  var book = customerDpMonthBook();
  var keys = (book.months || []).map(function (m) { return m.key; });
  if (!keys.length) return;
  if (ui.custDpMonthKey === "__none__") {
    ui.custDpMonthKey = keys[keys.length - 1];
  } else {
    var i = keys.indexOf(ui.custDpMonthKey);
    if (i >= 0 && i < keys.length - 1) ui.custDpMonthKey = keys[i + 1];
  }
  renderCustomerMonthPreview();
});
if (cEls.custMonthNext) cEls.custMonthNext.addEventListener("click", function () {
  var book = customerDpMonthBook();
  var keys = (book.months || []).map(function (m) { return m.key; });
  if (!keys.length) return;
  if (ui.custDpMonthKey === "__none__") {
    ui.custDpMonthKey = keys[0];
  } else {
    var i = keys.indexOf(ui.custDpMonthKey);
    if (i > 0) ui.custDpMonthKey = keys[i - 1];
  }
  renderCustomerMonthPreview();
});
if (cEls.custMonthNone) cEls.custMonthNone.addEventListener("click", function () {
  ui.custDpMonthKey = "__none__";
  renderCustomerMonthPreview();
});
```

No new persisted field.

- [ ] **Step 6: Run automated tests**

Run:

```bash
node --test tests/ui-sorting-and-texts.test.mjs tests/shop-model.test.mjs
```

Expected: PASS.

- [ ] **Step 7: Manual verify on PGlite**

With `npm run pg:dev` (code `test`):

1. Customers tab → monthly panel under lifetime cards.
2. ‹ › moves between months that have DP-stamped orders; empty months skipped.
3. **No DP date (N)** appears when unstamped orders exist; selecting it shows their four figures.
4. Hide completed does **not** change monthly or lifetime numbers.
5. Lifetime cards still match full-book totals.
6. Cost modal still deduped (Task 2).

- [ ] **Step 8: Mark design built + commit (optional)**

Set `docs/superpowers/specs/2026-12-02-customers-monthly-dp-preview-design.md` header to `Approved 2026-12-02. Built the same day.` (or actual build date).

```bash
git add webapp/index.html tests/ui-sorting-and-texts.test.mjs \
  docs/superpowers/specs/2026-12-02-customers-monthly-dp-preview-design.md
git commit -m "$(cat <<'EOF'
Add Customers monthly preview bucketed by DP paid.

EOF
)"
```

---

## Spec coverage checklist

| Spec requirement | Task |
| --- | --- |
| Bucket by DP paid `YYYY-MM` | 1 |
| Unassigned No DP date | 1 |
| Full mirror metrics | 1 + 3 |
| Default selection rules | 1 (`pickCustomerDpMonthKey`) + 3 |
| Hide completed ignored for totals | 3 (no filter in book helpers) |
| Month switcher UI | 3 |
| Cost modal dedupe + tips on breakdown | 2 |
| Prior spec narrative updates | 2 |
| Out of scope monthly modal filter | — (not implemented) |

## Self-review notes

- No placeholders left in steps.
- Helper names consistent: `customerBookByDpMonth`, `pickCustomerDpMonthKey`, `monthLabelFromKey`.
- Nav index math matches newest-first sort from Task 1.
- Tip strings unchanged from electricity-split spec so cash-set-aside language survives the move.
