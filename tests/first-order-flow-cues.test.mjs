/* Pins for the copy/cue half of the first-order-flow tightening plan (§3–§10).
   They are source pins, not behaviour tests: the warning strip, the start-by
   callout, the print summary, the hint and the Delivered confirm all live in the
   blob, which no test imports. The §3 rule itself is run for real in
   tests/quote-stock-preflight.test.mjs. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../webapp/index.html", import.meta.url), "utf8");
const panel = readFileSync(new URL("../components/shop/quotation-panel.tsx", import.meta.url), "utf8");
const products = readFileSync(new URL("../components/shop/products-panel.tsx", import.meta.url), "utf8");

test("§3 the draft's shelf is read through Production's own pieces, and Inventory opens", () => {
  assert.match(html, /snap\.stockWarn = stockPreflight\(q\.lines, \{/);
  assert.match(
    html,
    /return stockPiecesForLine\(line, lineColorParts, findProduct, findFilament\);\s*\},\s*productOf:/,
  );
  /* The threshold is the ledger's, validated in one place. */
  assert.match(html, /warnGrams: stockWarnGrams\(\),/);
  assert.match(html, /function stockWarnGrams\(\) \{/);
  /* A test quote moves no weight, and a closed order already took its grams. */
  assert.match(html, /if \(!loadedRecordIsCompleted\(\) && !q\.isTest\) \{/);
  assert.match(html, /openSection: function \(id\) \{ requestShopSection\(id\); \},/);
  assert.match(panel, /data-quote-stock-warn/);
  assert.match(panel, /q\?\.openSection\("inventory"\)/);
});

test("§4 the saved draft names the day work must start, from the scheduler's answer", () => {
  assert.match(html, /var startNeed = productionNeed\(q\);/);
  assert.match(html, /return other && other\.id !== q\.id;/);
  assert.match(
    html,
    /var startLatest = latestStartFor\(startNeed\.minutes, q\.deliveryDate, startLoad, startCap, todayISO\(\),/,
  );
  assert.match(html, /snap\.startBy = "Start by " \+ formatQuoteDate\(startLatest\) \+ " to make " \+/);
  assert.match(panel, /data-quote-start-by/);
  assert.match(panel, /q\?\.openSection\("calendar"\)/);
});

test("§7 the collapsed print summary shows the words, not a fee label", () => {
  assert.match(html, /function linePrintFoldSummary\(line\) \{/);
  /* Every row's words go in, preset or custom (owner, 2026-12-14). The summary used
     to print "Custom · ₱15" for a custom part and never the text, so a folded line
     hid what it was printing and the fee appeared in a red tone on the summary. The
     fee has its own box on the row. Read the function body, not the whole file:
     `customFee` is legitimate elsewhere. */
  const from = html.indexOf("function linePrintFoldSummary(line) {");
  const to = html.indexOf("\n  function ", from + 10);
  const body = html.slice(from, to > from ? to : from + 1200);
  assert.match(body, /words\.push\(String\(val\)\.trim\(\)\);/, "the words themselves go in");
  assert.doesNotMatch(body, /"Custom · "/, "no fee label in the summary");
  assert.doesNotMatch(body, /customFee/, "the summary does not total fees");
  assert.match(html, /summary: linePrintFoldSummary\(line\),/);
  assert.match(html, /var print = linePrintFoldSummary\(l\);/);
});

test("§8 the Print text switch says what it asks of a quotation", () => {
  assert.match(products, /Quotes will require text on this part before Save\./);
  /* The helper only appears while the switch is on. */
  assert.match(products, /\{line\.isPrintText \? \(/);
});

test("§9 the zero-fee hint is gone — empty fee boxes are enough", () => {
  assert.doesNotMatch(html, /FEE_HINT_KEY/);
  assert.doesNotMatch(html, /Fees are zero — add packing/);
  assert.doesNotMatch(panel, /feeHint/);
});

test("§10 Delivered asks before it is written while production is open", () => {
  assert.match(html, /function openPrintPieces\(q\) \{/);
  assert.match(html, /if \(spec\.field === "deliveryStatus" && next === "Delivered"\) \{/);
  assert.match(html, /Production still has <strong>" \+ left/);
  assert.match(html, /confirmLabel: "Mark delivered",/);
  /* Cancel must not write: the write lives in the confirm's callback. */
  assert.match(html, /onConfirm: writeIt/);
});
