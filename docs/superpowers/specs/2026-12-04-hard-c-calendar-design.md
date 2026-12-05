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
- Cross-tab open Quotation / Production (intents call existing helpers)
- Vanilla `#panel-calendar` surface only while React peel inactive

## Explicitly not doing

- Moving DnD into React; Quotation peel; quote renderer; Inventory
