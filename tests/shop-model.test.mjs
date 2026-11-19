import test from "node:test";
import assert from "node:assert/strict";
import {
  deriveRates,
  filamentsFromInputs,
  materialRequirementsFor,
  measurementBasis,
  mergeSharedFilaments,
  mergeSharedInputs,
  mergeSharedPrinters,
  normalizeHex,
  normalizeColor,
  normalizeColorList,
  hexToRgb,
  rgbToHex,
  rgbToHsl,
  hslToRgb,
  colorNameFor,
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
  syncFailure,
  DEFAULT_ASSEMBLY_MIN,
  assemblyMinutesOf,
  assemblyBasisOf,
  assemblyMinutesPerPiece,
  printMinutesPerPiece,
  productionMinutesPerPiece,
  parseDurationText,
  lineProductionMinutes,
  quoteProductionMinutes,
  addDaysIso,
  daysBetweenIso,
  isIsoDate,
  normalizeProductionEntries,
  quoteScheduledMinutes,
  quoteHasSchedule,
  PRODUCTION_STATUSES,
  normalizeProductionStatus,
  productionStatusOf,
  productionIsOpen,
  latestStartTone,
  DEFAULT_SOON_DAYS,
  scheduleMinutesByDate,
  latestStartFor,
  productionDateAllowed,
  mergeSharedAssembly,
  productionDayFull,
  dayMinutesLeft,
  pullIsSafe,
  mergeProducts,
  mergeTombstones,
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

/* The failure this guards: a machine on an older build saves one quote, and its
   payload has no key for a setting added since. Writing that verbatim erased
   the setting for every machine, which silently changed which days read as full
   and when jobs had to start. */
test("an older save cannot wipe a shop setting it has never heard of", () => {
  const stored = { wastePct: 5, capacityHoursPerDay: 10, productionSoonDays: 2 };
  const olderPage = { wastePct: 5 };

  const merged = mergeSharedInputs(olderPage, stored);
  assert.equal(merged.capacityHoursPerDay, 10);
  assert.equal(merged.productionSoonDays, 2);
  assert.equal(merged.wastePct, 5);
});

test("a setting the page does send always wins, including a deliberate zero", () => {
  const stored = { capacityHoursPerDay: 10, productionSoonDays: 2 };
  const merged = mergeSharedInputs({ capacityHoursPerDay: 6, productionSoonDays: 0 }, stored);
  assert.equal(merged.capacityHoursPerDay, 6);
  /* Zero turns the heads-up off, so it must not be mistaken for "absent". */
  assert.equal(merged.productionSoonDays, 0);
});

test("the lists keep their own rules and are not copied as plain values", () => {
  const stored = {
    filaments: [{ id: "pla", name: "PLA", spoolPrice: 1000, netGrams: 1000 }],
    printers: [{ id: "fast", name: "Fast", watts: 200, purchasePrice: 1, lifeHours: 10, maintPerHour: 0 }],
  };
  /* The scalar merge leaves both lists alone, so the list merges still decide. */
  const merged = mergeSharedInputs({}, stored);
  assert.equal(merged.filaments, undefined);
  assert.equal(merged.printers, undefined);
});

test("a missing record on either side is not an error", () => {
  assert.deepEqual(mergeSharedInputs(undefined, { capacityHoursPerDay: 10 }), { capacityHoursPerDay: 10 });
  assert.deepEqual(mergeSharedInputs({ wastePct: 5 }, undefined), { wastePct: 5 });
  assert.deepEqual(mergeSharedInputs(null, null), {});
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
  assert.equal(out.version, 4);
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
  assert.equal(once.version, 4);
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

/* A save is not "sent" until the server accepts it. The debounced push clears
   its queue before the request leaves, so a failure that is not put back is a
   silent data loss. These pin the verdict that decides whether to put it back. */

test("an ended session keeps the pending write and asks for an unlock", () => {
  const v = syncFailure(401, true);
  assert.equal(v.keepsWrite, true);
  assert.equal(v.needsUnlock, true);
  assert.match(v.message, /unlock/i);
});

test("a rejected code is an unlock, not a network problem", () => {
  /* 403 is the same decision for the user, so it must not fall through to the
     generic "could not be reached" wording. */
  assert.equal(syncFailure(403, false).needsUnlock, true);
});

test("a busy server keeps the write without asking for the code again", () => {
  const v = syncFailure(429, true);
  assert.equal(v.keepsWrite, true);
  assert.equal(v.needsUnlock, false);
});

test("being offline keeps the write, because it is still the user's", () => {
  const v = syncFailure(0, true);
  assert.equal(v.keepsWrite, true);
  assert.equal(v.needsUnlock, false);
  assert.match(v.message, /kept on this device/i);
});

test("a server error keeps the write too", () => {
  const v = syncFailure(500, true);
  assert.equal(v.keepsWrite, true);
  assert.equal(v.needsUnlock, false);
});

test("no message claims the code is wrong", () => {
  /* Before sessions exist a 401 means the stored code was rejected; after them
     it means the session expired. The wording must be true in both, so it must
     not assert either cause. */
  for (const status of [401, 403, 429, 500, 0]) {
    const msg = syncFailure(status, true).message;
    assert.ok(!/wrong code/i.test(msg), `${status}: ${msg}`);
    assert.ok(msg.length > 0);
  }
});

/* ---------------- production time ---------------- */

test("a part with no assembly minutes starts at zero", () => {
  /* Most parts need no hand work, so the offset must not add time by itself. */
  assert.equal(DEFAULT_ASSEMBLY_MIN, 0);
  assert.equal(assemblyMinutesOf({ minutes: 40 }), 0);
  assert.equal(assemblyMinutesOf({ assemblyMin: "" }), 0);
  assert.equal(assemblyMinutesOf(null), 0);
});

test("assembly minutes someone typed are kept", () => {
  assert.equal(assemblyMinutesOf({ assemblyMin: 0 }), 0);
  assert.equal(assemblyMinutesOf({ assemblyMin: 5 }), 5);
  assert.equal(assemblyMinutesOf({ assemblyMin: 12.5 }), 12.5);
});

test("assembly basis falls back to per piece", () => {
  assert.equal(assemblyBasisOf({}), "per_unit");
  assert.equal(assemblyBasisOf({ assemblyBasis: "per_batch" }), "per_batch");
  assert.equal(assemblyBasisOf({ assemblyBasis: "nonsense" }), "per_unit");
});

test("per piece assembly is one piece's time, per batch is shared by the batch", () => {
  const perPiece = { batchQuantity: 4, successfulQuantity: 4, parts: [{ minutes: 10, assemblyMin: 5 }] };
  assert.equal(assemblyMinutesPerPiece(perPiece), 5);
  assert.equal(printMinutesPerPiece(perPiece), 10);
  assert.equal(productionMinutesPerPiece(perPiece), 15);

  const perBatch = { batchQuantity: 4, successfulQuantity: 4, parts: [{ minutes: 10, assemblyMin: 8, assemblyBasis: "per_batch" }] };
  assert.equal(assemblyMinutesPerPiece(perBatch), 2);
  assert.equal(productionMinutesPerPiece(perBatch), 12);
});

test("a short batch puts the whole run's time on the pieces that sold", () => {
  /* Two of four succeeded: the two sellable pieces carry the run. */
  const product = { batchQuantity: 4, successfulQuantity: 2, parts: [{ minutes: 8, durationBasis: "per_batch", assemblyMin: 8, assemblyBasis: "per_batch" }] };
  assert.equal(printMinutesPerPiece(product), 4);
  assert.equal(assemblyMinutesPerPiece(product), 4);
});

test("print time never includes assembly, so the machine rate is untouched", () => {
  const product = { batchQuantity: 1, successfulQuantity: 1, parts: [{ minutes: 60, assemblyMin: 30 }] };
  assert.equal(printMinutesPerPiece(product), 60);
  assert.equal(productionMinutesPerPiece(product), 90);
});

test("a duration written on a quote line is read back", () => {
  assert.equal(parseDurationText("PLA 21g · 2 h 56min"), 176);
  assert.equal(parseDurationText("PLA 6g · 12min"), 12);
  assert.equal(parseDurationText("1 d 2 h"), 1560);
  assert.equal(parseDurationText("no time here"), 0);
  assert.equal(parseDurationText(""), 0);
  assert.equal(parseDurationText(null), 0);
});

test("the same text parses the same way twice", () => {
  /* The parser keeps a module-level expression, so a second pass must not
     resume where the first stopped. */
  assert.equal(parseDurationText("3h"), 180);
  assert.equal(parseDurationText("3h"), 180);
});

test("a line with a live product uses the product, scaled by quantity", () => {
  const product = { batchQuantity: 1, successfulQuantity: 1, parts: [{ minutes: 20, assemblyMin: 10 }] };
  const line = { qty: 3, production: "PLA 9g · 5min" };
  const out = lineProductionMinutes(line, product);
  assert.equal(out.minutes, 90);
  assert.equal(out.estimated, false);
});

test("a line whose product is gone falls back to its stored text", () => {
  const out = lineProductionMinutes({ qty: 2, production: "PLA 21g · 1 h" }, null);
  assert.equal(out.minutes, 120);
  assert.equal(out.estimated, true);
});

test("a whole quote adds up its lines", () => {
  const products = { p1: { batchQuantity: 1, successfulQuantity: 1, parts: [{ minutes: 30, assemblyMin: 5 }] } };
  const quote = { lines: [{ productId: "p1", qty: 2 }, { productId: "gone", qty: 1, production: "1h" }] };
  assert.equal(quoteProductionMinutes(quote, (id) => products[id]), 130);
});

test("dates walk without drifting by a day", () => {
  assert.equal(isIsoDate("2026-11-19"), true);
  assert.equal(isIsoDate("2026-02-31"), false);
  assert.equal(isIsoDate(""), false);
  assert.equal(addDaysIso("2026-11-19", 1), "2026-11-20");
  assert.equal(addDaysIso("2026-12-31", 1), "2027-01-01");
  assert.equal(addDaysIso("2026-03-01", -1), "2026-02-28");
  assert.equal(daysBetweenIso("2026-11-19", "2026-11-24"), 5);
});

test("schedule entries drop bad dates and keep the rest", () => {
  const list = normalizeProductionEntries([
    { date: "2026-11-20", minutes: 120 },
    { date: "no", minutes: 60 },
    { date: "2026-11-21", minutes: -5 },
  ]);
  assert.equal(list.length, 2);
  assert.equal(list[0].date, "2026-11-20");
  assert.equal(list[1].minutes, 0);
  assert.ok(list[0].id);
});

test("an order can hold several dates", () => {
  const q = { production: normalizeProductionEntries([
    { date: "2026-11-20", minutes: 240 },
    { date: "2026-11-21", minutes: 120 },
  ]) };
  assert.equal(quoteScheduledMinutes(q), 360);
});

test("delivered orders stop loading the calendar", () => {
  const load = scheduleMinutesByDate([
    { production: [{ date: "2026-11-20", minutes: 120 }] },
    { deliveryStatus: "Delivered", production: [{ date: "2026-11-20", minutes: 600 }] },
  ]);
  assert.equal(load["2026-11-20"], 120);
});

test("latest start is the day the job still fits before delivery", () => {
  /* 8h a day, a 10h job due on the 24th: the 23rd alone is not enough, so the
     run has to begin on the 22nd. */
  assert.equal(latestStartFor(600, "2026-11-24", {}, 480, "2026-11-19"), "2026-11-22");
});

test("a booked day pushes the latest start back", () => {
  /* The 23rd is already full, so the run starts a day earlier still. */
  assert.equal(latestStartFor(600, "2026-11-24", { "2026-11-23": 480 }, 480, "2026-11-19"), "2026-11-21");
});

test("a job that fits in one clear day starts the day before delivery", () => {
  assert.equal(latestStartFor(120, "2026-11-24", {}, 480, "2026-11-19"), "2026-11-23");
});

test("a job whose start would be in the past reports nothing", () => {
  /* 23rd and 22nd are full, so only the 21st could hold the run — but today is
     the 21st and the walk already passed it, so the job is already late. */
  assert.equal(latestStartFor(600, "2026-11-24", { "2026-11-23": 480, "2026-11-22": 480 }, 480, "2026-11-21"), "");
});

test("no capacity or no delivery date leaves the start unknown", () => {
  assert.equal(latestStartFor(60, "2026-11-24", {}, 0, "2026-11-19"), "");
  assert.equal(latestStartFor(60, "", {}, 480, "2026-11-19"), "");
  assert.equal(latestStartFor(0, "2026-11-24", {}, 480, "2026-11-19"), "");
});

/* The race: a save fails with 401, the code is cleared so no retry can run, and
   the edit waits in memory. Reloading at the gate used to lose it, because the
   in-memory counters come back equal and the boot-time pull replaced local
   state with the server's older copy. These pin the rule that prevents it. */

test("an unsaved edit blocks a pull even after a reload", () => {
  /* Every in-memory signal is clear, exactly as it is on a fresh boot. */
  const freshBoot = pullIsSafe({ dirty: false, pending: false, pushing: false, editing: false, unacked: false });
  assert.equal(freshBoot, true, "a settled device may pull");

  /* Same boot, but the durable flag survived from before the reload. */
  const withEdit = pullIsSafe({ dirty: true, pending: false, pushing: false, editing: false, unacked: false });
  assert.equal(withEdit, false, "a dirty device must not adopt the server copy");
});

test("every in-flight reason blocks a pull on its own", () => {
  const clear = { dirty: false, pending: false, pushing: false, editing: false, unacked: false };
  for (const reason of ["pending", "pushing", "editing", "unacked"]) {
    assert.equal(pullIsSafe({ ...clear, [reason]: true }), false, `${reason} should block`);
  }
});

test("nothing is required for a pull that is safe", () => {
  assert.equal(pullIsSafe(), true);
  assert.equal(pullIsSafe({}), true);
});

test("a 401 with unsaved edits keeps the write; a 401 without them does not", () => {
  /* keepWrite drives the durable flag, so it must be true exactly when there is
     something worth not losing. */
  assert.equal(syncFailure(401, true).keepsWrite, true);
  assert.equal(syncFailure(401, false).keepsWrite, false);
});

test("only a 401 or 403 sends the user back to the gate", () => {
  /* Asking for the code again on a 500 or an offline blip would interrupt the
     user for nothing. */
  for (const status of [429, 500, 502, 0]) {
    assert.equal(syncFailure(status, true).needsUnlock, false, `${status} must not lock`);
  }
  assert.equal(syncFailure(401, false).needsUnlock, true);
  assert.equal(syncFailure(403, false).needsUnlock, true);
});

test("a production date must fall before the delivery date", () => {
  assert.equal(productionDateAllowed("2026-11-23", "2026-11-24"), true);
  assert.equal(productionDateAllowed("2026-11-24", "2026-11-24"), false);
  assert.equal(productionDateAllowed("2026-11-25", "2026-11-24"), false);
});

test("clearing a production date is always allowed", () => {
  /* Removing a schedule entry is not a scheduling decision, so the delivery
     rule has nothing to say about an empty date. */
  assert.equal(productionDateAllowed("", "2026-11-24"), true);
  assert.equal(productionDateAllowed("not a date", "2026-11-24"), false);
});

test("an order with no delivery date does not block a production date", () => {
  /* There is nothing to be before yet; the tab asks for a delivery date and
     never offers a picker until there is one. */
  assert.equal(productionDateAllowed("2026-11-20", ""), true);
});

test("a saved placeholder offset of five becomes zero once", () => {
  /* Five was the first default. It is replaced by the shop's zero, so existing
     products do not carry time nobody asked for. */
  const raw = {
    version: 3,
    products: [{ id: "p1", parts: [{ id: "t1", minutes: 30, assemblyMin: 5 }] }],
  };
  const out = migrateShopState(raw);
  assert.equal(out.version, 4);
  assert.equal(out.products[0].parts[0].assemblyMin, 0);
});

test("an assembly time someone typed is not overwritten by the migration", () => {
  const raw = {
    version: 3,
    products: [{ id: "p1", parts: [{ id: "t1", minutes: 30, assemblyMin: 12 }] }],
  };
  const out = migrateShopState(raw);
  assert.equal(out.products[0].parts[0].assemblyMin, 12);
});

test("a part with no stored offset is left for the default to fill", () => {
  const raw = {
    version: 3,
    products: [{ id: "p1", parts: [{ id: "t1", minutes: 30 }] }],
  };
  const out = migrateShopState(raw);
  assert.equal(out.products[0].parts[0].assemblyMin, undefined);
});

test("a version 4 save is not walked again", () => {
  /* A deliberate 5 typed after the migration must survive later loads. */
  const raw = {
    version: 4,
    products: [{ id: "p1", parts: [{ id: "t1", minutes: 30, assemblyMin: 5 }] }],
  };
  const out = migrateShopState(raw);
  assert.equal(out.version, 4);
  assert.equal(out.products[0].parts[0].assemblyMin, 5);
});

test("a save from a page without assembly fields does not erase them", () => {
  /* This is the real failure: an open tab built before offsets existed sends a
     part with no assemblyMin, and the shared record must not lose it. */
  const stored = [{ id: "p1", parts: [{ id: "t1", minutes: 30, assemblyMin: 12, assemblyBasis: "per_batch" }] }];
  const incoming = [{ id: "p1", parts: [{ id: "t1", minutes: 30 }] }];
  const out = mergeSharedAssembly(incoming, stored, 4, 4);
  assert.equal(out.products[0].parts[0].assemblyMin, 12);
  assert.equal(out.products[0].parts[0].assemblyBasis, "per_batch");
});

test("a value the page did send is kept over the stored one", () => {
  const stored = [{ id: "p1", parts: [{ id: "t1", assemblyMin: 12 }] }];
  const incoming = [{ id: "p1", parts: [{ id: "t1", assemblyMin: 0 }] }];
  const out = mergeSharedAssembly(incoming, stored, 4, 4);
  assert.equal(out.products[0].parts[0].assemblyMin, 0);
});

test("a part the record has never seen is left as sent", () => {
  const stored = [{ id: "p1", parts: [{ id: "t1", assemblyMin: 12 }] }];
  const incoming = [{ id: "p1", parts: [{ id: "t1", assemblyMin: 12 }, { id: "t2", assemblyMin: 3 }] }];
  const out = mergeSharedAssembly(incoming, stored, 4, 4);
  assert.equal(out.products[0].parts[1].assemblyMin, 3);
});

test("the record version never moves back to what an older page reports", () => {
  /* If a v3 page could lower the version, the five-to-zero pass would run
     again over offsets someone has since typed. */
  const out = mergeSharedAssembly([], [], 3, 4);
  assert.equal(out.version, 4);
});

test("a newer page may still raise the version", () => {
  const out = mergeSharedAssembly([], [], 5, 4);
  assert.equal(out.version, 5);
});

/* ---------------- a day that is already full ---------------- */

test("a day booked to capacity cannot take another order", () => {
  assert.equal(productionDayFull("2026-11-20", { "2026-11-20": 480 }, 480), true);
  assert.equal(productionDayFull("2026-11-20", { "2026-11-20": 600 }, 480), true);
});

test("a day with room left still accepts an order", () => {
  assert.equal(productionDayFull("2026-11-20", { "2026-11-20": 120 }, 480), false);
  assert.equal(productionDayFull("2026-11-20", {}, 480), false);
});

test("room left is what the day has not booked yet", () => {
  assert.equal(dayMinutesLeft("2026-11-20", { "2026-11-20": 120 }, 480), 360);
  assert.equal(dayMinutesLeft("2026-11-20", {}, 480), 480);
  assert.equal(dayMinutesLeft("2026-11-20", { "2026-11-20": 600 }, 480), 0);
});

test("no capacity figure means no day is called full", () => {
  /* Without a ceiling there is nothing to compare against, so the picker must
     not refuse dates it cannot judge. */
  assert.equal(productionDayFull("2026-11-20", { "2026-11-20": 9999 }, 0), false);
  assert.equal(productionDayFull("bad-date", { "2026-11-20": 9999 }, 480), false);
});

/* ---------------- a row waiting for a date ---------------- */

test("a row added without a date survives a save", () => {
  /* Add date adds an empty row. It must not be dropped on the next save, or
     the row disappears while the user is choosing. */
  const list = normalizeProductionEntries([
    { id: "p1", date: "", minutes: 120 },
    { id: "p2", date: "2026-11-20", minutes: 60 },
  ]);
  assert.equal(list.length, 2);
  assert.equal(list[0].date, "");
  assert.equal(list[0].minutes, 120);
});

test("a date that is present but unreadable is still dropped", () => {
  const list = normalizeProductionEntries([
    { id: "p1", date: "2026-13-45", minutes: 60 },
    { id: "p2", date: "", minutes: 30 },
  ]);
  assert.equal(list.length, 1);
  assert.equal(list[0].id, "p2");
});

test("an order with only an undated row still counts as unscheduled", () => {
  /* It belongs in Waiting until a date is picked, not in Scheduled. */
  assert.equal(quoteHasSchedule({ production: [{ id: "p1", date: "", minutes: 120 }] }), false);
  assert.equal(quoteHasSchedule({ production: [{ id: "p1", date: "2026-11-20", minutes: 120 }] }), true);
  assert.equal(quoteHasSchedule({ production: [] }), false);
});

test("an undated row books no time against any day", () => {
  const load = scheduleMinutesByDate([
    { production: [{ date: "", minutes: 999 }, { date: "2026-11-20", minutes: 60 }] },
  ]);
  assert.equal(load["2026-11-20"], 60);
  assert.equal(load[""], undefined);
});

/* ---------------- production status is set, never inferred ---------------- */

test("the three production states are the only accepted values", () => {
  assert.deepEqual(PRODUCTION_STATUSES, ["Pending", "Started", "Done"]);
  assert.equal(normalizeProductionStatus("Started"), "Started");
  assert.equal(normalizeProductionStatus("Done"), "Done");
  assert.equal(normalizeProductionStatus("finished"), "Pending");
  assert.equal(normalizeProductionStatus(""), "Pending");
  assert.equal(normalizeProductionStatus(null), "Pending");
  assert.equal(normalizeProductionStatus(undefined), "Pending");
});

test("an order with no status reads as pending", () => {
  /* Every saved order predates this field, so a missing value must not look
     like finished work. */
  assert.equal(productionStatusOf({}), "Pending");
  assert.equal(productionStatusOf(null), "Pending");
});

test("a scheduled date does not make an order started or done", () => {
  /* The whole reason the status is stored: a date in the past says the work
     was planned for that day, not that anyone printed it. */
  const plannedYesterday = { production: [{ date: "2026-11-18", minutes: 480 }] };
  assert.equal(productionStatusOf(plannedYesterday), "Pending");
  assert.equal(productionIsOpen(plannedYesterday), true);
});

test("only Done closes an order off the queue", () => {
  assert.equal(productionIsOpen({ productionStatus: "Pending" }), true);
  assert.equal(productionIsOpen({ productionStatus: "Started" }), true);
  assert.equal(productionIsOpen({ productionStatus: "Done" }), false);
});

test("a finished run frees the day it was booked on", () => {
  const load = scheduleMinutesByDate([
    { production: [{ date: "2026-11-20", minutes: 480 }] },
    { productionStatus: "Done", production: [{ date: "2026-11-20", minutes: 480 }] },
  ]);
  assert.equal(load["2026-11-20"], 480);
});

test("a started run still holds its place", () => {
  /* Started work is on the machine, so the day is still spoken for. */
  const load = scheduleMinutesByDate([
    { productionStatus: "Started", production: [{ date: "2026-11-20", minutes: 300 }] },
  ]);
  assert.equal(load["2026-11-20"], 300);
});

/* ---------------- material colors ---------------- */

test("a hex code is accepted in the forms a person types", () => {
  assert.equal(normalizeHex("#1A1A1A"), "#1a1a1a");
  assert.equal(normalizeHex("1a1a1a"), "#1a1a1a");
  /* The three-digit shorthand means doubled digits. */
  assert.equal(normalizeHex("#abc"), "#aabbcc");
  assert.equal(normalizeHex("  #FFF  "), "#ffffff");
});

test("something that is not a color is refused rather than guessed", () => {
  /* Storing black for "red" would be worse than refusing the value. */
  assert.equal(normalizeHex("red"), "");
  assert.equal(normalizeHex("#GGG"), "");
  assert.equal(normalizeHex("#12345"), "");
  assert.equal(normalizeHex(""), "");
  assert.equal(normalizeHex(null), "");
});

test("a color keeps its name and stock flag", () => {
  const c = normalizeColor({ id: "c1", name: " Matte Black ", hex: "#111111", inStock: false });
  assert.deepEqual(c, { id: "c1", name: "Matte Black", hex: "#111111", inStock: false });
  /* A new colour is one the shop intends to print, so stock defaults on. */
  assert.equal(normalizeColor({ name: "Ivory", hex: "#fffff0" }).inStock, true);
});

test("an unnamed color is labelled by its hex", () => {
  assert.equal(normalizeColor({ hex: "#123456" }).name, "#123456");
});

test("a palette drops entries it cannot paint", () => {
  const list = normalizeColorList([
    { id: "a", name: "Black", hex: "#000000" },
    { id: "b", name: "Broken", hex: "nope" },
    { id: "c", name: "White", hex: "#fff" },
  ]);
  assert.equal(list.length, 2);
  assert.equal(list[0].name, "Black");
  assert.equal(list[1].hex, "#ffffff");
  assert.deepEqual(normalizeColorList(undefined), []);
});

test("rgb and hex convert both ways without drift", () => {
  assert.deepEqual(hexToRgb("#ff8000"), { r: 255, g: 128, b: 0 });
  assert.equal(rgbToHex(255, 128, 0), "#ff8000");
  assert.equal(rgbToHex(300, -5, 12.6), "#ff000d");
});

test("hsl round-trips through rgb", () => {
  const hsl = rgbToHsl(255, 128, 0);
  assert.equal(Math.round(hsl.h), 30);
  assert.equal(Math.round(hsl.s), 100);
  const back = hslToRgb(hsl.h, hsl.s, hsl.l);
  assert.deepEqual(back, { r: 255, g: 128, b: 0 });
  /* A grey has no hue, and must not produce a stray colour. */
  assert.deepEqual(hslToRgb(0, 0, 50), { r: 128, g: 128, b: 128 });
});

test("an unnamed color gets a readable name", () => {
  assert.equal(colorNameFor("#000000"), "Black");
  assert.equal(colorNameFor("#ffffff"), "White");
  assert.equal(colorNameFor("#808080"), "Grey");
  assert.equal(colorNameFor("#ff0000"), "Red");
  assert.equal(colorNameFor("#0000ff"), "Blue");
});

test("a spool keeps its palette when an older page saves without one", () => {
  const stored = {
    filaments: [{ id: "pla", name: "PLA", spoolPrice: 1000, netGrams: 1000, colors: [{ id: "c1", name: "Black", hex: "#000000", inStock: true }] }],
  };
  /* An older page sends the spool with no colors key at all. */
  const merged = mergeSharedFilaments({ filaments: [{ id: "pla", name: "PLA", spoolPrice: 900, netGrams: 1000 }] }, stored);
  assert.equal(merged.filaments[0].colors.length, 1);
  assert.equal(merged.filaments[0].colors[0].name, "Black");
  /* The price change the page did send still applies. */
  assert.equal(merged.filaments[0].spoolPrice, 900);
});

test("a page that sends an empty palette is clearing it, not being ignorant", () => {
  const stored = {
    filaments: [{ id: "pla", colors: [{ id: "c1", name: "Black", hex: "#000000", inStock: true }] }],
  };
  const merged = mergeSharedFilaments({ filaments: [{ id: "pla", colors: [] }] }, stored);
  assert.deepEqual(merged.filaments[0].colors, []);
});

test("a spool normalizes with an empty palette rather than none", () => {
  const fil = filamentsFromInputs({ filaments: [{ id: "pla", name: "PLA" }] });
  assert.deepEqual(fil[0].colors, []);
});

/* ---------------- the heads-up window ---------------- */

test("the heads-up window defaults to one day", () => {
  assert.equal(DEFAULT_SOON_DAYS, 1);
});

test("a start inside the window is flagged and one outside is not", () => {
  assert.equal(latestStartTone(3, 3), "soon");
  assert.equal(latestStartTone(1, 3), "soon");
  assert.equal(latestStartTone(4, 3), "later");
  assert.equal(latestStartTone(30, 3), "later");
});

test("today outranks the window, because the day itself is the deadline", () => {
  assert.equal(latestStartTone(0, 3), "today");
  assert.equal(latestStartTone(-2, 3), "today");
});

test("a wider window flags more days", () => {
  assert.equal(latestStartTone(7, 3), "later");
  assert.equal(latestStartTone(7, 7), "soon");
  assert.equal(latestStartTone(14, 14), "soon");
});

test("a window of zero leaves only today flagged", () => {
  /* Zero is how the shop turns the heads-up off without losing the fact that
     today is still the last chance. */
  assert.equal(latestStartTone(1, 0), "later");
  assert.equal(latestStartTone(3, 0), "later");
  assert.equal(latestStartTone(0, 0), "today");
});

test("a missing setting falls back to the default", () => {
  /* With a one-day default, a job that must start tomorrow is flagged and one
     with two days in hand is not; an absent value must produce that same pair. */
  assert.equal(latestStartTone(1, undefined), "soon");
  assert.equal(latestStartTone(1, ""), "soon");
  assert.equal(latestStartTone(1, null), "soon");
  assert.equal(latestStartTone(2, undefined), "later");
});

test("no start date at all is not a tone", () => {
  /* A job that cannot finish has no day left, so it is not "soon". */
  assert.equal(latestStartTone(NaN, 3), "done");
});

/* The product merge. A product missing from a save means one of two things and
   the payload looks the same in both: the user deleted it, or this page was
   loaded before it existed. Reading both as "delete" is what let a stale tab
   erase a product added on another device, so only a named id is a deletion. */

test("a product the saving page never heard of survives the save", () => {
  const stored = [{ id: "a", name: "Callelily" }, { id: "zz", name: "ZZ Testing" }];
  const incoming = [{ id: "a", name: "Callelily" }];
  const out = mergeProducts(stored, incoming, []);
  assert.deepEqual(out.map((p) => p.id), ["a", "zz"]);
});

test("a product named as deleted is actually removed", () => {
  const stored = [{ id: "a", name: "A" }, { id: "b", name: "B" }];
  const incoming = [{ id: "a", name: "A" }];
  const out = mergeProducts(stored, incoming, ["b"]);
  assert.deepEqual(out.map((p) => p.id), ["a"]);
});

test("a new product is kept, and the incoming order is respected", () => {
  const stored = [{ id: "a" }, { id: "b" }];
  const incoming = [{ id: "new" }, { id: "a" }, { id: "b" }];
  const out = mergeProducts(stored, incoming, []);
  assert.deepEqual(out.map((p) => p.id), ["new", "a", "b"]);
});

test("an edit to a known product is kept as sent, not reverted to the stored copy", () => {
  const stored = [{ id: "a", name: "Old name" }];
  const incoming = [{ id: "a", name: "New name" }];
  const out = mergeProducts(stored, incoming, []);
  assert.equal(out.length, 1);
  assert.equal(out[0].name, "New name");
});

test("deleting every product still empties the list when each is named", () => {
  const stored = [{ id: "a" }, { id: "b" }];
  const out = mergeProducts(stored, [], ["a", "b"]);
  assert.deepEqual(out, []);
});

test("an empty save with nothing named deletes nothing", () => {
  /* A page that has no products on screen for any reason must not wipe the
     shop's catalogue. */
  const stored = [{ id: "a" }, { id: "b" }];
  const out = mergeProducts(stored, [], []);
  assert.deepEqual(out.map((p) => p.id), ["a", "b"]);
});

test("products without an id are left alone rather than deduplicated", () => {
  /* Ids are what the merge keys on. A malformed row must not be silently
     dropped, and must not make the merge throw. */
  const stored = [{ id: "a" }];
  const incoming = [{ name: "no id" }, { id: "a" }];
  const out = mergeProducts(stored, incoming, []);
  assert.equal(out.length, 2);
});

test("a missing or non-array stored list is treated as nothing known", () => {
  assert.deepEqual(mergeProducts(undefined, [{ id: "a" }], []).map((p) => p.id), ["a"]);
  assert.deepEqual(mergeProducts(null, [{ id: "a" }], []).map((p) => p.id), ["a"]);
});

/* Deletion has to be remembered. Without a permanent record, a page loaded
   before a delete still carries the product in its own list and sends it back on
   its next save for something else entirely; from the server that is
   indistinguishable from a product nobody ever deleted. This is the case the
   first version of this fix missed, and it is the one that let a deleted product
   reappear. */

test("a stale page cannot resurrect a deleted product", () => {
  /* Device A deleted zz. Device B, loaded before that, saves an unrelated edit
     and sends its own list which still contains zz. */
  const serverAfterDelete = [{ id: "a" }];
  const staleSave = [{ id: "a" }, { id: "zz" }];
  const out = mergeProducts(serverAfterDelete, staleSave, [], ["zz"]);
  assert.deepEqual(out.map((p) => p.id), ["a"]);
});

test("a deletion is refused before the tombstone is even stored", () => {
  /* The reply to the deleting request itself must not show the product back. */
  const stored = [{ id: "a" }, { id: "zz" }];
  const out = mergeProducts(stored, stored, ["zz"], []);
  assert.deepEqual(out.map((p) => p.id), ["a"]);
});

test("tombstones only ever grow", () => {
  /* A page that never saw the delete sends a shorter list; honouring it would
     drop the tombstone and revive the product on the next save. */
  const merged = mergeTombstones(["zz", "old"], ["another"]);
  assert.deepEqual(merged.sort(), ["another", "old", "zz"]);
});

test("a tombstone list is not duplicated or filled with junk", () => {
  const merged = mergeTombstones(["zz"], ["zz", "", null, 42, "ok"]);
  assert.deepEqual(merged, ["zz", "ok"]);
});

test("merging with no tombstones still re-imposes unknown products", () => {
  /* The earlier protection must keep working: an id nobody deleted is restored. */
  const out = mergeProducts([{ id: "a" }, { id: "b" }], [{ id: "a" }], [], []);
  assert.deepEqual(out.map((p) => p.id), ["a", "b"]);
});

test("a deleted product stays deleted across consecutive saves", () => {
  /* First the delete, then an unrelated stale save, then another. */
  const tombstones = mergeTombstones([], ["zz"]);
  const afterDelete = mergeProducts([{ id: "a" }, { id: "zz" }], [], ["zz"], tombstones);
  assert.deepEqual(afterDelete.map((p) => p.id), ["a"]);

  const stale = mergeProducts(afterDelete, [{ id: "a" }, { id: "zz" }], [], tombstones);
  assert.deepEqual(stale.map((p) => p.id), ["a"]);

  const again = mergeProducts(stale, [{ id: "a" }, { id: "zz" }], [], tombstones);
  assert.deepEqual(again.map((p) => p.id), ["a"]);
});
