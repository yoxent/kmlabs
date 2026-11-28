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
  assert.match(html, /<option value=\\"\\">Custom text<\/option>/, "Custom text is always an option");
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

test("a refused phrase is explained instead of silently dropped", () => {
  assert.match(html, /function textRefusalReason\(reason\)/, "there is one place that words the reason");
  assert.match(html, /toast\(textRefusalReason\(result\.reason\)\)/, "Add says why it refused");
  assert.match(html, /draft\.setAttribute\("aria-invalid", "true"\)/, "the refused box is marked");
});
