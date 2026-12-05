import test from "node:test";
import assert from "node:assert/strict";
import {
  parseLineQtyField,
  setLineQty,
  settleLineQty,
  lineDiscountFieldValue,
  setLineDiscount,
  setLineDiscountMode,
  setLineDiscountScope,
  setLinePrintText,
  setLineNotes,
} from "../lib/domain-line-fields.mjs";

function line(extra) {
  return Object.assign({ id: "l1", qty: 1, unitPrice: 100 }, extra || {});
}

test("a quantity field is a whole number of one or more, or nothing yet", () => {
  assert.equal(parseLineQtyField("3"), 3);
  assert.equal(parseLineQtyField(" 12 "), 12);
  assert.equal(parseLineQtyField("0"), null);
  assert.equal(parseLineQtyField(""), null);
  assert.equal(parseLineQtyField("2.5"), null);
  assert.equal(parseLineQtyField("-4"), null);
  assert.equal(parseLineQtyField("abc"), null);
  assert.equal(parseLineQtyField(null), null);
});

test("setLineQty writes a typed quantity and leaves it alone mid-edit", () => {
  const l = line({ qty: 2 });
  assert.deepEqual(setLineQty(l, "5"), { ok: true, qty: 5 });
  assert.equal(l.qty, 5);
  const before = l.qty;
  const mid = setLineQty(l, "");
  assert.equal(mid.ok, false);
  assert.equal(mid.reason, "mid-edit");
  assert.equal(l.qty, before, "an empty box does not clear the quantity");
  assert.equal(setLineQty(l, "5").reason, "unchanged");
  assert.equal(setLineQty(null, "5").reason, "missing-line");
});

test("settleLineQty turns a blank box into one and trims colour ways", () => {
  const l = line({
    qty: 1,
    colorways: [
      { id: "w1", qty: 3, colors: [] },
      { id: "w2", qty: 3, colors: [] },
    ],
    qtyOverflow: { wayId: "w2", wanted: 5, allowed: 3, total: 6 },
  });
  const result = settleLineQty(l, "4");
  assert.deepEqual(result, { ok: true, qty: 4 });
  assert.equal(l.qty, 4);
  assert.equal(l.colorways[0].qty + l.colorways[1].qty, 4, "ways still add up to the quantity");
  assert.equal(l.qtyOverflow, undefined, "the allocation notice is cleared by a settled quantity");
});

test("settleLineQty increase does not auto-fill the last color set", () => {
  const l = line({
    qty: 3,
    colorways: [
      { id: "w1", qty: 1, colors: [] },
      { id: "w2", qty: 2, colors: [] },
    ],
  });
  settleLineQty(l, "4");
  assert.equal(l.qty, 4);
  assert.equal(l.colorways[0].qty, 1);
  assert.equal(l.colorways[1].qty, 2, "raising line qty leaves the short for the shop to assign");
});

test("settleLineQty gives a blank or zero box one piece", () => {
  const blank = line({ qty: 9 });
  assert.equal(settleLineQty(blank, "").qty, 1);
  assert.equal(blank.qty, 1);
  const zero = line({ qty: 9 });
  assert.equal(settleLineQty(zero, "0").qty, 1);
  assert.equal(zero.qty, 1);
});

test("the discount box reads back in the unit the line chose", () => {
  assert.equal(lineDiscountFieldValue(line({ discountPct: 12.5 })), 12.5);
  assert.equal(lineDiscountFieldValue(line({ discountMode: "amount", discountAmount: 40 })), 40);
  assert.equal(lineDiscountFieldValue(line({ discountPct: 150 })), 100);
  assert.equal(lineDiscountFieldValue(line({ discountPct: -3 })), 0);
  assert.equal(lineDiscountFieldValue(line({ discountMode: "amount", discountAmount: -5 })), 0);
});

test("setLineDiscount writes the unit the line is in, clamped", () => {
  const pct = line({ discountMode: "pct", discountPct: 0 });
  assert.deepEqual(setLineDiscount(pct, "12.55"), { ok: true, mode: "pct", value: 12.6 });
  assert.equal(pct.discountPct, 12.6);
  const amount = line({ discountMode: "amount", discountAmount: 0 });
  assert.deepEqual(setLineDiscount(amount, "40.129"), { ok: true, mode: "amount", value: 40.13 });
  assert.equal(amount.discountAmount, 40.13);
  const over = line({ discountMode: "amount" });
  setLineDiscount(over, "9999");
  assert.equal(over.discountAmount, 9999, "a flat amount is not capped by the line — the total floors at zero");
  assert.equal(setLineDiscount(null, "5").reason, "missing-line");
});

test("setLineDiscountMode carries the money across and lands per piece", () => {
  const l = line({ qty: 4, unitPrice: 100, discountMode: "pct", discountPct: 10 });
  const result = setLineDiscountMode(l, "amount");
  assert.equal(result.ok, true);
  assert.equal(result.mode, "amount");
  assert.equal(l.discountMode, "amount");
  assert.equal(l.discountScope, "piece");
  assert.equal(l.discountAmount, 10);
  assert.equal(result.value, 10);
  assert.equal(l.unitPrice, 100, "the stored unit price is never rewritten");
});

test("setLineDiscountMode returns to percent with the same money off", () => {
  const l = line({ qty: 2, unitPrice: 189, discountMode: "amount", discountAmount: 40 });
  setLineDiscountMode(l, "pct");
  assert.equal(l.discountMode, "pct");
  /* ₱40 off each of 2 pieces is ₱80 of a ₱378 line. */
  assert.equal(l.discountPct, 21.2);
  assert.equal(l.discountAmount, 0);
});

test("setLineDiscountScope keeps the digits and changes only what they apply to", () => {
  const l = line({ discountMode: "amount", discountAmount: 40 });
  assert.deepEqual(setLineDiscountScope(l, "total"), { ok: true, scope: "total" });
  assert.equal(l.discountScope, "total");
  assert.equal(l.discountAmount, 40);
  setLineDiscountScope(l, "nonsense");
  assert.equal(l.discountScope, "piece", "anything but total is per piece");
  assert.equal(setLineDiscountScope(null, "total").ok, false);
});

test("print text is one entry per part and a blank box drops its entry", () => {
  const l = line({ printTexts: [{ part: "Body", text: "A" }, { part: "Lid", text: "B" }] });
  setLinePrintText(l, "Body", "Ana");
  assert.deepEqual(l.printTexts, [{ part: "Body", text: "Ana" }, { part: "Lid", text: "B" }]);
  setLinePrintText(l, "Lid", "   ");
  assert.deepEqual(l.printTexts, [{ part: "Body", text: "Ana" }], "a cleared box leaves no empty row");
  setLinePrintText(l, "Lid", "Ben");
  assert.deepEqual(l.printTexts, [{ part: "Body", text: "Ana" }, { part: "Lid", text: "Ben" }]);
});

test("print text replaces the legacy single string so it is never read twice", () => {
  const l = line({ printText: "Old words" });
  setLinePrintText(l, "Body", "New words");
  assert.equal(l.printText, undefined);
  assert.deepEqual(l.printTexts, [{ part: "Body", text: "New words" }]);
});

test("a blank print box on an empty line leaves nothing behind", () => {
  const l = line();
  setLinePrintText(l, "Body", "");
  assert.deepEqual(l.printTexts, []);
  assert.equal(setLinePrintText(null, "Body", "x").reason, "missing-line");
});

test("the line note is a plain string, cleared by an empty box", () => {
  const l = line();
  assert.deepEqual(setLineNotes(l, "Rush for Friday"), { ok: true, notes: "Rush for Friday" });
  assert.equal(l.notes, "Rush for Friday");
  setLineNotes(l, "");
  assert.equal(l.notes, "");
  assert.equal(setLineNotes(null, "x").reason, "missing-line");
});
