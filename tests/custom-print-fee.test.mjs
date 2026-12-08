import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_CUSTOM_PRINT_FEE,
  normalizeQuotePrintFees,
  quoteChargeLines,
  quoteCustomPrintTotal,
  quoteDownPaymentBase,
  quoteGrandTotal,
} from "../lib/shop-model.mjs";
import { setLinePrintFee, setLinePrintText } from "../lib/domain-line-fields.mjs";
import { normalizePrintTexts } from "../lib/quote-print.mjs";

const PRESETS = [{ id: "t1", text: "Happy birthday" }];

/* The writer rebuilt every matching row as `{ part, text }`, so the first keystroke
   after typing a custom fee erased it. */
test("typing more words keeps the custom fee on the row", () => {
  const line = { printTexts: [{ part: "Case", text: "A", customFee: 25 }] };
  setLinePrintText(line, "Case", "AB");
  assert.deepEqual(line.printTexts, [{ part: "Case", text: "AB", customFee: 25 }]);
});

test("the writer keeps keys it does not know, so the next field added survives too", () => {
  const line = { printTexts: [{ part: "Case", text: "A", customFee: 25, printedBy: "press" }] };
  setLinePrintText(line, "Case", "AB");
  assert.equal(line.printTexts[0].printedBy, "press");
  assert.equal(line.printTexts[0].customFee, 25);
});

test("a preset write drops the fee, and clearing the words drops the row with it", () => {
  const line = { printTexts: [{ part: "Case", text: "Custom words", customFee: 20 }] };
  setLinePrintText(line, "Case", "Happy birthday", null);
  assert.deepEqual(line.printTexts, [{ part: "Case", text: "Happy birthday" }]);
  setLinePrintText(line, "Case", "");
  assert.deepEqual(line.printTexts, [], "the fee goes with the words, and the mode re-defaults");
});

test("the fee box writes only onto a row that has words", () => {
  const line = { printTexts: [] };
  assert.deepEqual(setLinePrintFee(line, "Case", 20), { ok: false, reason: "no-row" });
  setLinePrintText(line, "Case", "Hi");
  assert.deepEqual(setLinePrintFee(line, "Case", "20.5"), { ok: true, customFee: 20.5 });
  assert.equal(line.printTexts[0].customFee, 20.5);
  assert.deepEqual(setLinePrintFee(line, "Case", ""), { ok: false, reason: "missing-fee" });
});

test("save normalizes: a preset phrase loses the fee and custom words take 15", () => {
  const q = {
    lines: [
      {
        printTexts: [
          { part: "Case", text: "Happy birthday", customFee: 40 },
          { part: "Lid", text: "For Ana" },
          { part: "Base", text: "For Mia", customFee: 22.5 },
          { part: "Tag", text: "For Lea", customFee: -5 },
          { part: "Blank", text: "   " },
        ],
      },
    ],
  };
  normalizeQuotePrintFees(q, PRESETS);
  const rows = q.lines[0].printTexts;
  assert.equal(rows[0].customFee, undefined, "a preset carries no fee");
  assert.equal(rows[1].customFee, DEFAULT_CUSTOM_PRINT_FEE, "custom words with no fee take the default");
  assert.equal(rows[2].customFee, 22.5, "a typed fee is kept");
  assert.equal(rows[3].customFee, DEFAULT_CUSTOM_PRINT_FEE, "a negative fee is not a discount");
  assert.equal(rows[4].customFee, undefined, "a blank row is asked for no fee");
});

test("normalizePrintTexts keeps a fee and a real zero", () => {
  assert.deepEqual(normalizePrintTexts([{ part: "Case", text: "Hi", customFee: 15 }]), [
    { part: "Case", text: "Hi", customFee: 15 },
  ]);
  assert.deepEqual(normalizePrintTexts([{ part: "Case", text: "Hi", customFee: 0 }]), [
    { part: "Case", text: "Hi", customFee: 0 },
  ]);
  assert.deepEqual(normalizePrintTexts([{ part: "Case", text: "Hi" }]), [{ part: "Case", text: "Hi" }]);
});

test("the goods total carries the print fees, and so does the grand total", () => {
  const q = {
    lines: [{ qty: 2, unitPrice: 100, printTexts: [{ part: "Case", text: "Hi", customFee: 15 }] }],
    packing: 50,
  };
  assert.equal(quoteCustomPrintTotal(q), 15);
  assert.equal(quoteDownPaymentBase(q), 215, "the fee is in the goods half, not with packing");
  assert.equal(quoteGrandTotal(q), 265);
});

test("the buyer's copy names the part and a peek at its words", () => {
  const long = "Happy birthday to the best sister in the whole wide world";
  const q = {
    lines: [{ qty: 1, unitPrice: 10, printTexts: [{ part: "Case", text: long, customFee: 15 }] }],
  };
  const group = quoteChargeLines(q).find((row) => row.label === "Custom print");
  assert.equal(group.kind, "feeGroup", "the renderer already draws a fee group");
  assert.equal(group.items.length, 1);
  assert.equal(group.items[0].amount, 15);
  assert.match(group.items[0].note, /^Case — Happy birthday/);
  assert.ok(group.items[0].note.length < 40, "the peek is short");
});
