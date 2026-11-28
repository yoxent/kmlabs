# Order fees, the payment summary, and completion marks

Date: 2026-11-28
Status: implemented

## Problem

Three separate confusions, all about a figure not saying what it belongs to.

1. **Production status and the print checkboxes disagreed.** Choosing Done in
   the status dropdown left every print unticked, so the board said the order
   was finished while its checklist said nothing had been made. Ticking the last
   print set Done, but the reverse was not wired, and a Done order could not be
   walked back by un-ticking one print.
2. **Packing, rush fee, and shipping sat inside the item block** of the quote
   preview, under the table and above the payment rows. They read as another
   line of goods, and because they were inside the block before the down
   payment, the half looked like half of everything.
3. **A completed order looked like an unfinished one.** The Customers gutter
   carried an amber count of things to finish, and that count disappeared to an
   empty cell once everything was done, so "finished" and "nothing to say" were
   the same pixels.

## Goals

- Done and the checkboxes are one fact, kept in step from either direction.
- The three order fees are one named category, apart from the items, and the
  down payment is visibly half of the goods alone.
- A settled order shows a positive mark, not a missing one.

## Non-goals

- No change to what a fee costs or how the grand total is summed. Packing, rush
  fee, and shipping still add to the total exactly as before.
- No change to `unitPrice`, discounts, or what the buyer is charged.
- No new stored field and no migration. Every rule here is derived at render
  time, which is what keeps it correct on records written before it existed.

## Production status and checkboxes

`setProductionStatus` (`webapp/index.html`) ticks every print when Done is
chosen, through `completeAllPrints`, which is a no-op when the order has no
print keys or is already fully ticked. The reverse direction already existed in
`applyPrintCompletion`: all ticked sets Done, and a Done order with a print
un-ticked drops to Started.

Both the board's dropdown and the quotation editor's Production dropdown go
through the same path, so the two cannot disagree. `state.current` is updated
alongside the stored record when they are different objects, because the editor
and the board each read their own copy.

An order with nothing to tick is left alone: choosing Done on a quote with no
line items still marks it Done, because the status is a statement about the
order rather than about a checklist that does not exist.

## Fees as one category

`lib/shop-model.mjs` gains `quoteDownPaymentBase`, `quoteFeesTotal`, and
`quoteFeeLines`:

| function | meaning |
|---|---|
| `quoteDownPaymentBase(q)` | line totals plus charged special requests — the goods |
| `quoteFeesTotal(q)` | packing + rush fee + shipping |
| `quoteGrandTotal(q)` | the two added |
| `quoteFeeLines(q)` | the three fees as one `feeGroup` under `Miscellaneous` |

`quoteChargeLines` now returns only the special requests, so the two groups
print in different places and one cannot be mistaken for the other. Both render
through `quoteChargeBlockHtml`, so a group header and its rows look the same in
either position.

The down payment is half of `quoteDownPaymentBase`, not half of the grand total.
`quotePaymentSplit` takes the base as a third argument for that reason.

## The payment summary

The preview and the exported PNG read downward as arithmetic:

```
Items subtotal        ₱1,512.00
Down payment (50%)     (₱756.00)
── Miscellaneous
   Packing                ₱100.00
   Rush fee                ₱50.00
   Shipping               ₱150.00
──────────────────────────────
Total                 ₱1,812.00
Remaining balance     ₱1,812.00
```

**The Items subtotal appears only when fees are charged.** Without fees it
equals the grand total, so printing both would state the same number twice;
that case renders `Total` once, in its original place. The condition is
`quoteFeesTotal(q) > 0`, so the extra row can never appear on a fee-free quote.

Remaining balance keeps its documented rule: pending owes the whole total,
DP paid owes the total minus the down payment, fully paid owes nothing. On a
pending quote it therefore equals the total, which is correct rather than a
duplicated row.

### A note that was removed

An earlier version added fine print under the down payment naming which fees
were excluded ("Packing, rush fee, and shipping are not included in the down
payment."). It was removed because the subtotal row now does that job visually,
and the note was gated on the same condition as the subtotal — it could never
appear without the row that already explained it. The one case worth keeping it
for, a down payment with nothing above it to be half of, does not exist.

## Completion mark

`isSettled` already meant quote sent, fully paid, delivered, and production
done. The Customers row now renders `quoteDoneMark` in the same gutter that
carries `quoteIssueMark`, as a green tick with a pinned tip naming the four
conditions. The two are mutually exclusive by construction: a settled order
computes no issues, so it takes the tick branch.

`done-mark` is sized and placed like `issue-mark` — 18px, same border, same
circular shape — so the column still reads as one vertical line. It reuses the
`pin-tip` wiring, which exists because the table scrolls sideways and would
clip an ordinary tooltip.

## Editor

The three fee inputs moved into a `fee-fold` panel below Special requests, with
a summary of how many are charged and their total. It opens itself when a loaded
quote already carries a fee, through `syncFeePanel`, keyed on `data-for-quote`
so switching quotes re-evaluates it and re-rendering does not.

The Quote and Buyer cards fold from their header strips. The header keeps its
height either way, the heading stays real text, and the button is an empty
`position:absolute; inset:0` hit area over the strip so the whole row is the
target without nesting interactive elements.

## Testing

Model tests in `tests/shop-model.test.mjs`:

- fees are absent from `quoteChargeLines` and present in `quoteFeeLines`
- `quoteFeesTotal` ignores blank and negative values
- `quoteDownPaymentBase` includes special requests and excludes fees
- goods plus fees equals the total, and the half is half the goods
- a fee-free quote has `subtotal === total`, which is why one row prints

By hand: choosing Done ticks every print; un-ticking one on a Done order returns
it to Started; a settled order shows the tick in Customers; the fee fold
summarises and reopens on a quote that carries a fee; the preview and the PNG
agree with and without fees.

## Notion

The hub sentences on the down payment, the production column, the Customers tab,
the manufacturing-cost tip, and the unfinished-row mark were updated to describe
this behaviour.
