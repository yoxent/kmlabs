# Per color-set production dates

Approved 2026-12-02. Uncheck clears the date.

## Problem

Order-level `quote.production[]` (one shared schedule for the whole quotation)
cannot express printing one colour on Monday and another on Wednesday, or a
multi-day colour-first batch. Calendar chips and the Production date column
were therefore wrong for how the shop actually runs.

## Decision

- **Schedule unit** = one color-set row (same identity as the production
  checkbox / print-key set).
- Each set may have its own `{ date, minutes }` on the quote.
- **Check** → mark complete, status → Started when appropriate, and if that
  set has no date yet stamp **today** (and allocate that set’s minutes).
- **Uncheck** → clear that set’s date (and drop its schedule entry); status
  rules unchanged.
- Manual date on the row still allowed (schedule without completing, or
  backfill).
- **By Customer / By Product**: date input on each color-set row.
- **By Color**: same checkbox stamp/clear per owner; no separate crowded date
  editors (edit dates in Customer/Product). Calendar and capacity still see
  every owner’s set dates.
- Order-level “Add date” UI goes away. Legacy entries without a `setKey` still
  count for load/calendar until cleared or replaced by set schedules.

## Data

`quote.production[]` entries gain optional `setKey` (sorted print keys joined
with `\u001e`). Helpers in `lib/shop-model.mjs` normalize and look up by set.

## Out of scope

- One calendar chip label per colour name (chip stays per quote per day;
  minutes sum that day)
- Changing delivery chips or quote-level production status milestone dates
