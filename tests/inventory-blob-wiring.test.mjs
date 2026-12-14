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
  /* Through the board's one refusal, so a closed order gets the same words as
     the other four writers instead of a silent snap-back. */
  assert.match(src, /refuseClosedOrderWrite\(q\)/, "completed orders are refused");
  assert.ok(
    src.indexOf("refuseClosedOrderWrite(q)") < src.indexOf("setQuoteTrackStatus("),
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
  const mark = tick.indexOf("var movesBefore = Array.isArray(state.inventory");
  const write = tick.indexOf("applyProductionPrints(");
  assert.ok(mark > 0, "the page remembers where the ledger stood before the tick");
  assert.ok(write > mark, "the mark comes first, and the write still happens");
  assert.doesNotMatch(tick.slice(mark, write), /return/, "nothing between the mark and the write can skip it");
  const warner = body("noteLowStock");
  assert.match(warner, /onHandGrams\(/, "the figure is the ledger's, not a second sum");
  assert.match(warner, /inventoryStatus\(/, "Low/Out is the inventory rule, not a second boundary");
  assert.doesNotMatch(warner, /return false|toast\(/, "a shortage never blocks the tick, and it is not a toast");
});

test("a tick that leaves a colour Low says so in a dialog, muted per device and per day", () => {
  const tick = body("setProductionPrints");
  const note = tick.indexOf("if (checked) noteLowStock(movesBefore);");
  assert.ok(note > tick.indexOf("renderQuote();"), "the dialog waits for the write it describes");
  assert.match(body("noteLowStock"), /openConfirm\(/);
  assert.doesNotMatch(body("noteLowStock"), /toast\(/, "Low is a dialog now, not a toast");
  /* It reads the consumes the write appended, so the grouping cannot hide a colour. */
  assert.match(body("noteLowStock"), /m\.kind === "consume"/);
  assert.match(body("noteLowStock"), /id=\\?"lowStockMute\\?"/);
  /* Until tomorrow means today's local date, stored on this device only. */
  assert.match(body("lowStockMutedToday"), /localStorage\.getItem\(LOW_STOCK_MUTED_KEY\) === todayISO\(\)/);
  assert.match(body("readLowStockMute"), /localStorage\.setItem\(LOW_STOCK_MUTED_KEY, todayISO\(\)\)/);
  assert.doesNotMatch(body("readLowStockMute"), /state\.|commit\(|sync\./, "a mute never touches the record");
});

test("the Quotation editor's Done only ticks the draft; stock waits for the save", () => {
  // These two paths set Done on the on-screen draft. They must not touch the ledger:
  // the draft may never be saved, and the save is what diffs it.
  for (const name of ["quotationSetStatus"]) {
    assert.doesNotMatch(body(name), /stockContext|applyStock|state\.inventory/, name);
  }
});
