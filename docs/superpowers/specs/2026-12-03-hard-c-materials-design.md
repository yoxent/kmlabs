# Hard-C: Materials peel

Date: 2026-12-03  
Status: **accepted**  
Ledger: `docs/ui-ux-and-architecture-plan.md` (hard-C)  
Pattern: `docs/superpowers/specs/2026-12-03-hard-c-view-model-react-design.md`

## Decision

Whole **Materials** tab surface as the next hard-C peel. Same seam as Customers
and Production: `materialsView` snapshot, React `MaterialsPanel` paints and
emits intents, blob owns writes. The panel portals into `#materialsReactHost`
inside `#panel-materials`, under the rate bar.

## In (React from snapshot)

- Heading, search, Add material
- Sortable columns: name, spool price, net weight (kg label), cost / g
- Rows: name / price / kg fields, remove when more than one spool exists
- Color palette when that spool is open: swatches by name, out-of-stock mark, add, remove
- Empty descriptor when search matches nothing
- `selectNameId` so Add material can focus the new name once
- Editing id so a name that no longer matches search stays on screen until blur

## Out (blob keeps)

- `readFilamentField` / kg bounds 0.05–10 / toast / stored grams
- `commit`, rate-draft mark, `pricePerKg` from the first spool
- Remove confirm and product/part fallback
- Color modal (add and edit)
- Open-palette memory in `localStorage`
- Vanilla table, painted only while the React peel is off
