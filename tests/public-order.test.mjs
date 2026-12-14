import test from "node:test";
import assert from "node:assert/strict";
import { buildPublicOrder } from "../lib/public-order.mjs";
import { materialRequirementsFor, missingPartLabels } from "../lib/shop-model.mjs";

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
    targetMarkupPct: 66.66666666666666,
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
  /* The grouped form the shop field takes: a bracket is not a digit either. */
  const grouped = order({ contact: "(0917) 000-0000" });
  assert.equal(grouped.ok, true);
  assert.equal(grouped.quote.contact, "09170000000");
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

test("order colors use the quotation part key, not the part name", () => {
  const built = order();
  assert.equal(built.ok, true);
  const line = built.quote.lines[0];
  const parts = materialRequirementsFor(shop.products[0]).map((req) => ({
    key: req.id,
    label: req.label,
  }));
  assert.deepEqual(line.colorways[0].colors.map((c) => c.part), ["m1", "m2"]);
  assert.deepEqual(line.colors.map((c) => c.part), ["m1", "m2"]);
  assert.equal(line.colorways[0].qty, 2);
  assert.deepEqual(missingPartLabels(line.colorways[0], parts), []);
});

test("order colors follow a material requirement id when the product has one", () => {
  const keyed = JSON.parse(JSON.stringify(shop));
  keyed.products[0].parts[0].name = "Case";
  keyed.products[0].parts[1].name = "Dome Text";
  keyed.products[0].materialRequirements = [
    { id: "req-case", label: "Case", materialId: "pla", grams: 5 },
    { id: "req-dome", label: "Dome Text", materialId: "pla", grams: 5 },
  ];
  const built = order({
    items: [{
      productId: "p1",
      qty: 20,
      colors: [
        { partId: "t1", colorId: "c1" },
        { partId: "t2", colorId: "c1" },
      ],
      printTexts: [{ partId: "t2", text: "KM" }],
    }],
  }, keyed);
  assert.equal(built.ok, true);
  const way = built.quote.lines[0].colorways[0];
  assert.equal(way.qty, 20);
  assert.deepEqual(way.colors.map((c) => c.part), ["req-case", "req-dome"]);
  assert.deepEqual(missingPartLabels(way, [
    { key: "req-case", label: "Case" },
    { key: "req-dome", label: "Dome Text" },
  ]), []);
  assert.deepEqual(built.quote.lines[0].printTexts, [{ part: "Dome Text", text: "KM" }]);
});

test("socials from the order are stored with their platforms", () => {
  const built = order({
    socials: [
      { platform: "Instagram", handle: "  kmlabs  " },
      { platform: "Threads", handle: "km" },
    ],
  });
  assert.equal(built.ok, true);
  assert.deepEqual(built.quote.socials, [
    { platform: "Instagram", handle: "kmlabs" },
    { platform: "Threads", handle: "km" },
  ]);
  assert.equal(built.quote.socialHandle, "kmlabs");
});

test("a missing social list stays one empty Facebook row", () => {
  const built = order();
  assert.deepEqual(built.quote.socials, [{ platform: "Facebook", handle: "" }]);
  assert.equal(built.quote.socialHandle, "");
});

test("an unknown social platform is refused", () => {
  const built = order({ socials: [{ platform: "TikTok", handle: "km" }] });
  assert.equal(built.ok, false);
  assert.match(built.message, /platform/);
});

/* A web order is the one quote nobody picks a basis for, so it must take the
   shop's newest slot rather than whatever the live figures happen to be. These
   assert the money, not just the wiring: a slot at 2000 a spool must price the
   order twice as high as one at 1000. */

const slotAt = (spoolPrice, products) => ({
  id: "rs" + spoolPrice,
  name: "Rates " + spoolPrice,
  at: "2026-11-18T00:00:00.000Z",
  inputs: {
    filaments: [{ id: "pla", name: "PLA", spoolPrice, netGrams: 1000 }],
    targetMarkupPct: 66.66666666666666,
    wastePct: 0,
    failurePct: 0,
  },
  products: products || [],
});

test("a public order is priced from the newest slot, not from live inputs", () => {
  const liveAt2000 = JSON.parse(JSON.stringify(shop));
  liveAt2000.inputs.filaments[0].spoolPrice = 2000;
  liveAt2000.rateSets = [slotAt(1000)];
  const built = order({}, liveAt2000);
  assert.equal(built.ok, true);
  assert.equal(built.quote.rateSetId, "rs1000", "the order names the slot it used");

  /* The same order against live inputs at 2000 must cost what a 1000 spool costs. */
  const control = order({}, shop);
  assert.equal(
    built.quote.lines[0].costSnapshot.unitCost.toFixed(4),
    control.quote.lines[0].costSnapshot.unitCost.toFixed(4),
    "the slot priced it, not the live spool price",
  );
});

test("a public order takes the newest slot when the shop has several", () => {
  const state = JSON.parse(JSON.stringify(shop));
  state.rateSets = [slotAt(1000), slotAt(2000)];
  const built = order({}, state);
  assert.equal(built.quote.rateSetId, "rs2000");
  const withFirst = order({}, Object.assign({}, state, { rateSets: [slotAt(1000)] }));
  assert.ok(
    built.quote.lines[0].costSnapshot.unitCost > withFirst.quote.lines[0].costSnapshot.unitCost,
    "the dearer slot prices the order higher",
  );
});

test("a public order with no slots is priced from live inputs and names none", () => {
  /* The honest exception: there is no slot to name, so the live figures price it
     and the quote says so by leaving the id empty. */
  const state = JSON.parse(JSON.stringify(shop));
  state.rateSets = [];
  const built = order({}, state);
  assert.equal(built.ok, true);
  assert.equal(built.quote.rateSetId, "");
  assert.ok(built.quote.lines[0].costSnapshot.unitCost > 0);
});
