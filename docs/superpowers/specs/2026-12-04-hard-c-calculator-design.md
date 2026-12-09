# Hard-C: Calculator peel (as today)

Date: 2026-12-04  
Status: **accepted**  
Ledger: `docs/ui-ux-and-architecture-plan.md` (hard-C)  
Pattern: `docs/superpowers/specs/2026-12-03-hard-c-view-model-react-design.md`

## Decision

Whole **Calculator** tab surface as hard-C peel #5 (after Customers, Production,
Materials, Products). Same seam: pure `calculatorView` snapshot, React
`CalculatorPanel` paints and emits intents, blob owns writes. Soft-C mounts
the panel when `section === "calculator"` (3D); the panel **portals** into
`#calculatorReactHost` inside `#panel-calculator`, under the shared
`#rateHeader` (Materials pattern — rate-editing peels stay below the bar).
Cricut/Laser placeholders stay shell-inline (rate bar hidden for those kinds).

**Peel-as-today:** intro note, rate-strip chips, Machine / Production Loss /
Pricing cards with scalar fields and printer library. Rate-slot chrome stays
blob `#rateHeader` above the peel.

## In (React from snapshot)

- Intro note + rate-strip chips (materials count, machine label)
- Foldable cards: machine, loss, pricing (device-local folds via existing key)
- Scalar `FIELDS` values with labels / tips / suffixes (display only)
- Printer library: name, watts, purchase, life, maint, per-hour label, fold,
  add, remove affordance when more than one printer
- Pricing warning descriptor (`impossible` / `thinTake` / none) with
  precomputed display strings
- `selectPrinterNameId` after add

## Out (blob keeps)

- `#rateHeader` / `createRateSlotUi` / View sheet / Reset to defaults
- Costing (`tabRates`, `printerPerHour`, `pieceCost`); snapshot carries display
  labels only
- `rateMarkEdited` + `commit` + `render()` product reprice fan-out
- `RATE_TABS` leave guard
- Printer remove confirm (`openConfirm`)
- Global `#stickyResult` updates outside the panel
- Vanilla `#panel-calculator` paint only while React peel inactive

## Explicitly not doing

- Inventory module; Quotation / Calendar peels; quote renderer; bundling
- Moving rate-slot Approach1 chrome into React
