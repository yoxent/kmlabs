import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

/* The Materials palette and the Add color dialog both draw a `.swatch`. The
   palette's swatch carries a visible name beside the circle, so it needs extra
   padding and a gap; the dialog's preset strip is plain circles and must not
   inherit any of that. A rule written as bare `.swatch{...}` leaks into the
   presets, which is exactly what happened and is why this exists.

   These read the stylesheet rather than a rendered page: the browser is where
   the bug showed, but the rule that caused it is visible in the source, and a
   regression here is a selector that lost its scope. */

const html = await readFile("webapp/index.html", "utf8");

function styleBlock() {
  const open = "<style>";
  const start = html.indexOf(open);
  const end = html.indexOf("</style>");
  assert.ok(start >= 0 && end > start, "the app stylesheet is present");
  return html.slice(start + open.length, end);
}

test("the labelled-swatch styling is scoped to the palette", () => {
  const css = styleBlock();
  /* The baseline `.swatch` reset is shared on purpose — the preset strip depends
     on it too, and it sets padding to zero. What must never be bare is the
     spacing that makes room for a name: a later unqualified rule adding a gap or
     a non-zero padding reaches the presets and pushes those circles apart, which
     is the bug this guards. */
  /* Parse the selector that precedes each `.swatch{` instead of guessing with a
     lookaround: `.color-panel .swatch{` is scoped, a selector that *is* `.swatch`
     is not. Splitting on the brace is what makes that distinction reliable. */
  const bareRules = [];
  const ruleRe = /(^|[};])([^{};]*)\.swatch\{[^}]*\}/g;
  let m;
  while ((m = ruleRe.exec(css))) {
    const selector = m[2].trim();
    if (selector === "") bareRules.push(m[0].slice(1));
  }
  const spaced = bareRules.filter((r) => {
    if (/(^|[;{\s])gap\s*:\s*(?!0)/.test(r)) return true;
    const pad = r.match(/padding\s*:\s*([^;}]+)/);
    return !!pad && !/^0+(\s|$)/.test(pad[1].trim());
  });
  assert.deepEqual(spaced.map((r) => r.trim()), [],
    "no unqualified .swatch rule may add a gap or padding for the name");
  assert.match(css, /\.color-panel \.swatch\{[^}]*gap:/, "the palette's swatch is the one with a gap");
});

test("the preset strip keeps plain circles", () => {
  const css = styleBlock();
  /* The dialog sizes its presets explicitly, and nothing there may add padding
     or a gap that would push the circles apart. */
  assert.match(css, /\.color-presets \.swatch-dot\{width:22px;height:22px\}/);
  const scoped = css.match(/\.color-presets \.swatch\{[^}]*\}/g) || [];
  assert.deepEqual(scoped, [], "the preset strip does not override the bare swatch");
});

/* The palette is shown alphabetically while the stored order is untouched, so
   the panel and the picker cannot drift apart. The comparator is shared, and
   the panel must call it rather than sorting inline. */
test("the Materials palette renders through the shared comparator", () => {
  assert.match(html, /colorsByName\(colors\)\.forEach/, "the palette sorts with colorsByName");
});

test("every colour picker uses the same order", () => {
  /* The quotation dialog, the public order form's dialog, and the server-side
     catalog all have to agree, or one palette reads two ways. */
  const lineModal = html.match(/colorsByName\(palette\)/g) || [];
  assert.ok(lineModal.length >= 2, "both in-page pickers use colorsByName, got " + lineModal.length);
});

/* The saved-quote dropdown reads downwards. The ascending helper stays for
   every other reader, so the two must not be confused for one another. */
test("the saved-quote dropdown is the descending list", () => {
  assert.match(html, /quotesByNumberDesc\(state\.quotes\)/, "the dropdown uses the descending order");
  const dropdown = html.slice(
    html.indexOf("function renderQuoteSavedList"),
    html.indexOf("function renderQuoteSavedList") + 2000,
  );
  assert.doesNotMatch(dropdown, /quotesByNumber\(state\.quotes\)/, "it does not use the ascending list");
});

/* A preset is offered per flagged part, and Custom is always present so a
   phrase that is not listed can still be typed. */
test("the print-text row carries a preset dropdown beside its box", () => {
  assert.match(html, /data-print-preset=\\"/, "the row renders a preset select");
  /* "Custom text" is the last option (owner, 2026-12-14): it sat first, so a stray
     keystroke on the closed dropdown chose it and dropped the preset. */
  assert.match(html, /<option value=\\"\\"[^>]*>Custom text<\/option>/, "Custom text is still an option");
  const optsAt = html.indexOf('var opts = "";');
  const customAt = html.indexOf('opts += "<option value=\\"\\"', optsAt);
  const presetsAt = html.indexOf("presets.forEach(function (p) {", optsAt);
  assert.ok(presetsAt > -1 && customAt > presetsAt, "Custom text is appended after the presets, not before");
});

/* Removing a preset must not reach an order already saved: the line holds its
   own copy of the words. The handler is the one place that could break that. */
test("the preset library is copied onto the line, never referenced", () => {
  const handler = html.slice(
    html.indexOf('if (el.getAttribute("data-print-preset"))'),
    html.indexOf('if (el.getAttribute("data-print-preset"))') + 2200,
  );
  assert.match(handler, /setPrintTextForPart\(presetLine, presetPart, picked\.text\)/,
    "the chosen words are copied onto the line");
  /* No preset id is stored on the line: that is what would make a rename or a
     removal rewrite an order. */
  assert.doesNotMatch(handler, /printPresetId/, "the line does not keep a pointer to the preset");
});

/* The Texts panel and the quotation dropdown are one list read twice. Sorting
   the panel anywhere but through the shared comparator is how the two drift
   apart: drawing `state.texts` straight into the markup leaves a new phrase at
   the bottom of the list while the dropdown files it under its letter, which is
   exactly what happened and is why this exists. */
test("the Texts panel renders through the shared comparator", () => {
  const start = html.indexOf("function renderTexts()");
  assert.ok(start > 0, "the panel has a render function");
  const body = html.slice(start, start + 900);
  assert.match(body, /textPresetsByName\(ensureTexts\(\)\)/, "the panel sorts with textPresetsByName");
  /* Reading the stored list into the markup unsorted is the regression. The sort
     is a view: `state.texts` itself is never re-ordered to match. */
  assert.doesNotMatch(body, /var list = ensureTexts\(\);/, "the panel does not draw the stored order");
  assert.doesNotMatch(body, /\bstate\.texts\s*=/, "rendering never rewrites the stored list");
});

/* Adding and renaming are one rule. If either path writes its own check, the
   two drift: a phrase refused by Add becomes acceptable by rename, or the other
   way round, and the library ends up holding what the other path forbids. */
test("both the Add box and an inline rename use the shared phrase rule", () => {
  assert.match(html, /function addText\(text\) \{\s*var result = addTextPreset\(ensureTexts\(\), text\);/,
    "Add goes through addTextPreset, which applies presetTextProblem");

  const renameStart = html.indexOf('if (el.getAttribute("data-text-field") !== "text") return;');
  assert.ok(renameStart > 0, "the rename handler is present");
  const renameBody = html.slice(renameStart, renameStart + 2600);
  assert.match(renameBody, /textRowProblem\(preset, /, "the rename checks with textRowProblem");
  /* The check has to sit in both halves: typing writes the record, and leaving
     the row is what decides an empty box is a removal. */
  const blurAt = renameBody.indexOf('addEventListener("focusout"');
  assert.ok(blurAt > 0, "the rename has a commit handler");
  assert.match(renameBody.slice(0, blurAt), /textRowProblem\(preset, /, "typing checks too");
  assert.match(renameBody.slice(blurAt), /textRowProblem\(preset, /, "leaving the row checks as well");
  /* A refused rename must restore the stored words rather than leave the box
     showing a phrase the record does not hold. */
  assert.match(renameBody.slice(blurAt), /el\.value = preset\.text/, "a refused rename puts the stored words back");
});

/* The × sits beside a row of editable fields and removes the preset at once, so
   a guard is what keeps a mis-click from deleting a phrase the shop uses. Both
   the vanilla row and the React peel (which draws its own ×) must ask through
   the shared dialog — the same one the Materials library uses — and the removal
   must only happen from the dialog's commit callback, never from the click. */
test("removing a preset text asks first", () => {
  const start = html.indexOf('var del = t.closest("[data-del-text]");');
  assert.ok(start > 0, "the remove button is handled");
  const handler = html.slice(start, start + 1600);
  assert.match(handler, /removeTextWithConfirm\(presetId, del\)/,
    "the click asks through the shared confirmation");

  const fnStart = html.indexOf("function removeTextWithConfirm(");
  assert.ok(fnStart > 0, "the shared confirmation exists");
  const fn = html.slice(fnStart, fnStart + 1200);
  assert.match(fn, /openConfirm\(\{/, "it opens the shared confirmation");
  assert.match(fn, /title: "Remove text\?"/);
  assert.match(fn, /confirmLabel: "Remove text"/);
  /* The deletion belongs inside onConfirm. If it were called before openConfirm,
     the question would be asked after the fact and the answer would not matter. */
  const onConfirmAt = fn.indexOf("onConfirm:");
  const delCallAt = fn.indexOf("removeTextPreset(id)");
  assert.ok(onConfirmAt > 0, "the dialog has a commit callback");
  assert.ok(delCallAt > onConfirmAt, "the removal runs from the commit callback, not the click");
  assert.equal(fn.indexOf("removeTextPreset("), delCallAt, "nothing else removes a preset");
  /* A row already gone (renamed or removed on another device) must not draw a
     dialog about a phrase the record does not hold. */
  assert.match(fn, /findTextPresetById\(id\)/, "the preset is re-read before asking");
});

test("a refused phrase is explained instead of silently dropped", () => {
  assert.match(html, /function textRefusalReason\(reason\)/, "there is one place that words the reason");
  assert.match(html, /toast\(textRefusalReason\(result\.reason\)\)/, "Add says why it refused");
  assert.match(html, /draft\.setAttribute\("aria-invalid", "true"\)/, "the refused box is marked");
});

/* ---------------- a new product's labor, and a zero that warns ---------------- */

test("a new product starts with labor, not with zero", () => {
  /* Zero labor prices the product as if the work were free, and a new product is
     the one place it is guaranteed to be an unfilled field rather than a choice. */
  assert.match(html, /var DEFAULT_NEW_PRODUCT_LABOR = 20;/, "the default is named once");
  assert.match(html, /laborCost: DEFAULT_NEW_PRODUCT_LABOR, laborBasis: "per_unit"/,
    "Add product uses it");
  assert.doesNotMatch(html, /laborCost: 22,/, "the old figure is gone rather than shadowing the constant");
});

test("duplicating a product with no labor does not copy the zero", () => {
  assert.match(html, /laborCost: source\.laborCost \? source\.laborCost : DEFAULT_NEW_PRODUCT_LABOR/,
    "a real figure is copied; a zero is filled with the default");
});

test("a product with no labor is marked where the field is", () => {
  /* The warning belongs on the control that caused it, the same way a refused
     text or a missing buyer name is marked. */
  assert.match(html, /var laborFree = !\(Number\(p\.laborCost\) > 0\);/);
  assert.match(html, /class=\\"field" \+ \(laborFree \? " needs-attention" : ""\) \+ "\\"/);
  assert.match(html, /This product has no labor cost, so it prices as if the work were free\./);
  assert.match(html, /laborFree \? " aria-invalid=\\"true\\"" : ""/);
});

test("the labor warning follows the field as it is typed", () => {
  /* Rebuilding the card on a keystroke would drop the caret, so the mark is
     toggled in place — and both directions have to be handled, or clearing the
     warning would need a reload. */
  const fnStart = html.indexOf("function refreshProductNumbers(c)");
  assert.ok(fnStart > 0);
  const body = html.slice(fnStart, fnStart + 2600);
  assert.match(body, /laborField\.classList\.toggle\("needs-attention", laborFree\)/);
  assert.match(body, /else laborInput\.removeAttribute\("aria-invalid"\)/);
  assert.match(body, /syncTabNotice\("products"\)/, "the chip moves with the count");
});

test("the Products tab carries a count like Customers does", () => {
  assert.match(html, /function zeroLaborProductCount\(\)/);
  assert.match(html, /if \(id === "products"\) return zeroLaborProductCount\(\);/);
  assert.match(html, /1 product has no labor cost/);
  assert.match(html, /products have no labor cost/);
  /* One rail button builder for every section, so a new count cannot be wired to
     Customers only. */
  assert.match(html, /function syncTabNotice\(id\)/);
  assert.match(html, /syncTabNotice\("products"\)/);
});

test("the manufacturing cost note states one basis per line", () => {
  /* Three bases joined with a middot read as one long sentence, and the card is
     narrow enough to wrap it mid-phrase. */
  assert.match(html, /var note = bits\.join\("\\n"\);/);
  assert.match(html, /\.cust-stat \.cust-note\{[^}]*white-space:pre-line/,
    "the note has to render the newlines it is given");
  assert.doesNotMatch(html, /note \+= \(note \? " · " : ""\)/, "the middot join is gone");
});

test("the manufacturing cost card has an info button like recorded orders", () => {
  assert.match(html, /id="costOverlay"/);
  assert.match(html, /id="costBody"/);
  const btn = html.match(/<button[^>]*id="custCostInfo"[^>]*>/);
  assert.ok(btn, "custCostInfo button is present");
  assert.match(btn[0], /aria-controls="costOverlay"/,
    "the info button opens the cost breakdown dialog");
  const costValAt = html.indexOf('id="custCost"');
  assert.ok(costValAt > 0, "the manufacturing cost figure is present");
  const blockStart = html.lastIndexOf('class="cust-stat has-action"', costValAt);
  const blockEnd = html.indexOf("</div>", html.indexOf('id="custCostInfo"') + 1) + 6;
  assert.ok(blockStart >= 0 && blockEnd > blockStart, "the card uses the has-action layout");
  const card = html.slice(blockStart, blockEnd);
  assert.match(card, /id="custCostNote"/, "the basis note sits in the same card as the figure");
  assert.match(card, /id="custCostInfo"/, "the info button sits in the same card as the figure");
  assert.ok(card.indexOf('id="custCostNote"') < card.indexOf('id="custCostInfo"'),
    "the note stays under the figure, ahead of the info button");
});

test("every summary card starts its text at the same origin", () => {
  /* Lifetime metrics share one panel; has-action cells still top-align so the
     info button does not shove the label down relative to neighbours. */
  const css = styleBlock();
  const rule = /\.cust-stat\.has-action\{([^}]*)\}/.exec(css);
  assert.ok(rule, "the has-action rule is present");
  assert.match(rule[1], /align-items:flex-start/,
    "the label block starts at the cell's top, like every other metric");
  assert.doesNotMatch(rule[1], /align-items:center/,
    "centring the row is what pushed this card's text down");
  assert.match(css, /\.cust-summary,\s*\n?\s*\.cust-month-panel\{[^}]*padding:12px 14px/,
    "the shared lifetime panel carries the padding, not each metric cell");
});

test("customers monthly DP preview shell is present", () => {
  assert.match(html, /class="cust-overview"/);
  assert.match(html, /id="custMonthPanel"/);
  assert.match(html, /id="custMonthPick"/);
  assert.doesNotMatch(html, /id="custMonthPrev"/);
  assert.doesNotMatch(html, /id="custMonthNext"/);
  assert.doesNotMatch(html, /id="custMonthTitle"/);
  assert.doesNotMatch(html, /id="custMonthNone"/);
  assert.match(html, /id="custMonthCount"/);
  assert.match(html, /id="custMonthValue"/);
  assert.match(html, /id="custMonthCost"/);
  assert.match(html, /id="custMonthProfit"/);
  assert.match(html, /Monthly preview/);
  assert.match(html, /Orders land in the month their DP was paid/);
  const css = styleBlock();
  assert.match(css, /\.cust-overview\{[^}]*grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\)/);
  assert.match(css, /\.cust-month-panel/);
  /* Month panel is a sibling inside the overview, not a second row under it. */
  const overviewAt = html.indexOf('class="cust-overview"');
  const monthAt = html.indexOf('id="custMonthPanel"');
  const overviewEnd = html.indexOf('class="products-head"', overviewAt);
  assert.ok(overviewAt > 0 && monthAt > overviewAt && monthAt < overviewEnd,
    "custMonthPanel lives inside cust-overview beside the lifetime panel");
});

test("customers cost reservation tips live on Cost breakdown rows", () => {
  assert.match(html, /Set this aside to restock filament/);
  assert.match(html, /Set this aside for the electricity bill/);
  assert.match(html, /Set this aside for the machines/);
  /* Totals must not still emit Filament cost as a tipped Totals row.
     The tip strings stay, but the Totals section only lists physical rows + Manufacturing cost. */
  const renderAt = html.indexOf("function renderCostBreakdown");
  assert.ok(renderAt > 0);
  const render = html.slice(renderAt, renderAt + 4500);
  assert.match(render, /costListRowWithTip\(\s*"Material"/);
  assert.match(render, /costListRowWithTip\(\s*"Electricity"/);
  assert.match(render, /costListRowWithTip\(\s*"Machine cost"/);
  assert.doesNotMatch(render, /costListRowWithTip\(\s*"Filament cost"/);
});

test("the count inside the flag circle is nudged onto the circle's centre", () => {
  /* A digit draws no descender, so its ink sits at the top of the font's line
     box. Centring the line box — which is what align-items:center does — leaves
     the digit visibly high: measured on the rendered mark it sat 1.16px above
     the circle's centre. The nudge is what closes that gap, and it is applied to
     the digit's own span so the done seal's SVG is untouched. */
  const css = styleBlock();
  const rule = /\.flag-mark > span\[aria-hidden\]\{([^}]*)\}/.exec(css);
  assert.ok(rule, "the digit span carries the nudge");
  const shift = /transform:translateY\(([\d.]+)em\)/.exec(rule[1]);
  assert.ok(shift, "the nudge is a vertical transform");
  const em = Number(shift[1]);
  /* The measured offset at 10.5px was 1.16px, so the em value has to land near
     it: a value that rounds to nothing would leave the digit high again. */
  assert.ok(Math.abs(em * 10.5 - 1.16) < 0.15,
    `the nudge should be about 0.11em, got ${em}em (${(em * 10.5).toFixed(2)}px)`);
  /* The done mark draws an SVG, so a rule scoped to > span cannot move it. */
  const doneAt = html.indexOf('flag-mark done-mark pin-tip');
  assert.ok(doneAt > 0, "the done mark is still built");
  assert.match(html.slice(doneAt, doneAt + 400), /<svg/,
    "the done mark keeps its svg, which the span rule does not match");
});

test("calculator field is target markup with room above 99", async () => {
  const src = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const viewRate = await readFile(new URL("../lib/view-rate-slots.mjs", import.meta.url), "utf8");
  assert.match(src, /key:"targetMarkupPct"/);
  assert.match(src, /label:"Target markup"/);
  assert.match(src, /targetMarkupPct:122/);
  assert.doesNotMatch(src, /key:"targetMarginPct"/);
  assert.match(viewRate, /viewTile\("Markup"/);
});
