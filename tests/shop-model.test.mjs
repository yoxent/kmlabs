import test from "node:test";
import assert from "node:assert/strict";
import {
  deriveRates,
  filamentsFromInputs,
  materialRequirementsFor,
  mergeSharedFilaments,
  normalizeMaterialRequirement,
  pieceCost,
  quoteGrandTotal,
  quoteChargeLines,
  migrateShopState,
  spoolPerGram,
  tabAfterSync,
  draftAfterAdopt,
} from "../lib/shop-model.mjs";

const ratesInput = {
  pricePerKg: 1000,
  wastePct: 0,
  failurePct: 10,
  watts: 0,
  kwh: 0,
  printerPrice: 0,
  lifeHours: 5000,
  maintPerHour: 0,
  laborRate: 60,
  targetMarginPct: 0,
  taxPct: 0,
  platformFeePct: 0,
  platformFixedFee: 0,
  promoPct: 0,
  wholesaleDiscountPct: 0,
};

test("one piece costs material, machine, labor, failure, and extras, with no packing", () => {
  const rates = deriveRates(ratesInput);
  const piece = pieceCost({
    parts: [{ grams: 10, minutes: 0 }],
    handsOnMin: 30,
    design: 5,
    hardware: 0,
    finishing: 0,
    other: 0,
  }, rates);
  assert.equal(rates.perGram, 1);
  assert.equal(rates.laborPerMinute, 1);
  assert.equal(piece.material, 10);
  assert.equal(piece.labor, 30);
  assert.equal(piece.failure, 4);
  assert.equal(piece.cost, 49);
  assert.equal(piece.unit, 49);
  assert.equal(piece.rounded, 50);
  assert.equal(piece.packaging, undefined);
  assert.equal(piece.shipping, undefined);
});

test("failure ignores extras", () => {
  const rates = deriveRates(ratesInput);
  const piece = pieceCost({
    parts: [{ grams: 0, minutes: 0 }],
    handsOnMin: 0,
    design: 80,
  }, rates);
  assert.equal(piece.failure, 0);
  assert.equal(piece.cost, 80);
});

test("the current filament price is one PLA spool of 1 kg", () => {
  const list = filamentsFromInputs({ pricePerKg: 1000 });
  assert.equal(list.length, 1);
  assert.equal(list[0].id, "pla");
  assert.equal(list[0].name, "PLA");
  assert.equal(list[0].spoolPrice, 1000);
  assert.equal(list[0].netGrams, 1000);
  assert.equal(spoolPerGram(list[0]), 1);
  const fromPrice = deriveRates(ratesInput);
  const fromSpool = deriveRates(Object.assign({}, ratesInput, { filaments: list }));
  assert.equal(fromSpool.perGram, fromPrice.perGram);
});

test("an older save cannot wipe a material library another machine stored", () => {
  const stored = { pricePerKg: 1000, filaments: [{ id: "pla", name: "PLA", spoolPrice: 1000, netGrams: 1000 }, { id: "petg", name: "PETG", spoolPrice: 1800, netGrams: 1000 }] };
  const kept = mergeSharedFilaments({ pricePerKg: 1000 }, stored);
  assert.equal(kept.filaments.length, 2);
  assert.equal(kept.filaments[1].name, "PETG");
  const replaced = mergeSharedFilaments({ filaments: [{ id: "pla", name: "PLA", spoolPrice: 900, netGrams: 1000 }] }, stored);
  assert.equal(replaced.filaments.length, 1);
  assert.equal(replaced.filaments[0].spoolPrice, 900);
});

test("the library keeps each material's own spool", () => {
  const list = filamentsFromInputs({
    filaments: [
      { id: "pla", name: "PLA", spoolPrice: 1000, netGrams: 1000 },
      { id: "petg", name: "PETG", spoolPrice: 1800, netGrams: 1000 },
    ],
  });
  assert.equal(list.length, 2);
  assert.equal(list[1].name, "PETG");
  assert.equal(spoolPerGram(list[1]), 1.8);
  const rates = deriveRates({ wastePct: 0, filaments: list });
  const piece = pieceCost({
    parts: [{ grams: 10, minutes: 0, materialId: "petg" }],
    handsOnMin: 0,
  }, rates);
  assert.equal(piece.material, 18);
});

test("each print is costed from its own material, and a missing material is PLA", () => {
  const rates = deriveRates(Object.assign({}, ratesInput, {
    filaments: [
      { id: "pla", name: "PLA", spoolPrice: 1000, netGrams: 1000 },
      { id: "petg", name: "PETG", spoolPrice: 3000, netGrams: 1000 },
    ],
  }));
  const piece = pieceCost({
    parts: [
      { grams: 10, minutes: 0, materialId: "pla" },
      { grams: 10, minutes: 0, materialId: "petg" },
      { grams: 4, minutes: 0 },
    ],
    handsOnMin: 0,
  }, rates);
  assert.equal(piece.material, 44);
  assert.equal(piece.grams, 24);
});

test("two material requirements use their own spools, and one print is timed once", () => {
  const rates = deriveRates(Object.assign({}, ratesInput, {
    filaments: [
      { id: "green", name: "Green PLA", spoolPrice: 1000, netGrams: 1000 },
      { id: "red", name: "Red PLA", spoolPrice: 1800, netGrams: 1000 },
    ],
  }));
  const piece = pieceCost({
    materialRequirements: [
      { id: "g", label: "Petals", grams: 5, materialId: "green" },
      { id: "r", label: "Center", grams: 11, materialId: "red" },
    ],
    parts: [{ name: "Flower", minutes: 60, grams: 999, materialId: "green" }],
    handsOnMin: 0,
  }, rates);
  assert.equal(piece.grams, 16);
  assert.equal(piece.material, 5 + 11 * 1.8);
  assert.equal(piece.minutes, 60);
});

test("shop waste applies to each material requirement from its own spool", () => {
  const rates = deriveRates(Object.assign({}, ratesInput, {
    wastePct: 10,
    filaments: [
      { id: "pla", name: "PLA", spoolPrice: 1000, netGrams: 1000 },
      { id: "petg", name: "PETG", spoolPrice: 2000, netGrams: 1000 },
    ],
  }));
  const piece = pieceCost({
    materialRequirements: [
      { grams: 10, materialId: "pla" },
      { grams: 10, materialId: "petg" },
    ],
    parts: [{ minutes: 0 }],
    handsOnMin: 0,
  }, rates);
  assert.equal(Math.round(piece.material * 100) / 100, 33);
});

test("a print row without a material list still supplies one requirement per row", () => {
  const reqs = materialRequirementsFor({
    parts: [{ id: "t1", name: "Case", grams: 11, minutes: 34, materialId: "petg" }],
  });
  assert.equal(reqs.length, 1);
  assert.equal(reqs[0].id, "t1");
  assert.equal(reqs[0].label, "Case");
  assert.equal(reqs[0].grams, 11);
  assert.equal(reqs[0].materialId, "petg");
  assert.equal(reqs[0].minutes, undefined);
});

test("an explicit empty material list does not revive grams stored on a print row", () => {
  const piece = pieceCost({
    materialRequirements: [],
    parts: [{ grams: 10, minutes: 30, materialId: "pla" }],
    handsOnMin: 0,
  }, deriveRates(ratesInput));
  assert.equal(piece.material, 0);
  assert.equal(piece.grams, 0);
  assert.equal(piece.minutes, 30);
});

test("an unknown material requirement uses the first spool", () => {
  const filaments = [
    { id: "pla", name: "PLA", spoolPrice: 1000, netGrams: 1000 },
    { id: "petg", name: "PETG", spoolPrice: 1800, netGrams: 1000 },
  ];
  const req = normalizeMaterialRequirement({ grams: 4, materialId: "gone", label: "Stem" }, filaments);
  assert.equal(req.materialId, "pla");
  assert.equal(req.label, "Stem");
  assert.equal(req.grams, 4);
});

test("a saved filament price becomes the PLA spool, and the spool replaces price per kg", () => {
  const list = filamentsFromInputs({ pricePerKg: 850 });
  assert.equal(list[0].name, "PLA");
  assert.equal(list[0].spoolPrice, 850);
  assert.equal(spoolPerGram(list[0]), 0.85);
  const rates = deriveRates(Object.assign({}, ratesInput, {
    pricePerKg: 1000,
    filaments: [{ name: "PLA", spoolPrice: 500, netGrams: 250 }],
  }));
  assert.equal(rates.perGram, 2);
});

test("waste and a higher filament price change the piece cost", () => {
  const plain = pieceCost(
    { parts: [{ grams: 100, minutes: 0 }], handsOnMin: 0 },
    deriveRates(ratesInput),
  );
  const wasted = pieceCost(
    { parts: [{ grams: 100, minutes: 0 }], handsOnMin: 0 },
    deriveRates(Object.assign({}, ratesInput, { wastePct: 10, pricePerKg: 2000 })),
  );
  assert.equal(plain.material, 100);
  assert.equal(Math.round(wasted.material * 100) / 100, 220);
});

test("a zero margin still rounds the suggested price up to the next 5", () => {
  const rates = deriveRates(Object.assign({}, ratesInput, { failurePct: 0 }));
  const piece = pieceCost({
    parts: [{ grams: 1, minutes: 0 }],
    handsOnMin: 0,
  }, rates);
  assert.equal(piece.cost, 1);
  assert.equal(piece.rounded, 5);
});

test("impossible pricing rates leave the suggested price blank", () => {
  const rates = deriveRates(Object.assign({}, ratesInput, {
    targetMarginPct: 70,
    taxPct: 20,
    platformFeePct: 10,
  }));
  assert.equal(rates.priceImpossible, true);
  const piece = pieceCost({ parts: [{ grams: 10, minutes: 0 }], handsOnMin: 0 }, rates);
  assert.equal(Number.isNaN(piece.rounded), true);
});

test("quote total adds packing and shipping once, and zero amounts add nothing", () => {
  const quote = {
    lines: [{ qty: 2, unitPrice: 100 }, { qty: 1, unitPrice: 50 }],
    packing: 20,
    shipping: 15,
  };
  assert.equal(quoteGrandTotal(quote), 285);
  assert.deepEqual(quoteChargeLines(quote), [
    { label: "Packing", amount: 20 },
    { label: "Shipping", amount: 15 },
  ]);
  assert.equal(quoteGrandTotal({ lines: quote.lines, packing: 0, shipping: 0 }), 250);
  assert.deepEqual(quoteChargeLines({ lines: quote.lines }), []);
});

test("blank and negative packing and shipping count as zero", () => {
  const quote = { lines: [{ qty: 1, unitPrice: 10 }], packing: "", shipping: -4 };
  assert.equal(quoteGrandTotal(quote), 10);
  assert.deepEqual(quoteChargeLines(quote), []);
});

test("version 1 with one unit keeps grams and copies calculator hands-on minutes", () => {
  const out = migrateShopState({
    version: 1,
    inputs: { handsOnMin: 12 },
    products: [{
      id: "p1",
      name: "Clip",
      status: "Done",
      units: 1,
      design: 3,
      parts: [{ id: "t1", name: "Body", grams: 8, minutes: 16 }],
    }],
  });
  assert.equal(out.version, 2);
  assert.equal(out.products[0].grams, undefined);
  assert.equal(out.products[0].parts[0].grams, 8);
  assert.equal(out.products[0].parts[0].minutes, 16);
  assert.equal(out.products[0].parts[0].materialId, "pla");
  assert.equal(out.products[0].design, 3);
  assert.equal(out.products[0].handsOnMin, 12);
  assert.equal(out.products[0].units, undefined);
});

test("version 1 with four units divides grams, minutes, extras, and hands-on by four", () => {
  const out = migrateShopState({
    inputs: { handsOnMin: 20 },
    products: [{
      id: "p2",
      units: 4,
      design: 4,
      hardware: 8,
      finishing: 0,
      other: 2,
      parts: [{ id: "t2", grams: 8, minutes: 12 }],
    }],
  });
  const p = out.products[0];
  assert.equal(p.parts[0].grams, 2);
  assert.equal(p.parts[0].minutes, 3);
  assert.equal(p.design, 1);
  assert.equal(p.hardware, 2);
  assert.equal(p.other, 0.5);
  assert.equal(p.handsOnMin, 5);
  assert.equal(p.units, undefined);
});

test("a second load of version 2 does not divide again", () => {
  const once = migrateShopState({
    version: 1,
    inputs: { handsOnMin: 20 },
    products: [{ id: "p3", units: 4, design: 4, parts: [{ grams: 8, minutes: 12 }] }],
  });
  const twice = migrateShopState({
    version: once.version,
    inputs: { handsOnMin: 20 },
    products: once.products.map(function (p) { return Object.assign({ units: 4 }, p); }),
  });
  assert.equal(twice.products[0].parts[0].grams, 2);
  assert.equal(twice.products[0].design, 1);
  assert.equal(twice.products[0].handsOnMin, 5);
});

test("a sync reply keeps an unsaved edit on the open quote", () => {
  const saved = { id: "q1", number: "00007", buyer: "Ana", lines: [] };
  const typed = { id: "q1", number: "00007", buyer: "Ana Cruz", lines: [] };
  const remote = { id: "q1", number: "00007", buyer: "Ana", lines: [] };
  const kept = draftAfterAdopt(typed, saved, remote);
  assert.equal(kept.buyer, "Ana Cruz");
  assert.equal(kept.number, "00007");

  const clean = draftAfterAdopt(saved, saved, { id: "q1", number: "00007", buyer: "Ana Reyes", lines: [] });
  assert.equal(clean.buyer, "Ana Reyes");

  const numbered = draftAfterAdopt(
    { id: "q2", number: "", buyer: "Bea", lines: [] },
    null,
    { id: "q2", number: "00008", buyer: "Bea", lines: [] },
  );
  assert.equal(numbered.buyer, "Bea");
  assert.equal(numbered.number, "00008");

  const unsaved = draftAfterAdopt({ id: "q3", number: "", buyer: "Cia", lines: [] }, null, null);
  assert.equal(unsaved.buyer, "Cia");
  assert.equal(draftAfterAdopt(null, null, remote), null);
});

test("a sync reply keeps the tab already open on this device", () => {
  const known = (id) => id === "products" || id === "quotation" || id === "customers";
  assert.equal(tabAfterSync("quotation", "products", known), "quotation");
  assert.equal(tabAfterSync("customers", "quotation", known), "customers");
  assert.equal(tabAfterSync("retired", "products", known), "products");
  assert.equal(tabAfterSync(undefined, "customers", known), "customers");
});

test("a fractional unit count rounds, and a missing hands-on value is 10", () => {
  const out = migrateShopState({
    products: [{ units: 2.6, parts: [{ grams: 13, minutes: 13 }] }],
  });
  assert.equal(out.products[0].parts[0].grams, 13 / 3);
  assert.equal(out.products[0].handsOnMin, 10 / 3);
});
