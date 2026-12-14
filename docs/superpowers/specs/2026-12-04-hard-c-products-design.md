# Hard-C: Products peel (as today)

Date: 2026-12-04  
Status: **accepted**  
Ledger: `docs/ui-ux-and-architecture-plan.md` (hard-C)  
Pattern: `docs/superpowers/specs/2026-12-03-hard-c-view-model-react-design.md`

## Decision

Whole **Products** tab surface as hard-C peel #4 (after Customers, Production,
Materials). Same seam: pure `productsView` snapshot, React `ProductsPanel`
paints and emits intents, blob owns writes. Soft-C mounts the panel when
`section === "products"`; the panel **portals** into `#productsReactHost`
inside `#panel-products`, under the shared `#rateHeader` (Materials pattern —
rate-editing peels stay below the bar).

**Peel-as-today:** accordion cards + inline editors + Texts card. Keep **Add
product** as a page CTA. No Storefront sub-nav, no nested `/products/...`
routes, no Orbyn dedicated add/edit pages.

## In (React from snapshot)

- Heading, Expand/Collapse all, A↔Z sort, search, Add product
- Product cards: folded header meta (grams / minutes / cost / price) + open body
  (name, show on order form, actions, batch, labor, extras, other costs, printer,
  material/print/assembly pair lines, totals + breakdown)
- Texts card: summary, draft add, preset list edit/remove
- Empty / no-match descriptors; `selectNameId` after add/duplicate
- Duplicate-name and labor-zero flags on the snapshot (no new pricing rules)

## Out (blob keeps)

- `pieceCost` / rate-slot costing math (snapshot carries display labels only)
- Field mutators + `commit` / `rateMarkEdited`; `mergeShowInOrderForm` unchanged
- Delete confirm; duplicate; copy-quote → Quotation
- Paired-line add/remove/move confirmations
- Text preset refuse toasts / clash rules (intents call existing helpers)
- Vanilla `#panel-products` paint only while React peel inactive

## Explicitly not doing

- Sidebar Products → All Products / Storefront
- `/products/new` or `/products/:id/edit`
- Inventory module; quote renderer; bundling
