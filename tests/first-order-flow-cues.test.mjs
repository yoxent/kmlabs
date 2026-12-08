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

test("§7 the collapsed print summary shows a custom part's fee beside its words", () => {
  assert.match(html, /function linePrintFoldSummary\(line\) \{/);
  assert.match(html, /if \(findTextPreset\(presets, val\)\) \{ words\.push\(String\(val\)\.trim\(\)\); return; \}/);
  assert.match(html, /words\.push\("Custom · " \+ money\(customFee\)\);/);
  assert.match(html, /summary: linePrintFoldSummary\(line\),/);
  assert.match(html, /var print = linePrintFoldSummary\(l\);/);
});

test("§8 the Print text switch says what it asks of a quotation", () => {
  assert.match(products, /Quotes will require text on this part before Save\./);
  /* The helper only appears while the switch is on. */
  assert.match(products, /\{line\.isPrintText \? \(/);
});

test("§9 a saved zero-fee quote asks once, and one press silences it", () => {
  assert.match(html, /var FEE_HINT_KEY = "kmlabs-fee-hint-";/);
  assert.match(html, /function feeHintDismissed\(id\) \{/);
  assert.match(
    html,
    /Fees are zero — add packing, rush, or shipping if this paper needs them\./,
  );
  assert.match(html, /snap\.feeHint = !saved \|\| quoteFeesTotal\(q\) > 0 \|\| feeHintDismissed\(q\.id\)/);
  assert.match(html, /dismissFeeHint: function \(\) \{ dismissFeeHint\(\); \},/);
  assert.match(panel, /\{snap\.feeHint \? \(/);
});

test("§10 Delivered asks before it is written while production is open", () => {
  assert.match(html, /function openPrintPieces\(q\) \{/);
  assert.match(html, /if \(spec\.field === "deliveryStatus" && next === "Delivered"\) \{/);
  assert.match(html, /Production still has <strong>" \+ left/);
  assert.match(html, /confirmLabel: "Mark delivered",/);
  /* Cancel must not write: the write lives in the confirm's callback. */
  assert.match(html, /onConfirm: writeIt/);
});
