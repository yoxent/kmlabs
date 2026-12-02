import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

/* `normalizeState` rebuilds every saved rate set from a fixed list of keys, so a
   field missing from that list is dropped on the very next load and never stored
   again. This happened during implementation: the product half was silently lost
   on reload, and every slot read back with no products.

   The same class of mistake the quote cost snapshot spec records for
   `normalizeQuoteLine`. Nothing else catches it, because the model tests pass the
   objects around in memory and never go through this rebuild.

   These are source checks rather than behaviour tests: the client script has no
   module boundary to import, and the failure is "a key is not in a list". */

const html = await readFile("webapp/index.html", "utf8");
const viewRateSrc = await readFile(new URL("../lib/view-rate-slots.mjs", import.meta.url), "utf8");

/* The block that maps a stored rate set into the loaded shape. */
function rateSetNormalizer() {
  const start = html.indexOf("var rateSets = (Array.isArray(raw.rateSets)");
  assert.ok(start > 0, "the rate-set normalizer is still in normalizeState");
  return html.slice(start, start + 900);
}

test("a loaded rate set keeps its product half", () => {
  const block = rateSetNormalizer();
  assert.match(block, /products:\s*Array\.isArray\(s\.products\)/, "normalizeState must round-trip products");
});

test("a loaded rate set keeps its id, name and date", () => {
  const block = rateSetNormalizer();
  for (const key of ["id:", "name:", "at:", "inputs:"]) {
    assert.ok(block.includes(key), `normalizeState must keep ${key.slice(0, -1)}`);
  }
});

/* Rate sets are the only saved shape rebuilt from a fixed list today. If another
   one is added, this test is the reminder to list every key it stores. */
test("the rate-set normalizer names every key a slot stores", () => {
  const block = rateSetNormalizer();
  const declared = [
    "id:", "name:", "at:", "inputs:", "products:",
  ];
  for (const key of declared) {
    assert.ok(block.includes(key), `a slot stores ${key.slice(0, -1)}, so it must survive a load`);
  }
});

/* Opening a slot must put its figures on the tabs. The header once named a slot
   while every field still showed the previous one's numbers, because `openRateSlot`
   wrote the id and re-rendered but never applied `inputsWithRateSet`. These are
   source checks: the client has no module boundary to import. */

const opening = (() => {
  const start = html.indexOf("function openRateSlot(id, opts)");
  assert.ok(start > 0, "openRateSlot is still in the client");
  return html.slice(start, start + 900);
})();

test("opening a slot applies its figures to the tabs", async () => {
  assert.match(opening, /applyOpenSlotFigures\(state, slot\)/, "openRateSlot loads figures via domain");
  const domain = await readFile(new URL("../lib/domain-rate-slots.mjs", import.meta.url), "utf8");
  assert.match(domain, /inputsWithRateSet\(state\.inputs, slot\.inputs/, "domain applies the slot's inputs");
  assert.match(domain, /productsWithRateSet\(state\.products, slot\.products/, "domain applies the slot's products");
});

test("opening a slot repaints the inputs and the library", () => {
  for (const call of ["syncInputs()", "syncFilamentLibrary()", "syncPrinterLibrary()", "render()", "syncRateBar()"]) {
    assert.ok(opening.includes(call), `opening a slot must call ${call}`);
  }
});

test("the Saved rates card is gone, because the header carries it", () => {
  /* The card repeated the header's name and figures, so it was removed. Its two
     unique facts — when the slot was saved and how many orders cost at it — moved
     into the header's tooltip, which `syncRateBar` builds (now in view-rate-slots). */
  assert.ok(!html.includes("id=\"savedRatesCard\""), "the card is not in the markup");
  assert.ok(!html.includes("function renderSavedRates"), "and not rendered");
  assert.match(viewRateSrc, /function syncRateBar\(/, "syncRateBar lives in view-rate-slots");
  assert.match(viewRateSrc, /"Saved " \+ shortDate\(slot\.at\)/, "the header tooltip keeps the saved date");
  assert.match(viewRateSrc, /rateSetUsage\(state\.quotes, slot\.id\)/, "and how many orders cost at it");
});

test("Recalculate costs is gone, and Update quote records the slot", () => {
  /* The button recosted at the quote's own slot, which the dropdown had just set,
     so it changed nothing and appended an identical figure to each line's history.
     The dropdown now previews. Update quote is what records the cost. */
  assert.ok(!html.includes('id="btnRecalcCosts"'), "the button is not in the markup");
  assert.ok(!html.includes("recaptureQuoteCosts"), "nor is its recapture path");
  const start = html.indexOf("rateSetSel.addEventListener");
  const handler = html.slice(start, start + 800);
  assert.match(handler, /applyRateSetToQuote\(wanted\)/, "the dropdown still applies the slot");
  assert.equal(handler.includes("openConfirm"), false, "the pick previews, it does not ask to rewrite the order");
  const at = html.indexOf("function commitPreviewedRate");
  const commit = html.slice(at - 400, at + 900);
  assert.match(commit, /recostQuoteAtSet/, "Update quote recosts through commitPreviewedRate");
  assert.match(commit, /cost history/, "and the old figure is kept");
});

test("Update on a rate slot recosts the orders that already name it", () => {
  const start = html.indexOf("function rateCommit(name)");
  assert.ok(start > 0, "Update writes the open slot");
  const body = html.slice(start, start + 2200);
  const snapAt = body.indexOf("snapshotQuoteCosts");
  const writeAt = body.indexOf("upsertRateSet");
  const recostAt = body.indexOf("recostQuotesNamedAtSet");
  assert.ok(snapAt > 0 && writeAt > snapAt && recostAt > writeAt, "missing costs are filled, then the slot is written, then its orders are recosted");
  assert.match(body, /snapshotQuoteCosts\(state\.quotes, findProduct, baseline, slot\.id\)/, "orders already on this slot are not filled at the old rates");
  assert.equal(body.includes("addEventListener"), false, "recosting is not wired to a keystroke");
});

test("the header can rename the open slot", () => {
  assert.ok(html.includes('id="rateHeaderRename"'), "the header offers Rename");
  assert.match(viewRateSrc, /rateHeaderRename/, "and it is wired in view-rate-slots");
  assert.match(viewRateSrc, /askRateSlotName\(/, "Rename asks in the app's dialog");
  assert.equal(viewRateSrc.includes("window.prompt"), false, "Rename does not use the browser prompt");
  assert.match(viewRateSrc, /rateRenameSlot\(slot\.id, clean\)/, "which calls the one rename function");
});

test("a rename does not move the slot's date", () => {
  /* `upsertRateSet` moves `at` forward, which would claim the figures changed when
     only the label did. `rateRenameSlot` writes the name directly instead. */
  const start = html.indexOf("function rateRenameSlot(id, name)");
  assert.ok(start > 0, "rateRenameSlot is still in the client");
  const next = html.indexOf("\n  function ", start + 10);
  const body = html.slice(start, next > 0 ? next : start + 900);
  assert.ok(!body.includes("upsertRateSet"), "a rename must not go through upsertRateSet");
  assert.match(body, /name: clean/, "it changes the name only");
});

test("redrawing the rate picker is not choosing a slot", () => {
  const start = html.indexOf("rateSetSel.addEventListener");
  const handler = html.slice(start, start + 500);
  assert.match(handler, /isTrusted === false/, "a redraw must not assign a slot");
});

test("the quotation's costed-at pick aligns to the toolbar's right edge", () => {
  const rule = html.slice(html.indexOf(".rate-set-pick{"), html.indexOf(".rate-set-pick{") + 160);
  assert.match(rule, /margin-left:auto/, "the pick is pushed right, not left-aligned");
});

test("the rate header shows on the tabs that edit rates, and nowhere else", () => {
  /* Named once, in RATE_TABS, because two things read it: `applyTab` hides the
     header, and the tab-change guard. A second list would let them disagree. */
  assert.match(html, /var RATE_TABS = \["products", "materials", "calculator"\]/);
  const applyTab = html.slice(html.indexOf("document.body.setAttribute(\"data-tab\", active)"));
  assert.match(applyTab.slice(0, 700), /RATE_TABS\.indexOf\(active\) >= 0/, "applyTab follows the list");
  assert.match(applyTab.slice(0, 700), /header\.hidden = !editsRates/, "and hides it elsewhere");
});

test("the tab guard only asks when leaving a tab that edits rates", () => {
  /* Moving between Customers and Production has nothing to do with rates, so it
     must not prompt. Leaving Materials with edits pending must. */
  const nav = html.slice(html.indexOf('shell.addEventListener("click"'));
  assert.match(nav.slice(0, 900), /RATE_TABS\.indexOf\(state\.tab\) < 0/, "the click handler checks the current tab");
  const keys = html.slice(html.indexOf('bar.addEventListener("keydown"'));
  assert.match(keys.slice(0, 1600), /var leaveRates = RATE_TABS\.indexOf\(state\.tab\) >= 0/, "and so does the arrow-key handler");
});

test("spool weight is typed in kg but stored in grams", () => {
  /* The model's unit is grams: every cost divides by `netGrams` through
     `spoolPerGram`, and a slot, a merge rule and a quote capture all carry that
     number. Only the field converts, so nothing about the stored record changes. */
  const start = html.indexOf("function kgToGrams(");
  assert.ok(start > 0, "kgToGrams is in the client");
  assert.match(html.slice(start, start + 400), /return n \* 1000/, "kg converts to grams");
  assert.match(html.slice(html.indexOf("function gramsToKg("), html.indexOf("function gramsToKg(") + 200), /\/ 1000/, "and back");
});

test("a spool weight outside 0.05 to 10 kg is refused, not stored", () => {
  /* The field used to be grams. Someone who knows it that way types 250 for a
     250 g spool, which would store 250 kg and divide the cost per gram by a
     thousand: a silent repricing of every product on that spool. Measured before
     this bound existed: per gram went from 0.67 to 0.002. */
  const start = html.indexOf("var SPOOL_KG_MIN");
  assert.ok(start > 0, "the bound exists");
  const body = html.slice(start, start + 600);
  assert.match(body, /SPOOL_KG_MIN = 0\.05/, "lower bound");
  assert.match(body, /SPOOL_KG_MAX = 10/, "upper bound");
  assert.match(body, /return null/, "an out-of-range weight is refused, not clamped");
  const reader = html.slice(html.indexOf("function readFilamentField("));
  assert.match(reader.slice(0, 900), /grams === null/, "the caller notices the refusal");
  assert.match(reader.slice(0, 900), /toast\(/, "and says so rather than silently keeping or storing it");
});
