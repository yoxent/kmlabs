import test from "node:test";
import assert from "node:assert/strict";
import {
  findLine,
  addQuoteLine,
  removeQuoteLine,
  applyLineProduct,
} from "../lib/domain-quote-lines.mjs";

function quote(lines) {
  return { id: "q1", lines: lines || [] };
}

test("addQuoteLine appends a seeded line", () => {
  const q = quote([]);
  const line = { id: "l1", name: "Case", qty: 1 };
  const result = addQuoteLine(q, line);
  assert.equal(result.ok, true);
  assert.equal(result.line, line);
  assert.equal(q.lines.length, 1);
  assert.equal(q.lines[0].id, "l1");
});

test("addQuoteLine refuses missing quote or line without id", () => {
  assert.equal(addQuoteLine(null, { id: "l1" }).ok, false);
  assert.equal(addQuoteLine(quote([]), null).reason, "missing-line");
  assert.equal(addQuoteLine(quote([]), { name: "x" }).reason, "missing-line");
  assert.equal(addQuoteLine(quote([]), { id: "" }).reason, "missing-line");
});

test("removeQuoteLine drops by id and leaves others", () => {
  const q = quote([
    { id: "l1", name: "A" },
    { id: "l2", name: "B" },
  ]);
  const result = removeQuoteLine(q, "l1");
  assert.equal(result.ok, true);
  assert.deepEqual(
    q.lines.map(function (l) {
      return l.id;
    }),
    ["l2"],
  );
});

test("removeQuoteLine missing id returns ok false", () => {
  const q = quote([{ id: "l1" }]);
  const result = removeQuoteLine(q, "nope");
  assert.equal(result.ok, false);
  assert.equal(result.reason, "missing");
  assert.equal(q.lines.length, 1);
});

test("applyLineProduct sets product fields and honour locked unitPrice", () => {
  const q = quote([]);
  const line = { id: "l1", unitPrice: 10, name: "Old" };
  const unlocked = applyLineProduct(q, line, {
    productId: "p1",
    name: "New",
    unitPrice: 42,
    production: "PLA 10g · 5min",
    materialIds: ["m1"],
    locked: false,
  });
  assert.equal(unlocked.ok, true);
  assert.equal(line.productId, "p1");
  assert.equal(line.name, "New");
  assert.equal(line.unitPrice, 42);
  assert.equal(line.production, "PLA 10g · 5min");
  assert.deepEqual(line.materialIds, ["m1"]);

  const lockedLine = { id: "l2", unitPrice: 99, name: "Keep" };
  applyLineProduct(q, lockedLine, {
    productId: "p2",
    name: "Other",
    unitPrice: 1,
    production: "x",
    materialIds: [],
    locked: true,
  });
  assert.equal(lockedLine.unitPrice, 99);
  assert.equal(lockedLine.name, "Other");
});

test("applyLineProduct clears colours, colour ways, print, and costSnapshot", () => {
  const q = quote([]);
  const line = {
    id: "l1",
    colors: [{ hex: "#000" }],
    colorways: [{ id: "cw1" }],
    printTexts: ["hello"],
    printText: "hello",
    costSnapshot: { total: 12 },
  };
  applyLineProduct(q, line, {
    productId: "p1",
    name: "Case",
    unitPrice: 5,
    production: "y",
    materialIds: ["m1"],
    locked: false,
  });
  assert.deepEqual(line.colors, []);
  assert.equal("colorways" in line, false);
  assert.deepEqual(line.printTexts, []);
  assert.equal("printText" in line, false);
  assert.equal("costSnapshot" in line, false);
});

test("applyLineProduct empty productId clears production and materialIds", () => {
  const q = quote([]);
  const line = {
    id: "l1",
    productId: "p1",
    production: "old",
    materialIds: ["m1"],
    colors: [{ hex: "#111" }],
    colorways: [{ id: "cw" }],
  };
  applyLineProduct(q, line, {
    productId: "",
    production: "ignored",
    materialIds: ["m2"],
    locked: false,
  });
  assert.equal(line.productId, "");
  assert.equal(line.production, "");
  assert.deepEqual(line.materialIds, []);
  assert.deepEqual(line.colors, []);
  assert.equal("colorways" in line, false);
});

test("applyLineProduct keeps discounts on product swap", () => {
  const q = quote([]);
  const line = {
    id: "l1",
    discount: 5,
    discountMode: "peso",
    discountScope: "piece",
    colors: [{ hex: "#000" }],
  };
  applyLineProduct(q, line, {
    productId: "p2",
    name: "Lid",
    unitPrice: 8,
    production: "z",
    materialIds: [],
    locked: false,
  });
  assert.equal(line.discount, 5);
  assert.equal(line.discountMode, "peso");
  assert.equal(line.discountScope, "piece");
});

test("findLine returns the matching line or null", () => {
  const q = quote([{ id: "l1" }, { id: "l2" }]);
  assert.equal(findLine(q, "l2").id, "l2");
  assert.equal(findLine(q, "nope"), null);
});
