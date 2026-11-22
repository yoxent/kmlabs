# Quote line index, qty peek, and collapsed color/print summary

Date: 2026-11-22  
Status: implemented; plan at `docs/superpowers/plans/2026-11-22-quote-line-index-peek.md`

## Problem

On Quotation, the preview table starts at Item with no row index, so a multi-line quote is hard to scan against the editor. Collapsed line cards show only the product name; color and print-text summaries already exist inside the line body (and inside the Colors / Print text panel heads), but `.litem.is-collapsed` hides the whole body, so the shop has to open every line to see what was chosen. Qty is also buried until the line is opened.

## Goals

- Preview and exported PNG show a leftmost `#` column with 1-based row index matching line order.
- Existing Qty column remains; `#` is index, not quantity.
- Each editor line card shows the same `#` on the left and `×qty` on the collapsed head.
- When a line is collapsed, colors and print text are visible without opening the card (reuse existing summary helpers).
- When a line is open, that peek is hidden so it is not duplicated above the Color / Print panels.

## Non-goals

- Schema or migration changes.
- Changing how Show colors / Show print text affect the buyer preview.
- Moving or replacing the “N lines” subtitle on the Line items card header.
- Changing line open/closed persistence (still per-device, not stored on the quote).

## Approach

**Shared `#` column + collapsed peek (chosen).** Extend the shared `Q_COLS` / `quoteColumns` model so the on-screen preview and `drawQuoteCanvas` stay aligned. Surface index, qty, and summaries on the editor `litem` head when collapsed.

Rejected: editor-only numbering (preview/PNG diverge); stuffing `#` and qty into the Item name cell (no real header, weak alignment).

## Preview and PNG

- Add `{ key: "index", label: "#", frac: 0.05, align: "right" }` as the first column in `Q_COLS` (right-aligned like Qty; same in HTML and canvas).
- Reduce the Item (`name`) frac by 0.05 so amount columns stay as they are.
- `quotePreviewCell` and canvas row drawing render `String(rowIndex + 1)` for `index`.
- Discount column hide/redistribute logic continues to dump unused width into `name` only; `#` keeps its fixed 0.05 frac.

## Editor line cards

### Head

- Grid gains a leading index cell: muted tabular `#` matching preview order (always visible, open or collapsed).
- `×qty` sits beside the name and stays visible open or collapsed (same source as the Qty field).
- Remove control stays on the right.

### Collapsed peek

- A second row under the toggle row, visible only when `.litem.is-collapsed`.
- Contents:
  - Colors: same HTML as today’s panel head — `lineColorSummaryHtml` for single-part lines, `colorwayChipsHtml` for multi-part; includes “No colors” when none chosen for the product’s current parts.
  - Print text: same string as `linePrintShown` / print summary, only when non-empty.
- Reuse helpers; do not invent a second summary format.
- Peek is not interactive (opening the line is still via the chevron/name toggle). Color pickers and print fields stay in the body.

### Open state

- Peek row hidden (CSS or omit when `isLineItemOpen`).
- Body panels keep their own summaries as today.

### Patch path

- `patchQuoteLines` / line signature must refresh index, qty badge, and peek when qty, colors, print text, or product change, without forcing a full open.

## Testing

- Manual: multi-line quote — `#` 1…n matches editor and preview; PNG copy matches preview columns.
- Collapsed line with colors and print text shows both; empty print omits that bit; no colors shows “No colors”.
- Expand line: peek gone; panels still work.
- Hide/show discount column: `#` still present; Item absorbs discount width as before.

## Notion

Hub already states colors (and print words) are summarized so a line reads without opening the panel. This work extends that to the **whole line card** collapse, which currently hid those summaries. No costing/catalog model change; update the hub only if a child page still says collapsed lines show name only with no peek.
