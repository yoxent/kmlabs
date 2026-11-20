import test from "node:test";
import assert from "node:assert/strict";
import { buildPublicOrder } from "../lib/public-order.mjs";

const today = "2026-11-19";

const shop = {
  inputs: {
    filaments: [{
      id: "pla",
      name: "PLA",
      spoolPrice: 1000,
      netGrams: 1000,
      colors: [{ id: "c1", name: "Red", hex: "#ff0000", inStock: true }],
    }],
    targetMarginPct: 40,
    wastePct: 0,
    failurePct: 0,
  },
  products: [{
    id: "p1",
    name: "Flower",
    showInOrderForm: true,
    roundPrice: true,
    laborCost: 22,
    laborBasis: "per_unit",
    batchQuantity: 12,
    successfulQuantity: 12,
    parts: [
      { id: "t1", name: "Base", materialId: "pla", minutes: 10, grams: 5, isPrintText: false },
      { id: "t2", name: "Curve", materialId: "pla", minutes: 10, grams: 5, isPrintText: true },
    ],
    materialRequirements: [
      { id: "m1", label: "Base", materialId: "pla", grams: 5 },
      { id: "m2", label: "Curve", materialId: "pla", grams: 5 },
    ],
  }],
};

const validItem = {
  productId: "p1",
  qty: 2,
  colors: [
    { partId: "t1", colorId: "c1" },
    { partId: "t2", colorId: "c1" },
  ],
  printTexts: [{ partId: "t2", text: "KM" }],
  notes: "Gift wrap",
};

function order(overrides, shopState) {
  return buildPublicOrder(
    {
      name: "Ada",
      contact: "09170000000",
      address: "12 Rizal, Manila",
      neededBy: "2026-11-24",
      deliveryMode: "Courier",
      items: [validItem],
      ...overrides,
    },
    today,
    "qtest",
    "2026-11-19T07:00:00.000Z",
    shopState === undefined ? shop : shopState,
  );
}

test("a public order stores the needed date as the delivery date", () => {
  const built = order();
  assert.equal(built.ok, true);
  assert.equal(built.quote.buyer, "Ada");
  assert.equal(built.quote.contact, "09170000000");
  assert.equal(built.quote.address, "12 Rizal, Manila");
  assert.equal(built.quote.date, today);
  assert.equal(built.quote.deliveryDate, "2026-11-24");
  assert.equal(built.quote.orderStatus, "Pending");
  assert.equal(built.quote.number, "");
  assert.equal(built.quote.deliveryMode, "Courier");
  assert.equal(built.quote.lines.length, 1);
});

test("name, contact, address, and a real date are required", () => {
  assert.equal(order({ name: "  " }).ok, false);
  assert.equal(order({ contact: "" }).ok, false);
  assert.equal(order({ address: "\n" }).ok, false);
  assert.equal(order({ neededBy: "tomorrow" }).ok, false);
  assert.equal(order({ neededBy: "2026-02-31" }).ok, false);
  assert.match(order({ neededBy: "2026-11-18" }).message, /already passed/);
});

test("a name is letters, with spaces trimmed at both ends", () => {
  const built = order({ name: "  Ana-Maria Peña  " });
  assert.equal(built.ok, true);
  assert.equal(built.quote.buyer, "Ana-Maria Peña");
  assert.equal(order({ name: "O'Brien" }).ok, true);
  assert.match(order({ name: "Ada 2" }).message, /Numbers are not part of a name/);
  assert.match(order({ name: "---" }).message, /Numbers are not part of a name/);
});

test("repeated spaces in a name collapse to one", () => {
  assert.equal(order({ name: "John  Doe" }).quote.buyer, "John Doe");
  assert.equal(order({ name: "  John   Doe  " }).quote.buyer, "John Doe");
  assert.equal(order({ name: "J o h n Doe" }).quote.buyer, "J o h n Doe");
});

test("a contact number is 11 digits", () => {
  const spaced = order({ contact: "0917 000 0000" });
  assert.equal(spaced.ok, true);
  assert.equal(spaced.quote.contact, "09170000000");
  assert.match(order({ contact: "0917000000" }).message, /11-digit/);
  assert.match(order({ contact: "091700000000" }).message, /11-digit/);
  assert.match(order({ contact: "0917000000a" }).message, /11-digit/);
});

test("delivery mode is required and stored", () => {
  assert.equal(order({ deliveryMode: "" }).ok, false);
  const built = order({ deliveryMode: "Grab" });
  assert.equal(built.ok, true);
  assert.equal(built.quote.deliveryMode, "Grab");
  assert.equal(built.quote.lines[0].qty, 2);
  assert.equal(built.quote.lines[0].productId, "p1");
  assert.equal(built.quote.lines[0].notes, "Gift wrap");
  assert.ok(built.quote.lines[0].unitPrice > 0);
  assert.equal(built.quote.packing, 0);
  assert.equal(built.quote.shipping, 0);
  assert.deepEqual(built.quote.lines[0].printTexts, [{ part: "Curve", text: "KM" }]);
});

test("rejects hidden product and missing print text", () => {
  const hidden = order({
    items: [{ productId: "nope", qty: 1, colors: [], printTexts: [] }],
  });
  assert.equal(hidden.ok, false);
  const noPrint = order({
    items: [{
      productId: "p1",
      qty: 1,
      colors: [
        { partId: "t1", colorId: "c1" },
        { partId: "t2", colorId: "c1" },
      ],
      printTexts: [],
    }],
  });
  assert.equal(noPrint.ok, false);
});

test("rejects empty items", () => {
  assert.equal(order({ items: [] }).ok, false);
});
