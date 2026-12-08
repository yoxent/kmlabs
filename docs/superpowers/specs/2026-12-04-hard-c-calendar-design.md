# Hard-C: Calendar peel (paint + blob DnD)

Date: 2026-12-04  
Status: **accepted**  
Ledger: `docs/ui-ux-and-architecture-plan.md` (hard-C)  
Pattern: `docs/superpowers/specs/2026-12-03-hard-c-view-model-react-design.md`

## Decision

Whole **Calendar** tab chrome + month grid as hard-C peel #6 (after Calculator).
Same seam: pure `calendarView` snapshot, React `CalendarPanel` paints and emits
nav/peek intents, blob owns DnD writers and the peek modal overlay. Mount in
soft-C when `section === "calendar"`.

**Peel-as-today:** month nav, legend, day cells, delivery/production chips.
Chips keep `data-cal-*` attributes so blob pointer DnD can hit React DOM.

## In (React from snapshot)

- Heading + explainer, Previous / Next / Today, month title
- Legend
- Day grid: dow headers, in/out-month, today, overload, load footer
- Chips: pay mark, prod gear, name, peek eye; `data-cal-quote|kind|date|peek`

## Out (blob keeps)

- Entire `calDrag*` cluster, ghost, drop notes, day highlight classes
- `moveProductionRun`, `setDeliveryDate` / `applyDeliveryDate`
- Peek modal `#calOverlay` paint + print tick wiring
- Peek status follows the chip: a **gear** chip (a production date) shows the
  **Production** status (`Pending` / `Started` / `Done`), a plain chip (the
  delivery date) shows the **Delivery** status (`Pending` / … / `Delivered`).
  Order and payment pills are the same on both, because neither changes with the
  track. One `kind` decides the chip and its detail; the click carries
  `data-cal-kind` into the modal (`calendarSummaryHtml(q, kind)`). The same kind
  decides the chip's strike-through (`calendarChipDone`): a gear chip is done
  only on production **Done**, so **Delivered** with a reprint still open leaves
  it unstruck (spec §10).
- Cross-tab open Quotation / Production (intents call existing helpers)
- Vanilla `#panel-calendar` surface only while React peel inactive

## Explicitly not doing

- Moving DnD into React; Quotation peel; quote renderer; Inventory
