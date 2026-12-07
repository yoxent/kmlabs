/* The blob is one plain script, so the stock hooks in it are pinned against its
   source (the same way tests/derived-unit-price.test.mjs pins the page's price
   wiring). The behaviour behind each hook is tested in
   tests/domain-production-stock.test.mjs; this only proves the three page paths
   that reach it still call it, in the same commit as the change they follow.
   The real click-through is e2e/inventory.spec.mjs. */

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const blob = await readFile("webapp/index.html", "utf8");

/* `function name(...) { ... }` by brace matching (these bodies hold no braces
   inside string literals). */
function body(name) {
  const at = blob.indexOf("function " + name + "(");
  assert.ok(at >= 0, "blob has no function " + name);
  const open = blob.indexOf("{", blob.indexOf(")", at));
  let depth = 0;
  for (let i = open; i < blob.length; i++) {
    if (blob[i] === "{") depth += 1;
    if (blob[i] === "}") {
      depth -= 1;
      if (depth === 0) return blob.slice(open, i + 1);
    }
  }
  throw new Error("unbalanced " + name);
}

test("a Production tick hands the stock context to the domain, then commits once", () => {
  const src = body("setProductionPrints");
  assert.match(src, /applyProductionPrints\(state,\s*\{[^}]*stock:\s*stockContext\(\)/);
  const commits = [...src.matchAll(/^\s*commit\(\);/gm)];
  assert.equal(commits.length, 1, "exactly one commit call");
  assert.ok(
    src.indexOf("applyProductionPrints(state") < commits[0].index,
    "the tick and its movements are written before the one commit",
  );
});

test("the Production status select refuses a completed order, and Done deducts through the stock path", () => {
  const src = body("setProductionStatus");
  assert.match(src, /quoteIsCompleted\(q\)/, "completed orders are refused");
  assert.ok(
    src.indexOf("quoteIsCompleted(q)") < src.indexOf("setQuoteTrackStatus("),
    "the refusal comes before anything is changed",
  );
  assert.match(src, /completeAllPrintsWithStock\(state,\s*q,\s*quotePrintKeys\(q\),\s*stockContext\(\)\)/);
  assert.doesNotMatch(src, /[^h]completeAllPrints\(q/, "Done must not tick prints without moving stock");
});

test("saveQuote diffs the draft's ticks against the stored record before the one commit", () => {
  const src = body("saveQuote");
  assert.match(src, /applyStockForSave\(state,\s*existing,\s*snapshot,\s*stockContext\(\)\)/);
  assert.ok(
    src.indexOf("applyStockForSave(state") < src.search(/^\s*commit\(\);/m),
    "same commit as the quote",
  );
  assert.ok(
    src.indexOf("isCompleted(existing)") < src.indexOf("applyStockForSave("),
    "a completed record is refused before any stock moves",
  );
});

test("the stock context uses the board's builder, the live catalog, the library and the session role", () => {
  const src = body("stockContext");
  assert.match(src, /stockPiecesForLine\(line,\s*lineColorParts,\s*findProduct,\s*findFilament\)/);
  assert.match(src, /findProduct\(line\.productId\)/);
  assert.match(src, /filaments:\s*ensureFilaments\(\)/);
  assert.match(src, /role:\s*shopAccessRole/);
});

test("a short shelf warns on a tick instead of refusing it", () => {
  const tick = body("setProductionPrints");
  const warn = tick.indexOf("if (checked) warnShortStock(owners);");
  const write = tick.indexOf("applyProductionPrints(");
  assert.ok(warn > 0, "the page warns when the tick is checked in");
  assert.ok(write > warn, "the warning comes first, and the write still happens");
  assert.doesNotMatch(tick.slice(warn, write), /return/, "nothing between the warning and the write can skip it");
  const warner = body("warnShortStock");
  assert.match(warner, /stockShortfalls\(/, "the figures come from the one domain rule");
  assert.doesNotMatch(warner, /return false|toast\(.*and abort/, "a shortage never blocks the tick");
});

test("the Quotation editor's Done only ticks the draft; stock waits for the save", () => {
  // These two paths set Done on the on-screen draft. They must not touch the ledger:
  // the draft may never be saved, and the save is what diffs it.
  for (const name of ["quotationSetStatus"]) {
    assert.doesNotMatch(body(name), /stockContext|applyStock|state\.inventory/, name);
  }
});
