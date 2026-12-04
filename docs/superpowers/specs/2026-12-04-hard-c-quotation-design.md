# Hard-C: Quotation peel (editor paint + blob preview/canvas)

Date: 2026-12-04  
Status: **accepted** (plan approved; Calendar gap-check clean)  
Ledger: `docs/ui-ux-and-architecture-plan.md` (hard-C)  
Pattern: `docs/superpowers/specs/2026-12-03-hard-c-view-model-react-design.md`

## Decision

Whole **Quotation** editor chrome as hard-C peel #7 (after Calendar). Same
seam: pure `quotationView` snapshot, React `QuotationPanel` paints and emits
intents, blob owns preview paper fill, canvas/PNG/PDF, line-color modal,
leave-guard, and save/confirm effects. Mount in soft-C when
`section === "quotation"`. Portal into `#quotationReactHost`; hide
`#quotationVanillaSurface` when peel active.

**Peel-as-today:** toolbar, quote/buyer/lines/notes cards, payment ledger,
status rows, preview-settings checkboxes. Preview paper (`#qPreview`) and
canvas stack stay blob.

## In (React from snapshot)

- Toolbar: New / Save-Update label / rate-slot pick / preview action buttons
- Quote card: number, dates, test flag, four status+date rows, payments
- Buyer card: name, delivery mode, contact fold, socials
- Lines card: line rows + Add line + fee folds + grand
- Notes + `qShow*` preview toggles

## Out (blob keeps)

- `renderQuotePreview` → `#qPreview` innerHTML
- `drawQuoteCanvas` + copy/download/PDF/image preview (Phase 2 #8 later)
- `#lineColorOverlay` + color modal wiring
- `beforeunload` + `quoteDraftIsDirty`; Save/New/Duplicate/confirm flows
- Costing / derived line prices / merge rules in `shop-model` / domain
- Vanilla `#quotationVanillaSurface` only while React peel inactive

## Bridge

- `shopViews.quotation` + `buildQuotationShopView` + `notifyShopView("quotation")`
- `quotationReactPeelActive()` skips vanilla editor/lines paint
- Typed `quotation.*` intents on `__kmlabsShop`
- Skip notify while payment amount/date focused or product-pick open

## Explicitly not doing

- Moving canvas/renderer into React; Inventory; rate-header React upgrade
