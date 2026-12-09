# Quote renderer (Phase 2 #8)

Date: 2026-12-04  
Status: **landed** (2026-12-04)  
Ledger: `docs/ui-ux-and-architecture-plan.md` (#8)  
Prior: hard-C Quotation deferred canvas/preview to this step

## Problem

Buyer-facing quote paint is two paths that must stay in lockstep: HTML
`#qPreview` (also PDF via `window.print`) and canvas PNG. Both share `Q_COLS`
/ `quoteColumns` / row projection. They still live inline in the shop blob next
to `wireQuote` event wiring. Hard-C peeled the editor; this step extracts the
dual paint stack without moving paint into React.

## Decision

**`lib/quote-renderer.mjs`** exports only **`createQuoteRenderer(deps)`**.

Returns (at least):

- `renderPreviewHtml(q)` → HTML string (blob assigns to `#qPreview`)
- `drawCanvas(q, opts?)` → canvas element
- `quoteRows`, `quoteColorLines`, `quoteColorText`, `formatQuoteDate`
- `quoteColumns`, `quoteColumnBoxes`, `quoteDiscountIsMoney`, `quoteLayout`,
  `quoteAmountBoxes`, `quoteNameColumnWidth`, `wrapQuoteName`
- `Q_IMG` (constants used by harness)

**Deps (injected):** blob-coupled helpers — `lineColorParts`, `lineProduction`,
`linePrintShown`, `tightUnits`, `quoteDisplayNumber`, `createCanvas`,
`getLogo` (optional; omit → no logo draw), `findFilament` (optional; omit →
a stored colour prints its own copy). Formatting/math imported from
`dom.mjs` / `shop-model.mjs` / `domain-colorways.mjs` inside the module.

**Parity** = same **content model** (columns, numbers, color-line breaks,
fees/DP/balance, show flags) — **not** pixel-identical (HTML uses theme CSS;
canvas keeps fixed hex / system font stack).

**Row geometry (2026-12-09):** the canvas lays out a row from its ink, not from
a text box: `rowPad` (12) under the last descender, the hairline, then `rowPad`
up to the next cap. The header rule and the close of a charge group use the same
pad, so no line of text touches a rule. Measured by
`tests/quote-renderer.test.mjs` ("no rule crowds the text above or below it").

## In

- Dual paint + shared column/layout helpers + row/color projection used by both
- Charge HTML helpers used only by the buyer image (`quotePreviewCharges`,
  `quoteChargeBlockHtml`, `quotePaidGroup`)

## Out

- Carving `wireQuote`
- React canvas/preview
- Changing PDF off HTML `window.print()`
- Theming canvas to CSS variables
- Forking layout math into `view-quotation.mjs`

## Blob wrappers

Thin aliases keep existing call sites (`renderQuotePreview`, `drawQuoteCanvas`,
`formatQuoteDate`, `quoteColorText`, harness `layout` / `Q_IMG`). Logo `Image()`
load + `quoteLogoReady` stay blob; copy/download/preview-image I/O stay blob.

## Non-goals

Inventory; bundling; wireQuote peel.
