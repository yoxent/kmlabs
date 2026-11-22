# Quote line index & collapsed peek Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a shared `#` column (1-based index) to the quotation preview and PNG, and on each editor line show the same index, always-visible `×qty`, plus a collapsed-only peek of colors and print text.

**Architecture:** Extend the existing shared `Q_COLS` / `quoteColumns` / `quoteColumnBoxes` model so HTML preview and `drawQuoteCanvas` stay aligned. Editor `litem` head gains index + qty; a non-interactive `.litem-peek` reuses `lineColorSummaryHtml` / `colorwayChipsHtml` and `linePrintShown`, hidden via CSS when the line is open.

**Tech Stack:** Vanilla JS/CSS in `webapp/index.html` (quotation editor, preview, canvas export). Manual verification in `npm run dev` (no dedicated quote-column unit tests today).

**Spec:** `docs/superpowers/specs/2026-11-22-quote-line-index-peek-design.md`

## Global Constraints

- `#` is 1-based row index in quote line order; Qty remains the quantity column.
- Preview HTML and PNG must use the same column model (`quoteColumns` / `quoteColumnBoxes`).
- Take `#` width from Item (`name`); amount columns keep current fracs; discount hide still dumps unused width into `name` only; `#` keeps fixed `0.05`.
- Collapsed peek reuses existing summary helpers — no second summary format.
- Peek is not interactive; open the line to edit colors/print.
- No schema/migration changes; do not change “N lines” card subtitle.
- Do not commit unless the user explicitly asks (repo rule overrides plan commit checkboxes — treat commit steps as optional).

---

## File map

| File | Responsibility |
|------|----------------|
| `webapp/index.html` | `Q_COLS`, preview cells, canvas `#` draw; `.litem` CSS/HTML; peek helper; `renderQuoteLines` / `patchQuoteLines` |
| `docs/superpowers/specs/2026-11-22-quote-line-index-peek-design.md` | Spec (already written); mark status implemented when done |

---

### Task 1: Shared `#` column in preview + PNG

**Files:**
- Modify: `webapp/index.html` (`Q_COLS` ~8399, `quoteColumns` ~8411, `quotePreviewCell` ~8423, `renderQuotePreview` row loop ~7035, `drawQuoteCanvas` amount draw ~8805)

**Interfaces:**
- Consumes: existing `quoteColumns(showDiscount)`, `quoteColumnBoxes`, `quotePreviewCell(col, row, q)`
- Produces: first column `{ key: "index", label: "#", frac: 0.05, align: "right" }`; `name.frac` reduced by `0.05` from current `0.28` → `0.23`

- [ ] **Step 1: Extend `Q_COLS`**

Replace the `Q_COLS` array with:

```js
var Q_COLS = [
  { key: "index",    label: "#",          frac: 0.05, align: "right" },
  { key: "name",     label: "Item",       frac: 0.23, align: "left"  },
  { key: "qty",      label: "Qty",        frac: 0.08, align: "right" },
  { key: "unit",     label: "Unit price", frac: 0.18, align: "right" },
  { key: "discount", label: "Discount",   frac: 0.16, align: "right" },
  { key: "total",    label: "Line total", frac: 0.18, align: "right" }
];
```

Confirm fracs still sum to `0.88` + one `Q_GUTTER` gap pattern as before (`0.05+0.23+0.08+0.18+0.16+0.18 = 0.88`). Discount-hide continues to add discount frac + gutter into `name` only — leave that filter as-is (it already keys on `name`).

- [ ] **Step 2: Teach `quotePreviewCell` about `index`**

`quotePreviewCell` today only receives `(col, row, q)` and has no row index. Change the preview body loop and the cell helper:

In `renderQuotePreview`, replace the row loop with:

```js
rows.forEach(function (r, ri) {
  html += "<tr>";
  cols.forEach(function (c) { html += quotePreviewCell(c, r, q, ri); });
  html += "</tr>";
});
```

Update `quotePreviewCell`:

```js
function quotePreviewCell(col, row, q, rowIndex) {
  if (col.key === "index") {
    return "<td class=\"r\">" + esc(String(rowIndex + 1)) + "</td>";
  }
  if (col.key === "name") {
    return "<td class=\"qname\"><span class=\"qname-title\">" + esc(row.name) + "</span>"
      + (q.showProduction === true && row.production ? "<span class=\"qprod\">" + esc(row.production) + "</span>" : "")
      + (q.showColors === true && row.colors ? "<span class=\"qprod qcolors\">" + esc(row.colors) + "</span>" : "")
      + (q.showPrint === true && row.printText ? "<span class=\"qprod qprint\">" + esc(row.printText) + "</span>" : "")
      + "</td>";
  }
  var text = "";
  if (col.key === "qty") text = nf(row.qty, 0);
  else if (col.key === "unit") text = money(row.unit);
  else if (col.key === "discount") text = lineDiscountText(row.discount);
  else if (col.key === "total") text = money(row.total);
  return "<td class=\"r\">" + esc(text) + "</td>";
}
```

- [ ] **Step 3: Draw `#` on the canvas**

In `drawQuoteCanvas`, inside `rows.forEach(function (r, ri) { ... })`, after setting `ctx.textAlign = "right"` and before (or with) the qty fill, add:

```js
if (colOf.index) {
  qCanvasFont(ctx, "400", 19);
  ctx.fillStyle = "#334155";
  ctx.fillText(String(ri + 1), x0 + colOf.index.right, y);
}
```

Keep the existing qty/unit/discount/total draws. Headers already iterate `cols.boxes`, so `#` appears automatically.

- [ ] **Step 4: Verify manually**

Run: `npm run dev`  
Open Quotation → add 2+ lines → confirm preview thead has `#` left of Item and body shows `1`, `2`, …  
Toggle Show discount column on/off → `#` remains; Item grows/shrinks.  
Copy / download quote image → same `#` column and numbers.

- [ ] **Step 5: Commit (optional — only if user asked)**

```bash
git add webapp/index.html
git commit -m "feat(quote): add # index column to preview and PNG"
```

---

### Task 2: Editor line index, `×qty`, and collapsed color/print peek

**Files:**
- Modify: `webapp/index.html` (CSS ~609–648; `renderQuoteLines` ~8315; `patchQuoteLines` ~7275; add `lineItemPeekHtml` near color/print helpers ~7689)

**Interfaces:**
- Consumes: `lineColorParts`, `lineColorSummaryHtml`, `colorwayChipsHtml`, `linePrintShown`, `isLineItemOpen`
- Produces: `lineItemPeekHtml(l)` → HTML string for `.litem-peek`; DOM classes `.litem-index`, `.litem-qty`, `.litem-peek`, `.litem-main`

- [ ] **Step 1: CSS for head layout and peek**

Replace/extend the `.litem-head` / name rules (~615–635) with:

```css
.litem-head{
  display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:8px;align-items:start;
}
.litem-index{
  min-width:1.25rem;padding-top:2px;font-size:12px;font-weight:600;color:var(--km-muted);
  font-variant-numeric:tabular-nums;text-align:right;line-height:1.4;
}
.litem-main{min-width:0;display:flex;flex-direction:column;gap:4px}
.litem-toggle{
  appearance:none;border:0;background:transparent;color:inherit;font:inherit;
  display:flex;align-items:center;gap:10px;min-width:0;padding:0;cursor:pointer;text-align:left;
}
.litem-toggle:hover .litem-name{color:var(--ink)}
.litem-toggle:focus-visible{outline:2px solid var(--ring);outline-offset:2px}
.litem-toggle .chev{
  width:7px;height:7px;flex:none;color:var(--muted-2);
  border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;
  transform:translateY(-1px) rotate(45deg);
}
.litem.is-collapsed .litem-toggle .chev{transform:translateY(1px) rotate(-45deg)}
.litem-name{
  min-width:0;font-size:14px;font-weight:600;color:var(--ink-2);
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.litem-qty{
  flex:none;margin-left:auto;font-size:12px;font-weight:600;color:var(--km-muted);
  font-variant-numeric:tabular-nums;white-space:nowrap;
}
.litem-peek{
  display:flex;flex-direction:column;gap:4px;padding-left:17px; /* align under name past chev */
  min-width:0;
}
.litem:not(.is-collapsed) .litem-peek{display:none}
.litem-peek .litem-peek-print{
  font-size:12px;line-height:1.35;color:var(--km-muted);
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
.litem-body{display:flex;flex-direction:column;gap:8px}
.litem.is-collapsed .litem-body{display:none}
```

Keep `.litem [data-qdel]{justify-self:end}` so the delete button stays top-right.

- [ ] **Step 2: Add `lineItemPeekHtml`**

Place near `lineColorPanelHtml` / `linePrintPanelHtml`:

```js
/* Collapsed line card: colors + print text without opening the body. Same
   helpers the Colors / Print panel heads use, so the peek never disagrees
   with the open panels. */
function lineItemPeekHtml(l) {
  var parts = lineColorParts(l);
  var grouped = parts.length > 1;
  var html = "";
  html += grouped ? colorwayChipsHtml(l, parts) : lineColorSummaryHtml(l);
  var print = linePrintShown(l);
  if (print) {
    html += "<span class=\"litem-peek-print\" title=\"" + esc(print) + "\">" + esc(print) + "</span>";
  }
  return html;
}
```

- [ ] **Step 3: Rebuild `renderQuoteLines` head markup**

Inside `q.lines.forEach(function (l, i) { ... })`, replace the current `litem-head` block with:

```js
html += "<div class=\"litem" + (open ? "" : " is-collapsed") + "\" data-line=\"" + esc(l.id) + "\">";
html += "<div class=\"litem-head\">";
html += "<span class=\"litem-index\" aria-hidden=\"true\">" + (i + 1) + "</span>";
html += "<div class=\"litem-main\">";
html += "<button class=\"litem-toggle\" type=\"button\" data-litem-toggle=\"" + esc(l.id) + "\" aria-expanded=\""
  + (open ? "true" : "false") + "\" aria-controls=\"litem-body-" + esc(l.id) + "\">"
  + "<span class=\"chev\" aria-hidden=\"true\"></span>"
  + "<span class=\"litem-name\">" + esc(l.name || "Item") + "</span>"
  + "<span class=\"litem-qty\">×" + esc(String(Math.max(0, Math.round(num(l.qty, 0))))) + "</span>"
  + "</button>";
html += "<div class=\"litem-peek\">" + lineItemPeekHtml(l) + "</div>";
html += "</div>";
html += "<button class=\"btn icon btn-x danger\" type=\"button\" data-qdel=\"" + esc(l.id) + "\" aria-label=\"Remove line\">×</button>";
html += "</div>";
```

Leave the existing `litem-body` contents unchanged (product select, nums, color panel, print panel, notes).

- [ ] **Step 4: Extend `patchQuoteLines`**

Inside the per-line loop in `patchQuoteLines`, after updating `.litem-name`, add:

```js
var idxEl = row.querySelector(".litem-index");
if (idxEl) {
  var idx = (q.lines || []).findIndex(function (x) { return x.id === l.id; });
  if (idx >= 0) idxEl.textContent = String(idx + 1);
}
var qtyEl = row.querySelector(".litem-qty");
if (qtyEl) qtyEl.textContent = "×" + String(Math.max(0, Math.round(num(l.qty, 0))));
var peekEl = row.querySelector(".litem-peek");
if (peekEl) peekEl.innerHTML = lineItemPeekHtml(l);
```

(Qty/colors/print already sit in `quoteLineViewSignature`, so most edits full-rebuild; patch keeps head/peek fresh when only unit/discount change.)

- [ ] **Step 5: Verify manually**

Run: `npm run dev`  
Quotation → collapse a line with colors + print text → peek shows chips/summary and print string; `×qty` and `#` visible.  
Expand → peek hidden; Colors/Print panels still summarize as before.  
Change qty → badge updates; preview `#` still matches editor order.  
Line with no colors → “No colors” in peek.  
Line with no print → no print row in peek.

- [ ] **Step 6: Mark spec done + optional commit**

Set status line in `docs/superpowers/specs/2026-11-22-quote-line-index-peek-design.md` to `implemented` (and note plan path).

```bash
git add webapp/index.html docs/superpowers/specs/2026-11-22-quote-line-index-peek-design.md docs/superpowers/plans/2026-11-22-quote-line-index-peek.md
git commit -m "feat(quote): line #, qty badge, and collapsed color/print peek"
```

Only if the user asked to commit.

---

## Spec coverage (self-review)

| Spec requirement | Task |
|------------------|------|
| Preview `#` column 1…n | Task 1 |
| PNG same columns | Task 1 |
| Width from Item; discount dump into name only | Task 1 |
| Editor `#` always visible | Task 2 |
| `×qty` always visible | Task 2 |
| Collapsed peek colors + print; reuse helpers | Task 2 |
| Peek hidden when open | Task 2 CSS |
| Patch refreshes index/qty/peek | Task 2 Step 4 |
| No schema / keep “N lines” subtitle | Global constraints |
| Manual test checklist | Task 1 Step 4, Task 2 Step 5 |
