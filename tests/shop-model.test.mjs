import test from "node:test";
import assert from "node:assert/strict";
import {
  deriveRates,
  filamentsFromInputs,
  materialRequirementsFor,
  measurementBasis,
  mergeSharedFilaments,
  mergeSharedPrinters,
  normalizeMaterialRequirement,
  printerPerHour,
  printersFromInputs,
  resolvePrinterId,
  pieceCost,
  quoteGrandTotal,
  quoteLineTotal,
  quoteChargeLines,
  migrateShopState,
  spoolPerGram,
  tabAfterSync,
  draftAfterAdopt,
  lowestFreeQuoteNumber,
  mergeQuoteRecords,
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
  assert.equal(piece.packaging, 0);
  assert.equal(piece.shipping, undefined);
});

test("packaging wraps one piece and stays out of the failure allowance", () => {
  const rates = deriveRates(ratesInput);
  const piece = pieceCost({
    parts: [{ grams: 10, minutes: 0 }],
    handsOnMin: 0,
    packaging: 7,
  }, rates);
  assert.equal(piece.material, 10);
  assert.equal(piece.failure, 1);
  assert.equal(piece.packaging, 7);
  assert.equal(piece.cost, 18);
});

test("named other costs add per piece and stay out of the failure allowance", () => {
  const rates = deriveRates(ratesInput);
  const piece = pieceCost({
    parts: [{ grams: 10, minutes: 0 }],
    handsOnMin: 0,
    other: 9,
    otherCosts: [
      { name: "Sticker", amount: 4 },
      { name: "", amount: 1 },
    ],
  }, rates);
  assert.equal(piece.material, 10);
  assert.equal(piece.failure, 1);
  assert.equal(piece.other, 5);
  assert.equal(piece.cost, 16);
  assert.deepEqual(piece.otherLines, [
    { name: "Sticker", amount: 4 },
    { name: "", amount: 1 },
  ]);
});

test("a saved other amount still counts when the product has no named lines", () => {
  const rates = deriveRates(ratesInput);
  const piece = pieceCost({
    parts: [{ grams: 0, minutes: 0 }],
    handsOnMin: 0,
    other: 9,
  }, rates);
  assert.equal(piece.other, 9);
  assert.equal(piece.cost, 9);
  assert.equal(piece.failure, 0);
  assert.deepEqual(piece.otherLines, [{ name: "", amount: 9 }]);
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
    batchQuantity: 1,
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
    batchQuantity: 1,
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

test("slicer grams for the batch are not increased by the waste allowance", () => {
  const rates = deriveRates(Object.assign({}, ratesInput, {
    wastePct: 10,
    filaments: [{ id: "pla", name: "PLA", spoolPrice: 1000, netGrams: 1000 }],
  }));
  const estimate = pieceCost({
    batchQuantity: 1,
    materialRequirements: [{ grams: 100, materialId: "pla", measurementBasis: "per_unit" }],
    handsOnMin: 0,
  }, rates);
  const slicer = pieceCost({
    batchQuantity: 4,
    materialRequirements: [{ grams: 100, materialId: "pla", measurementBasis: "per_batch" }],
    handsOnMin: 0,
  }, rates);
  assert.equal(Math.round(estimate.material * 100) / 100, 110);
  assert.equal(slicer.grams, 100);
  assert.equal(Math.round(slicer.batchMaterial * 100) / 100, 100);
  assert.equal(Math.round(slicer.material * 100) / 100, 25);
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
    batchQuantity: 1,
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
  assert.equal(req.measurementBasis, "per_unit");
});

test("a batch of per-piece figures scales the run and leaves the piece cost unchanged", () => {
  const rates = deriveRates(ratesInput);
  const one = pieceCost({
    parts: [{ grams: 10, minutes: 60 }],
    handsOnMin: 30,
    design: 5,
  }, rates);
  const batch = pieceCost({
    batchQuantity: 4,
    parts: [{ grams: 10, minutes: 60 }],
    handsOnMin: 30,
    design: 5,
  }, rates);
  assert.equal(batch.successfulQuantity, 4);
  assert.equal(batch.grams, 40);
  assert.equal(batch.minutes, 240);
  assert.equal(batch.material, one.material);
  assert.equal(batch.machine, one.machine);
  assert.equal(batch.labor, one.labor);
  assert.equal(batch.cost, one.cost);
  assert.equal(batch.batchCost, one.cost * 4);
});

test("a labor cost per piece scales with the batch and a batch cost does not", () => {
  const rates = deriveRates(Object.assign({}, ratesInput, { failurePct: 0 }));
  const perPiece = pieceCost({
    batchQuantity: 4,
    parts: [{ grams: 0, minutes: 0 }],
    laborCost: 10,
    laborBasis: "per_unit",
  }, rates);
  assert.equal(perPiece.labor, 10);
  assert.equal(perPiece.batchLabor, 40);
  const perBatch = pieceCost({
    batchQuantity: 4,
    parts: [{ grams: 0, minutes: 0 }],
    laborCost: 40,
    laborBasis: "per_batch",
  }, rates);
  assert.equal(perBatch.labor, 10);
  assert.equal(perBatch.batchLabor, 40);
});

test("a short batch shares per-piece labor across the pieces that succeeded", () => {
  const rates = deriveRates(Object.assign({}, ratesInput, { failurePct: 0 }));
  const piece = pieceCost({
    batchQuantity: 4,
    successfulQuantity: 2,
    parts: [{ grams: 0, minutes: 0 }],
    laborCost: 10,
    laborBasis: "per_unit",
  }, rates);
  assert.equal(piece.batchLabor, 40);
  assert.equal(piece.labor, 20);
});

test("a stored labor cost replaces hands-on minutes", () => {
  const rates = deriveRates(ratesInput);
  const piece = pieceCost({
    parts: [{ grams: 0, minutes: 0 }],
    handsOnMin: 30,
    laborCost: 5,
    laborBasis: "per_unit",
  }, rates);
  assert.equal(piece.labor, 5);
});

test("a saved machine with no printer list is one printer at the same hourly rate", () => {
  const src = {
    watts: 150,
    kwh: 16,
    printerPrice: 50000,
    lifeHours: 5000,
    maintPerHour: 2,
    wastePct: 0,
    pricePerKg: 1000,
  };
  const printers = printersFromInputs(src);
  const hour = 150 / 1000 * 16 + 50000 / 5000 + 2;
  assert.equal(printers.length, 1);
  assert.equal(printers[0].id, "printer");
  assert.equal(printers[0].name, "Printer");
  assert.equal(printerPerHour(printers[0], 16), hour);
  assert.equal(deriveRates(src).perHour, hour);
  const piece = pieceCost({
    batchQuantity: 1,
    successfulQuantity: 1,
    parts: [{ minutes: 60, durationBasis: "per_batch" }],
    laborCost: 0,
    materialRequirements: [],
  }, deriveRates(src));
  assert.equal(piece.machine, hour);
});

test("each product uses the printer it names", () => {
  const src = {
    watts: 0,
    kwh: 10,
    printerPrice: 0,
    lifeHours: 5000,
    maintPerHour: 0,
    wastePct: 0,
    failurePct: 0,
    pricePerKg: 1000,
    laborRate: 0,
    printers: [
      { id: "printer", name: "Shop", watts: 0, purchasePrice: 0, lifeHours: 5000, maintPerHour: 0 },
      { id: "fast", name: "Fast", watts: 2000, purchasePrice: 6000, lifeHours: 3000, maintPerHour: 1 },
    ],
  };
  const rates = deriveRates(src);
  const product = {
    batchQuantity: 1,
    successfulQuantity: 1,
    printerId: "fast",
    parts: [{ minutes: 60, durationBasis: "per_batch" }],
    laborCost: 0,
    materialRequirements: [],
  };
  const named = pieceCost(product, rates);
  assert.equal(named.batchMachine, 23);
  assert.equal(named.machine, 23);
  assert.equal(pieceCost({ ...product, printerId: undefined }, rates).machine, 0);
  assert.equal(pieceCost({ ...product, printerId: "gone" }, rates).machine, 0);
  assert.equal(rates.perHour, 0);
});

test("a product with no printer uses the original printer when it is still in the list", () => {
  const list = [
    { id: "fast", perHour: 9 },
    { id: "printer", perHour: 4 },
  ];
  assert.equal(resolvePrinterId("", list), "printer");
  assert.equal(resolvePrinterId("gone", list), "printer");
  assert.equal(resolvePrinterId("fast", list), "fast");
  assert.equal(resolvePrinterId("gone", [{ id: "fast", perHour: 9 }]), "fast");
});

test("a printer life below one hour is treated as one hour", () => {
  const printers = printersFromInputs({
    printers: [{ id: "printer", name: "Printer", watts: 0, purchasePrice: 100, lifeHours: 0, maintPerHour: 0 }],
  });
  assert.equal(printers[0].lifeHours, 1);
  assert.equal(printerPerHour(printers[0], 0), 100);
});

test("an older save cannot wipe printers another machine stored", () => {
  const stored = {
    printers: [{ id: "fast", name: "Fast", watts: 200, purchasePrice: 1, lifeHours: 10, maintPerHour: 0 }],
  };
  const kept = mergeSharedPrinters({ watts: 150 }, stored);
  assert.equal(kept.printers[0].id, "fast");
  const replaced = mergeSharedPrinters({
    printers: [{ id: "printer", name: "Printer", watts: 1, purchasePrice: 0, lifeHours: 1, maintPerHour: 0 }],
  }, stored);
  assert.equal(replaced.printers[0].id, "printer");
  assert.equal(replaced.printers.length, 1);
});

test("slicer time for the whole batch is not multiplied by the quantity", () => {
  const rates = deriveRates(Object.assign({}, ratesInput, {
    failurePct: 0,
    laborRate: 0,
    printerPrice: 6000,
  }));
  const piece = pieceCost({
    batchQuantity: 4,
    materialRequirements: [
      { grams: 5, materialId: "pla", measurementBasis: "per_unit" },
      { grams: 11, materialId: "pla", measurementBasis: "per_unit" },
    ],
    parts: [{ minutes: 300, durationBasis: "per_batch" }],
    handsOnMin: 0,
  }, rates);
  assert.equal(piece.grams, 64);
  assert.equal(piece.minutes, 300);
  assert.equal(piece.material, 16);
  assert.equal(piece.batchMachine, 6);
  assert.equal(piece.machine, 1.5);
});

test("a short batch divides the run across the pieces that succeeded", () => {
  const rates = deriveRates(Object.assign({}, ratesInput, { failurePct: 50, laborRate: 0 }));
  const piece = pieceCost({
    batchQuantity: 4,
    successfulQuantity: 3,
    parts: [{ grams: 10, minutes: 0 }],
    handsOnMin: 0,
    design: 2,
  }, rates);
  assert.equal(piece.batchMaterial, 40);
  assert.equal(piece.batchFailure, 0);
  assert.equal(Math.round(piece.material * 100) / 100, Math.round(40 / 3 * 100) / 100);
  assert.equal(Math.round(piece.cost * 100) / 100, Math.round((40 / 3 + 2) * 100) / 100);
});

test("a batch with no successful pieces is a total loss and is not divided", () => {
  const rates = deriveRates(ratesInput);
  const piece = pieceCost({
    batchQuantity: 4,
    successfulQuantity: 0,
    parts: [{ grams: 10, minutes: 0 }],
    handsOnMin: 0,
    design: 5,
  }, rates);
  assert.equal(piece.totalLoss, true);
  assert.equal(piece.batchCost, 40);
  assert.equal(Number.isNaN(piece.cost), true);
  assert.equal(Number.isNaN(piece.rounded), true);
  assert.equal(measurementBasis({ durationBasis: "per_batch" }), "per_batch");
});

test("a product with no batch quantity plans 12 pieces and keeps the piece cost", () => {
  const rates = deriveRates(ratesInput);
  const batch = pieceCost({
    parts: [{ grams: 10, minutes: 0 }],
    handsOnMin: 0,
  }, rates);
  const one = pieceCost({
    batchQuantity: 1,
    parts: [{ grams: 10, minutes: 0 }],
    handsOnMin: 0,
  }, rates);
  assert.equal(batch.batchQuantity, 12);
  assert.equal(batch.successfulQuantity, 12);
  assert.equal(batch.grams, 120);
  assert.equal(batch.material, one.material);
  assert.equal(batch.cost, one.cost);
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

test("a line discount comes off that line total and leaves the unit price alone", () => {
  const quote = {
    lines: [
      { qty: 2, unitPrice: 100, discountPct: 10 },
      { qty: 1, unitPrice: 50 },
    ],
    packing: 20,
    shipping: 15,
  };
  assert.equal(quote.lines[0].unitPrice, 100);
  assert.equal(quoteLineTotal(quote.lines[0]), 180);
  assert.equal(quoteLineTotal(quote.lines[1]), 50);
  assert.equal(quoteGrandTotal(quote), 265);
});

test("a line discount stays between nothing off and the whole line", () => {
  assert.equal(quoteLineTotal({ qty: 1, unitPrice: 80, discountPct: 100 }), 0);
  assert.equal(quoteLineTotal({ qty: 1, unitPrice: 80, discountPct: 150 }), 0);
  assert.equal(quoteLineTotal({ qty: 1, unitPrice: 80, discountPct: -5 }), 80);
  assert.equal(quoteLineTotal({ qty: 4, unitPrice: 25, discountPct: 12.5 }), 87.5);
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
  assert.equal(out.version, 3);
  assert.equal(out.products[0].batchQuantity, 12);
  assert.equal(out.products[0].successfulQuantity, 12);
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

test("the old batch of 1 becomes 12 once, and a later choice of 1 stays", () => {
  const once = migrateShopState({
    version: 2,
    products: [{ id: "p", batchQuantity: 1, successfulQuantity: 1, parts: [{ grams: 5 }] }],
  });
  assert.equal(once.version, 3);
  assert.equal(once.products[0].batchQuantity, 12);
  assert.equal(once.products[0].successfulQuantity, 12);
  assert.equal(once.products[0].parts[0].grams, 5);
  const chosen = migrateShopState({
    version: 3,
    products: [{ id: "p", batchQuantity: 1, successfulQuantity: 1 }],
  });
  assert.equal(chosen.products[0].batchQuantity, 1);
  assert.equal(chosen.products[0].successfulQuantity, 1);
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

test("the next quote number fills the lowest gap", () => {
  assert.equal(lowestFreeQuoteNumber([]), 1);
  assert.equal(lowestFreeQuoteNumber([1, 7]), 2);
  assert.equal(lowestFreeQuoteNumber([1, 2, 3]), 4);
  assert.equal(lowestFreeQuoteNumber([0, 2]), 1);
});

test("a completed order stays unless the write names it and leaves it out", () => {
  const done = { id: "c1", buyer: "Ada", orderStatus: "Quote Sent", payStatus: "Fully Paid", deliveryStatus: "Delivered" };
  const open = { id: "o1", buyer: "Bea", orderStatus: "Pending", payStatus: "Pending", deliveryStatus: "Pending" };
  const ids = (rows) => rows.map((q) => q.id).sort();

  assert.deepEqual(ids(mergeQuoteRecords([done, open], [open], [])), ["c1", "o1"]);
  assert.deepEqual(ids(mergeQuoteRecords([done, open], [open], ["c1"])), ["o1"]);
  assert.deepEqual(ids(mergeQuoteRecords([open], [], [])), []);

  const unlocked = { ...done, payStatus: "Pending" };
  assert.equal(mergeQuoteRecords([done], [unlocked], []).find((q) => q.id === "c1").payStatus, "Fully Paid");
  assert.equal(mergeQuoteRecords([done], [unlocked], ["c1"]).find((q) => q.id === "c1").payStatus, "Fully Paid");
  assert.equal(mergeQuoteRecords([done], [], ["c1"]).length, 0);
});

test("a fractional unit count rounds, and a missing hands-on value is 10", () => {
  const out = migrateShopState({
    products: [{ units: 2.6, parts: [{ grams: 13, minutes: 13 }] }],
  });
  assert.equal(out.products[0].parts[0].grams, 13 / 3);
  assert.equal(out.products[0].handsOnMin, 10 / 3);
});
