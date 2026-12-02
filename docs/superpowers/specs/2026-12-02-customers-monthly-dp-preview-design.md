# Customers monthly preview (by DP paid) + cost modal dedupe

Approved 2026-12-02. Built the same day.

## Problem

The Customers tab shows four **lifetime** figures — recorded orders, total
value, total manufacturing cost, and total profit. End-of-month cash planning
needs the same four figures **per calendar month**, keyed by when the buyer
first paid (DP), not when the quote was written.

Separately, the Manufacturing cost breakdown modal repeats the same peso rows
in Totals and Cost breakdown (Filament cost ≡ Material, Electricity, Machine
cost, and Manufacturing cost twice).

## Goals

- Keep the four lifetime cards unchanged.
- Add a monthly preview under them that mirrors the same four metrics for one
  selected month (or the unassigned bucket).
- Bucket an order by `statusDates.payment["DP paid"]`.
- Keep quotes with no DP stamp visible in a **No DP date** bucket (do not invent
  a payment day).
- Hide completed filters the table only — lifetime and monthly figures always
  use the full customer book (test quotes still excluded).
- Deduplicate the cost modal: reservation pesos (Material / Electricity /
  Machine cost) appear once; Manufacturing cost stays as Totals headline plus
  the breakdown sum row.

## Non-goals

- Filtering the cost / demand modals by the selected month (v1 stays book-wide).
- Auto-backfilling DP dates onto older settled quotes.
- Persisting the selected month across reloads.
- Changing Hide completed, quote costing, or `quoteProfitSummary` definitions.
- A stacked multi-month ledger or expandable-per-card month lists.

## Decision

**Approach: month switcher above a compact four-metric preview.**

Lifetime strip stays the headline. A soft panel under it shows ‹ Month › (or
No DP date) and the same four figures for that bucket. Empty months are skipped.

Month key is the first payment milestone day. Jumping Pending → Fully Paid
already backfills `DP paid` with that day via `applyStatusProgression`, so
cash-settled stamped orders still land in a month.

## Bucketing

| Quote | Bucket |
| --- | --- |
| Customer-book quote with ISO `statusDates.payment["DP paid"]` | `YYYY-MM` sliced from that calendar day string (no timezone shift) |
| Customer-book quote with no usable DP stamp | `__none__` ("No DP date") |
| `isTest === true` | Excluded (`quotesForCustomerBook`) |

Per bucket (and lifetime): **orders, value, manufacturing cost, profit** — same
definitions as today's cards (`quoteGrandTotal` / `quoteLineCost` via
`quoteProfitSummary`). Cost basis notes (live / estimated / recovered /
uncosted) stay on the lifetime cost card; the month strip may show a short note
only when that month has live or estimated lines.

**Default selection**

1. Current calendar month, if it has any DP-stamped orders.
2. Else the most recent month that does.
3. Else **No DP date** when that bucket is non-empty.
4. If the selected key later vanishes (edits), re-apply 1–3.

**Navigation:** ‹ › walks only months that exist in the book. A control shows
**No DP date (N)** when unassigned is non-empty; selecting it makes that the
active "month" title.

## UI

### Overview row

One `.cust-overview` grid above the Customer orders head: two equal columns
on wide screens; stacks under ~900px. When the month panel is hidden (empty
book), the lifetime panel spans the row.

```
┌──────────────────────────────┬──────────────────────────────┐
│  Lifetime (one panel)        │  Monthly preview             │
│  Orders     Value            │  Orders     Value            │
│  Mfg cost   Profit           │  Mfg cost   Profit           │
│  (+ demand / cost i)         │  Monthly · by DP paid        │
│                              │  [ Month dropdown        ▾ ] │
└──────────────────────────────┴──────────────────────────────┘
```

### Lifetime panel (`.cust-summary`)

Same four metrics as before — Recorded orders (+ demand `i`), Total value,
Total manufacturing cost (+ cost `i`), Total profit — in one shared surface
(2×2), not four separate cards.

### Monthly preview panel (`.cust-month-panel`)

- Same four metrics in a 2×2; tabular nums; profit keeps green / loss coloring.
- Controls under the figures: label + tip ("Orders land in the month their DP
  was paid. Lifetime totals beside cover the whole book."), and one
  `#custMonthPick` `<select>` — months newest-first as `Label (count)`, with
  `No DP date (N)` as the last option when that bucket exists.
- Empty customer book: hide the month panel — no ghost months.
- No glow, no purple accents.

Selected key lives in page memory only; `renderCustomers` refreshes both
panels.

## Cost modal dedupe

Today Totals duplicates Cost breakdown pesos. After this change:

| Totals (keep) | Cost breakdown (keep) |
| --- | --- |
| Total filament (g) | Material *(tip: restock filament)* |
| Total print time | Electricity *(tip: electricity bill)* |
| Manufacturing cost (one figure) | Machine cost *(tip: machines)* |
| | Labor → extras → Failure → Recorded removed |
| | Manufacturing cost (sum row) |

Drop Filament cost / Electricity / Machine cost peso rows from Totals. Move
their existing reservation tips onto the matching Cost breakdown rows so
cash-set-aside guidance appears once. Material remains the same aggregate as
the old Totals "Filament cost" (`summary.material`).

Update related copy in
[`2026-12-01-electricity-machine-cost-split-design.md`](2026-12-01-electricity-machine-cost-split-design.md)
and
[`2026-11-30-manufacturing-cost-breakdown-design.md`](2026-11-30-manufacturing-cost-breakdown-design.md)
when implementing (Totals reservation peso rows → tips on breakdown rows).

## Model API

New pure helper in `lib/shop-model.mjs` (unit-tested without a browser):

```js
customerBookByDpMonth(quotes, findProduct, rates)
// → {
//   months: [{ key: "2025-12", label: "December 2025", count, value, cost, profit, … }],
//   unassigned: { key: "__none__", label: "No DP date", count, value, cost, profit, … } | null
// }
```

- Filter with `quotesForCustomerBook`.
- Resolve DP day via `statusDateFor(quote, "payment", "DP paid")` (or equivalent).
- Per bucket, call `quoteProfitSummary` on that subset.
- Sort `months` newest `YYYY-MM` first.
- Return `unassigned: null` when empty.
- Omit empty months.

No new persisted fields; no migration.

## Seams

| Area | Touch |
| --- | --- |
| Model | `customerBookByDpMonth` + tests in `tests/shop-model.test.mjs` |
| Customers UI | Month panel markup/CSS; wire in `renderCustomers` / `wireCustomers` in `webapp/index.html` |
| Cost modal | `renderCostBreakdown` — drop Totals reservation peso rows; tip Material / Electricity / Machine cost |
| Inspect / reconcile | Only if monthly figures need a script assertion; lifetime reconcile unchanged |
| Prior specs | Electricity / manufacturing-cost Totals narrative |

## Testing

- DP on 2025-12-01 → December 2025 bucket.
- Pending → Fully Paid same day → DP stamp backfill → that month.
- No `statusDates` / no DP → unassigned; still in lifetime cards.
- Test quote excluded from months and unassigned.
- Default selection rules above.
- Empty months never listed for ‹ ›.
- Hide completed does not change monthly or lifetime totals.
- Cost modal Totals has no Filament cost / Electricity / Machine cost peso rows;
  those amounts appear once in Cost breakdown with tips; Manufacturing cost
  once in Totals and once as the breakdown sum row.

## Decision log

| Topic | Decision |
| --- | --- |
| Month key | `statusDates.payment["DP paid"]` |
| Missing DP | Unassigned "No DP date" bucket |
| Metrics | Full mirror: orders, value, cost, profit |
| Hide completed | Table only (option A) |
| Layout | Two-column overview: lifetime panel + month switcher (approach 1 evolved) |
| Cost modal | Totals = physical + headline cost; tips on breakdown rows |
| Monthly cost modal | Out of scope v1 |
