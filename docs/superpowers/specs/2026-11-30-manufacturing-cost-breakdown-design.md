# Manufacturing cost breakdown (Customers)

Date: 2026-11-30
Status: implemented

## Problem

The Customers card **Total manufacturing cost** shows one peso figure and a short
basis note (live / estimated / recovered / uncosted). It does not show how that
money splits into Material, Electricity, Machine cost, Labor, extras, and
Failure — the same rows the Products tab already shows on each product (see
[`2026-12-01-electricity-machine-cost-split-design.md`](2026-12-01-electricity-machine-cost-split-design.md)).

The Recorded orders card already has an `i` button that opens a demand summary
modal. Manufacturing cost has only a long label tooltip. The shop needs the same
affordance: press `i`, see the numeric breakdown.

## Constraints from existing costing

- A saved line's **card** cost comes from `quoteLineCost`, which prefers
  `costSnapshot` (unit cost / total-loss batch cost). Snapshots do **not** store
  Material / Machine / Labor components.
- Each quote may name a **rate slot** (`rateSetId`). Slots hold Calculator /
  Materials `inputs` and, when recorded, a product costing half (`products`).
  Recompute uses `ratesFromSet` / `deriveRates` and `productsWithRateSet`.
- Test quotes stay out of the customer book (`quotesForCustomerBook`).
- A deleted product with a usable snapshot must keep that figure on the card; a
  production-text floor is only for lines with no snapshot (recovered).

## Goal

Add an `i` button on the Total manufacturing cost card that opens a modal with:

1. Book-level **Totals** (filament, print time, then Filament cost / Electricity /
   Machine cost reservation peso rows, then manufacturing cost — see
   [`2026-12-01-electricity-machine-cost-split-design.md`](2026-12-01-electricity-machine-cost-split-design.md))
2. Book-level **Cost breakdown** (Material, Electricity, Machine cost, Labor, … —
   same row vocabulary as the product Cost breakdown panel)
3. A short note when the recomputed total disagrees with the card's recorded
   total

## Approach

**Model summary + thin modal** (same seam as `recordedOrderProductSummary` for
demand).

- Money math lives in `lib/shop-model.mjs` as
  `quoteManufacturingBreakdown(...)`, unit-tested without a browser.
- UI mirrors `demandOverlay`: open / close / Escape / backdrop / focus return.
- Body renders two `field-panel` blocks using existing product-panel markup
  (`mini-h`, `kv`, breakdown table).

Out of scope: extending `costSnapshot` with component fields; changing
`recordProfitStats` so live lines use per-quote rates instead of tab
`state.inputs`.

## Architecture

```
custCostInfo click
  → openCostBreakdown
  → quoteManufacturingBreakdown(quotes, findProduct, findRateSet, fallback)
     (filters with quotesForCustomerBook inside)
  → render two field-panels + optional mismatch note
```

**Trigger:** Total manufacturing cost card becomes `has-action`. Button
`custCostInfo` matches `custDemandInfo` (class, size, position). Label keeps its
existing `sect-tip` (rules). The `i` is for the numeric breakdown only.

**Fallback:** The model cannot see the device's open rate slot. The page passes
`fallback: { rates, products }` — open slot if any, else live inputs/products —
matching `ratesForQuote` when `rateSetId` is empty or unknown.

**Refresh:** If the modal is open, `renderCustomers` re-renders it (same as
demand).

## UI and copy

**Modal shell** (`costOverlay` / `costCard`): title, lead, scroll body, Close.

| Piece | Copy / content |
| --- | --- |
| Title | Manufacturing cost breakdown |
| Lead | `N orders · recomputed from each quote's rate slot. Test quotes are left out.` If any named slot lacks a `products` half, append: product figures for those use today's recipes. |
| Totals panel | Total filament, Total print time; Filament cost, Electricity, Machine cost (reservation peso rows); Manufacturing cost |
| Cost breakdown panel | Material, Electricity, Machine cost, Labor; Design / setup, Hardware / inserts, Finishing / consumables, Packaging, Other (only rows with amount > 0); Failure allowance; sum row Manufacturing cost; optional **Recorded (product removed)** |
| Mismatch | Only when recomputed ≠ recorded within a cent: `Recomputed total is ₱X; the card shows ₱Y. A line keeps the cost it was saved at — Updating a rate slot later, or a quote with no slot, can move the split without rewriting the card.` |

Drop **Suggested selling price** and **Batch cost** — they are product-batch
concepts, not book totals.

**Layout:** `cust-stat-main` wraps lab / val / `custCostNote` so the existing
estimated / live / recovered / uncosted note stays under the figure; the button
aligns top-right like demand.

## Model API

```js
quoteManufacturingBreakdown(quotes, findProduct, findRateSet, fallback)
```

| Argument | Role |
| --- | --- |
| `quotes` | Full list; function applies `quotesForCustomerBook` |
| `findProduct(id)` | Live catalogue lookup |
| `findRateSet(id)` | Slot or null |
| `fallback` | `{ rates, products }` when the quote has no usable slot |

### Per-line rules

| Situation | Breakdown |
| --- | --- |
| Product exists | `productsWithRateSet` for that quote's slot (or fallback products), then `pieceCost` at slot/`fallback` rates. Per sold unit share: money components use `pieceCost`'s per-unit fields `× qty`. Filament and print time use `(batchGrams / successful) × qty` and `(batchMinutes / successful) × qty` when `successful > 0`. Total-loss: add batch money components and batch grams/minutes **once**, never `× qty`. |
| Product gone + usable snapshot | Entire `quoteLineCost` → **Recorded (product removed)**; no Material/Machine split |
| Product gone + no snapshot, readable production text | Material + machine floor only (today's recovered path) |
| Custom / unreadable | Skip (₱0); the card note already counts these |

**Other-line names:** After `productsWithRateSet`, other amounts have empty names
→ bucket as **Other**. When the slot has no products half and the live product is
used as-is, distinct live names may appear as separate rows.

**Rounding:** Aggregate raw amounts, then apply the same display rounding as
product panels (`displayedLines` / cents) once at the book level so printed rows
sum to the printed manufacturing cost.

### Return shape

```js
{
  orders,                    // customer-book order count
  grams, minutes,
  material, machine, labor,
  design, hardware, finishing, packaging,
  other,                     // unnamed / bucketed other
  otherByLabel,              // optional map when live names kept
  failure,
  removed,                   // opaque snapshot bucket
  recomputedCost,            // sum of breakdown after display rounding
  recordedCost,              // same path as the card (quoteLineCost / snapshots)
  slotsWithoutProducts       // boolean: lead needs the "today's recipes" clause
}
```

## Known mismatch causes (by design)

These can make `recomputedCost` ≠ `recordedCost` without being bugs:

1. Rate slot **Updated** after the quote's captures were taken
2. Quote with **no `rateSetId`**, costing at fallback while snapshots used older figures
3. Slot with **no products half** — live recipes + slot rates vs an older capture
4. Card still costs **non-snapshotted** lines via `compute(state.inputs)` while the
   overlay uses per-quote slot/fallback (pre-existing card behaviour; not fixed here)

## Testing

### Unit

Drive `quoteManufacturingBreakdown` only:

1. Empty book → zeros
2. One quote, one product line, known slot → components match `pieceCost × qty`;
   grams/minutes scaled
3. Test quote excluded
4. Snapshotted + product deleted → amount in `removed`, not Material/Machine
5. Deleted, no snapshot, production text → material + machine floor only
6. Custom line → no cost contribution
7. Total-loss line → batch components once, not `× qty`
8. Slot without `products` half → fallback/live product; `slotsWithoutProducts` set
9. Stale snapshot vs slot recompute → `recordedCost` ≠ `recomputedCost`
10. Empty `rateSetId` → uses `fallback`

### UI (light)

- Manufacturing cost card has `custCostInfo` inside `has-action` (same pattern as
  demand info assertions if present)
- Overlay ids exist (`costOverlay`, panels)

### Out of scope

E2E click-through of the modal; changing the Customers card's rate basis for live
lines.

## Decisions log

| Topic | Decision |
| --- | --- |
| Data source for split | Recompute from each quote's rate slot (+ product half), not store components on snapshots |
| Overlay content | Aggregated Totals + Cost breakdown + mismatch note (option B) |
| Implementation shape | Model function + thin modal (approach 2) |
| Deleted + snapshotted | Opaque **Recorded (product removed)**; only split when a recipe exists (policy C) |
| Card live-line rates | Leave as-is; mismatch note covers disagreement |
| Totals rows | Filament, print time; three reservation peso rows (Filament cost, Electricity, Machine cost); manufacturing cost — [`2026-12-01-electricity-machine-cost-split-design.md`](2026-12-01-electricity-machine-cost-split-design.md) |
