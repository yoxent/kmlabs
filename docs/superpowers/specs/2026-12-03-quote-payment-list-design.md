# Quote payment list (A / B / C)

Date: 2026-12-03
Status: built

## Problem

Payment on a quotation is status-only (`Pending` → `DP paid` → `Fully Paid`).
Down payment is always half of the goods base; remaining balance is inferred
from status. A buyer who pays DP then sends more cannot be recorded; a custom
DP amount cannot be stored; full pay without a DP step has no amount trail.

## Scope

**In**

- **A** Partial progress after DP (extra payments while still owing)
- **B** Custom DP due as a peso amount (default still 50% of goods)
- **C** Full pay with no DP (one payment covering the total)

**Later:** F named installments, H COD, O payment method, P reference/proof

**Out:** overpay/write-off, refunds, due dates, fee-split-at-DP, inventing
payments for legacy status-only orders

## Decision

The payment **list is the source of truth** for money. Status **mirrors** the
list and can act as a **shortcut** that appends a payment, then re-derives.

```json
{
  "downPaymentDue": 1500,
  "payments": [
    { "id": "p1", "amount": 1500, "date": "2026-12-01" },
    { "id": "p2", "amount": 200, "date": "2026-12-03" }
  ],
  "payStatus": "DP paid",
  "statusDates": { "payment": { "DP paid": "2026-12-01" } }
}
```

- `payments[]`: `{ id, amount, date }` (ISO day). Sum = amount paid.
- `downPaymentDue`: pesos. Omit / null / blank → default
  `round_cents(quoteDownPaymentBase(q) * 0.5)` (fees stay out of the base).
- Derived `payStatus`:
  - paid &lt; DP due → `Pending`
  - paid ≥ DP due and paid &lt; grand total → `DP paid`
  - paid ≥ grand total → `Fully Paid`
- Shortcuts (append only; never delete rows):
  - choose `DP paid` → append `max(0, DP due − paid)` if &gt; 0
  - choose `Fully Paid` → append `max(0, grand total − paid)` if &gt; 0
  - choose `Pending` → no list mutation; UI snaps back to derived status
- Milestone stamps via existing `applyStatusProgression` when derived status
  first reaches that step (date = payment row date when shortcut added that
  day, else `today` when editing the list crosses a threshold).

## Legacy compatibility

Quotes with **no `payments` key** keep today’s behaviour: trust stored
`payStatus` for display/lock/Customers, and balance from status + half goods.
Do **not** invent payment rows from old statuses.

Once `payments` is present (including `[]` after the shop starts using the
ledger on that quote), amount-true derive always wins and overwrites
`payStatus` on sync/save.

## Merge

- `payments`: if the write sends a list it wins outright; if it omits the key,
  the stored list survives (same pattern as text presets). Concurrent devices
  still rely on `baseRevision`.
- `downPaymentDue`: last-write with `baseRevision` (ordinary quote scalar).
- Completed orders stay locked by `mergeQuoteRecords` (unchanged).

## UI

Quotation card:

- **DP due** peso field (always half of goods; read-only / muted; not pinned from the editor)
- **Payments** list: amount + date; add / edit / remove via in-app UI (no
  `prompt` / `confirm`)
- Payment status select stays in the 2×2 grid: shows derived (or legacy)
  value; changing it runs the shortcut then snaps to derived result

Preview / copy image:

- Remaining balance = `max(0, grandTotal − paid)` when on the ledger path;
  legacy path keeps prior status math
- Strikes follow effective pay status (same visual language as today)
- Down payment label can show the due amount (not only “50%”) when custom
- **Show amount paid** (`showPayments`): fee-group block of Payment rows with a
  leading minus (money already taken off); sits above Remaining balance on the
  preview and PNG; on by default (absent key = on); no dates

## Domain seams

- Pure helpers in `lib/shop-model.mjs` (normalize, due, paid sum, derive,
  payment split, merge payments)
- Mutators in `lib/domain-status.mjs` or a small adjacent module: apply
  shortcut, sync derived status + stamps after list edits
- Client (`webapp/index.html` → `public/kmlabs.js` via prebuild): fields,
  list, wiring through existing status change path

## Non-goals

- Auto-deleting payments when status moves backward
- Method / ref on rows (O/P)
- Backfilling historical payments for settled orders

## Parent

Extends quotation payment summary behaviour in
`docs/superpowers/specs/2026-11-28-quote-fees-payment-summary-design.md` and
status milestones in
`docs/superpowers/specs/2026-12-02-quote-status-milestone-dates-design.md`.
