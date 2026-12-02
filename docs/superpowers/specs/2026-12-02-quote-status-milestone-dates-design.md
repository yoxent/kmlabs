# Quote status milestone dates

Approved 2026-12-02. Built the same day.

## Problem

Order / payment / delivery / production statuses on a quotation were current
values only. There was no record of when each milestone was reached, so older
orders and late updates (paid Dec 1, marked Dec 3) could not be reconstructed
from the database. `app_state` remains one JSONB row; this feature adds fields
on each quote, not a history table.

## Decision

**First day a non-Pending status was reached**, with a calendar override.

- Pending is the start state and has no date.
- Changing the dropdown to a milestone stamps **today** on that step and on
  every earlier empty step (so Pending → Delivered fills Booking, In transit,
  and Delivered with the same day).
- Reaching the same milestone again does **not** overwrite the stamp.
- The date input beside the dropdown can set any ISO day for the **currently
  selected** milestone (backfill / late updates).
- Switching the dropdown to an earlier step shows that step's stamp so it can
  be edited without a separate history UI.

Last-change was rejected: toggling Booking ↔ Pending would erase a corrected
business date.

## UI

Quotation card: two-by-two grid. Each cell is status select + date input.

| Row | Left | Right |
| --- | --- | --- |
| 1 | Order + date | Payment + date |
| 2 | Delivery + date | Production + date |

Pending disables and clears the visible date field; stored stamps for other
steps remain.

## Data

On each quote:

```json
"statusDates": {
  "order": { "Quote Sent": "2026-12-01" },
  "payment": { "DP paid": "2026-12-01", "Fully Paid": "2026-12-03" },
  "delivery": { "Booking": "2026-12-02", "In transit": "2026-12-02", "Delivered": "2026-12-02" },
  "production": { "Started": "2026-12-01", "Done": "2026-12-02" }
}
```

Legacy keys rename on read: `Sent to buyer` → `Quote Sent`, `Paid` →
`Fully Paid`.

Helpers live in `lib/shop-model.mjs` (injected into the client):
`STATUS_DATE_STEPS`, `normalizeStatusDates`, `statusDateFor`,
`applyStatusProgression`, `overrideStatusDate`, `mergeStatusDates`.

## Merge

`mergeStatusDates` runs in `writeState` after cost-snapshot merge. A write that
omits `statusDates` or omits a milestone keeps the stored stamp. An incoming
ISO date for a milestone wins so calendar backfill sticks. Same “behind page
must not destroy data” rule as `costSnapshot` / `costHistory`.

## A completed order is locked

Reversal, 2026-12-02 (final). This section first said a delivered order's
statuses and milestone dates stay correctable. That was built, used to fill in
the three completed orders, and then **reverted at the shop's request**: once the
dates were entered, the record had to close again.

**Decision.** Quote Sent + Fully Paid + Delivered lock the record against edits,
statuses and milestone dates included.

- The four status dropdowns and their date boxes refuse on a completed order
  (`completedOrderBlocksEdit`), and the field is put back to the stored value so
  nothing unsaved sits on screen.
- `mergeQuoteRecords` re-imposes the stored record for any completed order. It
  does **not** accept a payload because that payload still reads as completed —
  that was the hole a restamped milestone day slipped through.
- `applyDeliveryDate` refuses a completed order, so calendar chips only move open
  work.
- Save quote is Duplicate quote: the copy starts a new order with every status
  Pending, and the completed record stays as it was.

Verified by `e2e/delivered-status-correction.spec.mjs`, which attempts both
controls and a reload, so the refusal has to hold at the server and not only on
screen.

## Out of scope

- Customers table columns for these dates (hover tip on the status pill instead)
- Full audit log of every toggle
- Auto-stamping older settled quotes on Update Quote (would invent today)
- Notion hub acceptance (recommendation until the hub marks it built)

## Customers tip

When the current status has a milestone date, the customers-table pill is a
`pin-tip` and shows that day on hover/focus. Pending and unstamped milestones
stay plain pills.

## Seams

- Model: `lib/shop-model.mjs` status-date helpers + tests in
  `tests/shop-model.test.mjs`
- Persist merge: `lib/state.ts` → `mergeStatusDates`
- UI / stamp on change: `webapp/index.html` quotation status row, production
  board / print completion paths that move `productionStatus`
- Customers hover: `customerStatusPill` in `webapp/index.html`
