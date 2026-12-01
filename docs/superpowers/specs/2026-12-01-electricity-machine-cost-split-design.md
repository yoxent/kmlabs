# Electricity and Machine cost split (breakdown displays)

Date: 2026-12-01
Status: implemented

## Problem

The printer hourly rate is already two numbers:

- **Electricity** = `watts ÷ 1000 × ₱/kWh`
- **Machine cost** = `purchase ÷ life hours + maintenance per hour`

Products and the Customers manufacturing-cost modal fold them into one
**Machine time** row. The Calculator correctly keeps one Machine card (shop
electricity + per-printer block). Breakdown readers need the split so power
spend is visible apart from depreciation and maintenance.

Notion page 02 already states this math; the UI never showed it.

## Goal

Show **Electricity** and **Machine cost** as separate always-on rows wherever
**Machine time** appears as a money line in a cost breakdown. Their sum equals
today’s machine figure. Manufacturing cost, failure base, selling price, and
stored snapshots stay the same (unrounded).

## Non-goals

- Changing the Calculator Machine card or its combined “per print-hour” chip
- A new Round manufacturing cost toggle (Round price stays selling-price only)
- Rewriting `costSnapshot` history or extending it with component fields
- Renaming cost-basis text `machine ₱X/h` (that string still means the full
  printer hourly rate)
- Rewording Failure / Pricing / Customers tips that say “machine time” as a
  concept

## Model

### Hourly split

Next to `printerPerHour(printer, kwh)`:

| Piece | Formula |
| --- | --- |
| Electricity / h | `watts / 1000 * kwh` |
| Machine cost / h | `purchasePrice / lifeHours + maintPerHour` |
| Combined / h | sum of the two (= today’s `printerPerHour`) |

`printerRates` / `deriveRates` may expose the split on each printer (and keep
`perHour`). Callers that only need a single rate keep using `perHour`.

### `pieceCost`

Add unit and batch fields:

- `electricity`, `batchElectricity`
- `machineCost`, `batchMachineCost`

Keep `machine` / `batchMachine` as their sums so failure
(`material + machine + labor`) and existing callers do not change.

Allocation (share / total-loss) matches today’s `machine` rules.

### Fallback when the rate cannot be split

Some fixtures and thin rate objects only carry a combined `perHour` (no watts /
purchase / maint). Then:

- Entire money amount → **Machine cost**
- **Electricity** = 0
- Both rows still render

Deleted-product recovered floor (`deletedProductLineParts`) uses the same rule
against the rates’ default printer / `perHour`.

### `quoteManufacturingBreakdown`

Aggregate `electricity` and `machineCost` (and batch variants on total-loss)
the same way `machine` is aggregated today. Return both cent-rounded fields.
Keep `machine` as `electricity + machineCost` (raw and displayed) for
compatibility.

`recomputedRaw` continues to add the combined machine amount (equivalent to
adding the two split raw fields). `displayedMoneySum` / the printed cost-row
list uses Electricity and Machine cost as two entries instead of one Machine
time line.

## UI

| Surface | Change |
| --- | --- |
| Products cost breakdown (`breakdownRowsFor`) | Replace Machine time with Electricity, then Machine cost (both always shown, including ₱0.00) |
| Customers manufacturing-cost modal — Cost breakdown | Same two rows, same order |
| Customers manufacturing-cost modal — Totals | Total filament, Total print time, Manufacturing cost only (reservation tips on Cost breakdown) |
| Products panel Totals | Unchanged (Batch filament / time / cost only) |
| Calculator | Unchanged |
| Round price | Unchanged (suggested selling price only) |

Row order in the Cost breakdown:

1. Material  
2. Electricity  
3. Machine cost  
4. Labor  
5. …extras…  
6. Failure allowance  
7. (Customers only) Recorded (product removed) when needed  
8. Manufacturing cost / Batch cost sum row  

### Customers modal reservation tips (Cost breakdown)

Book-level **Totals** stay a quick scan: Total filament, Total print time,
Manufacturing cost only — no duplicate reservation peso rows.

Reservation `sect-tip` copy lives on the Cost breakdown rows Material,
Electricity, and Machine cost (same aggregated figures as before from
`quoteManufacturingBreakdown`):

| Row | Tip |
| --- | --- |
| Material | What those grams cost at each quote’s rates. Set this aside to restock filament. |
| Electricity | Power used for the print hours. Set this aside for the electricity bill. |
| Machine cost | Printer wear and maintenance for those hours. Set this aside for the machines. |

No “To reserve” subheading. Manufacturing cost on Totals and the breakdown sum
row remain the full recomputed total.

## Rounding

No new product toggle.

Breakdown money stays as today: each row `Math.round(n * 100) / 100`, shown as
`₱#.##`. Manufacturing cost on the product panel remains the sum of those
rounded lines (`displayedLines`). Splitting one Machine time line into two may
change the printed manufacturing cost by at most ₱0.01 versus the previous
single rounded machine line; that is accepted. Unrounded `pieceCost` / pricing
are unchanged.

## Tests

- Hourly split: electricity/h + machine/h = `printerPerHour`
- `pieceCost`: `electricity + machineCost === machine` (and batch equivalents)
- Unsplittable rates: all money on `machineCost`, electricity 0
- Product breakdown / Customers modal fixtures list Electricity and Machine
  cost; recomputed total still matches the sum of displayed rows
- Customers Cost breakdown Material, Electricity, and Machine cost carry
  reservation tips; Totals lists only filament, print time, and Manufacturing cost
- Existing failure / snapshot / selling-price tests stay green without depending
  on a single Machine time label

## Docs to update when implementing

- This spec (status → implemented)
- `docs/superpowers/specs/2026-11-30-manufacturing-cost-breakdown-design.md`
  (Machine time → Electricity + Machine cost; breakdown reservation tips)
- Implementation plan under `docs/superpowers/plans/` when written

## Decision log

| Topic | Decision |
| --- | --- |
| Labels | Electricity, Machine cost |
| Machine cost contents | Depreciation + maintenance |
| Calculator | Stay combined |
| Round cost checkbox | Out of scope |
| Unsplittable rates | All → Machine cost; Electricity ₱0 |
| Display ₱0.01 drift | Accept |
| Snapshot rewrite | No |
| Customers Totals | Total filament, Total print time, Manufacturing cost |
| Reservation tips | On Cost breakdown Material / Electricity / Machine cost |
| Products panel Totals | Out of scope |
