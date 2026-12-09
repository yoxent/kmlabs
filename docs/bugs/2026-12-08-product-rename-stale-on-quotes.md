# Product rename stays stale on quotes / preview / calendar

**Status:** fixed 2026-12-08 by §11 of
`docs/superpowers/specs/2026-12-08-first-order-flow-tightening.md` — the paper,
the calendar and the editor resolve the title from `productId` at read time
(`lineProductLabel`), and no stored `line.name` is rewritten. Browser proof
`e2e/product-rename.spec.mjs` is written but has not been run. Found 2026-12-08
during first-order flow practice.

## What happened

Renaming a catalog product in Products did not update the name on existing
quotation lines, the buyer invoice / quote preview (HTML + canvas image), or
Calendar peek labels that still showed the old title.

## Why

Quote lines store a copied `line.name` when the product is picked. Quotation
preview (`lib/quote-renderer.mjs`), Calendar (`lib/view-calendar.mjs` uses
`line.name`), and related surfaces read that snapshot. A Products rename
changes only `product.name`. There is no live resolve-by-`productId` and no
rewrite of open (or completed) quote lines on rename. AGENTS’ “renames may
propagate on Update” refers to rate-slot / other-cost name handling, not
catalog product titles onto quote lines.

## Expected

After a catalog rename, every surface that shows that product’s title for a
line with that `productId` shows the new name: Quotation editor, invoice
preview image, Calendar production/delivery peeks (and Production board labels
that still use `line.name`).

## Not checked

- Whether Production “by product” headers that already use `product.name` were
  already correct while line rows were stale.
- Public order form catalog label after rename.

## What fixed it

- `lineProductLabel(line, findProduct)` in `lib/shop-model.mjs`: live catalog name,
  else the stored `line.name`, else `""` (the caller prints its own "Item").
- Wired into the buyer paper (HTML and canvas), the Calendar peeks, and
  `quotationView` — which now builds both the row heading (`name`) and the Item box
  (`productLabel`) from it, with `findProduct` threaded from the blob.
- Repaint: `applyReactProductField`'s name branch rebuilt the product cards only,
  so an open paper and an open Calendar kept the old title. It now calls
  `renderQuote()` and `renderCalendar()` too.
- `view-production.mjs`'s local `productLabel` stays on purpose: its "Unlisted
  product" value is the board's sort sentinel (`a.name === "Unlisted product"`
  sorts last), not a title. See §11.1.
