# Quote line discount: percent or flat amount

Date: 2026-11-26  
Status: implemented

## Problem

A quote line's discount could only be a percent. The shop sometimes agrees a
round peso figure off an order instead ("₱200 off"), and writing that as a
percent means dividing by the line total and typing a number that is not the
one that was agreed, on a field that only takes one decimal.

## Goals

- The Discount control on a line offers both units: percent of the line, or a
  flat peso amount off it.
- Switching the unit carries the money across, so the buyer pays the same
  amount either way and the switch is only about how the discount is written.
- The percent path behaves exactly as it does today, including the 0–100 clamp
  and the one-decimal rounding, and stored quotes keep their meaning.

## Non-goals

- No changes to product pricing, cost, or margin. A line discount still comes
  off money collected and never off what the pieces cost to make
  (`quoteLineCost` is untouched).
- No order-level discount. Packing, rush fee, and shipping stay charges.
- No schema migration. The fields live inside the existing `app_state` JSONB.

## Model

`lib/shop-model.mjs` owns the arithmetic, because the browser and the server
both need it and the prebuild inlines this module into the client script.

A line keeps two value fields and one unit:

| field | meaning |
|---|---|
| `discountMode` | `"pct"` or `"amount"`. Absent reads as `"pct"`. |
| `discountPct` | percent off the line, 0–100, one decimal |
| `discountAmount` | pesos off the line, floored at zero |

`lineDiscountMode(l)` resolves the mode, so a line recorded before this change
is a percent discount without needing a stored flag.

`quoteLineTotal(l)` computes `qty × unitPrice`, then:

- amount mode: `max(0, gross − discountAmount)`
- percent mode: `gross × (1 − pct/100)`

The flat amount can swallow a whole line but never makes it negative.

`convertLineDiscount(l, mode)` is what the unit switch calls. It reads the
current value as money, writes the same money in the other unit, and clears the
field it is leaving. Percent conversions round to one decimal — the precision
the percent field has always had — so a peso amount that is not a clean
percentage of the line drifts by less than a centavo. That is deliberate: the
alternative is widening the percent field, which changes how every existing
line reads.

## Control

The Discount field keeps its label and gains a small `%`/`₱` select in front of
the number, mirroring the `₱` prefix already used on Unit price. The input's
`max`, `step`, and screen-reader label follow the unit; the mode is also part of
the line's view signature so switching rebuilds the row rather than patching it.

`discountMode` is handled in the `change` listener, not `input`, so the value is
converted once the choice is committed. `input` on the select returns early.

## Buyer-facing copy

`lineDiscountText(l)` now takes the line:

- percent: `10%`, or `—` when zero
- amount: `−₱200.00`, or `—` when zero

The leading minus keeps a peso amount from reading as a price. It appears in
the on-screen preview, the exported PNG, and the geometry hooks, which all read
the same helper.

The Discount column is 9% of the table, sized for `100%`. A peso amount needs
the width a money column has, so `quoteColumns` / `quoteColumnBoxes` /
`quoteNameColumnWidth` / `quoteLayout` take a second flag and widen Discount to
15%, taken from Item. `quoteDiscountIsMoney(q)` decides it: the column needs
room only when the column is shown and at least one line is in amount mode.
Percent-only quotes therefore render exactly as they did.

## Data flow

1. Typing in the box writes `discountPct` or `discountAmount` by mode, updates
   the row's line total and the quote grand total, saves, and repaints the
   preview.
2. Changing the unit converts the value, saves, and rebuilds the line rows so
   the input is re-rendered with the new unit's constraints.
3. `recordFingerprint` includes the mode and both values, so a discount edit
   marks a saved quote as changed.
4. `normalizeQuoteLine` clamps both fields on load, so a stored value out of
   range cannot break a total.
5. Public orders are written with `discountMode: "pct"` and zero discount; the
   shop adds any discount later.

## Testing

Not run for this change by request — the shop is verifying by hand. The model
functions are the testable surface: `quoteLineTotal` in each mode, the floor at
zero, the amount leaving `unitPrice` alone, and the conversion round trip.

## Notion

The hub sentence that read "A quote line can carry a discount percent" now
describes both units: the %/₱ dropdown, the value carrying across on a switch,
percent staying the default for lines saved before the amount existed, the floor
at zero, the one-decimal drift on converting back, the leading minus in the
column, and the column widening while a line is in amount mode.
