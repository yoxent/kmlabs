import test from "node:test";
import assert from "node:assert/strict";
import { SOCIAL_PLATFORMS } from "../lib/quotation-social.mjs";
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
  normalizeColorway,
  normalizeColorways,
  colorwayTotalQty,
  colorwayQtyCeiling,
  clampColorwayQty,
  colorwayAllocation,
  colorwayAllocationNotice,
  missingPartLabels,
  missingPrintTextLabels,
  alignLineColorParts,
  quoteIssues,
  quoteColorGaps,
  filamentHasPickableColor,
  filamentColorsAllOut,
  absorbRemainderIntoLastWay,
  colorwayIsComplete,
  colorwayColorText,
  liveColorRecord,
  hexToRgb,
  rgbToHex,
  rgbToHsl,
  hslToRgb,
  colorNameFor,
  normalizeMaterialRequirement,
  printerHourlySplit,
  printerPerHour,
  printersFromInputs,
  resolvePrinterId,
  pieceCost,
  quoteGrandTotal,
  quoteDownPaymentBase,
  quoteFeesTotal,
  quoteLineCost,
  parseMaterialText,
  quoteProfitSummary,
  captureLineCost,
  lineCostIsSnapshotted,
  appendCostHistory,
  costHistoryFor,
  mergeCostHistory,
  COST_HISTORY_LIMIT,
  mergeQuoteCostSnapshots,
  snapshotQuoteCosts,
  costBasisFor,
  costBasisText,
  rateSetInputs,
  rateSetFingerprint,
  rateSetLabel,
  RATE_SET_LIMIT,
  productRateSet,
  productRateSetFingerprint,
  rateSetProducts,
  inputsWithRateSet,
  productsWithRateSet,
  otherCostNamesFrom,
  withProductBaseline,
  rateSetUsage,
  rateSetProductChanges,
  rateSetDigest,
  capRateSetLibrary,
  upsertRateSet,
  findRateSetFor,
  findRateSetById,
  ratesFromSet,
  mergeRateSets,
  recostQuoteAtSet,
  recostQuotesNamedAtSet,
  quotesForCustomerBook,
  newCustomerId,
  isCustomerId,
  recordedOrderProductSummary,
  quoteManufacturingBreakdown,
  quoteLineTotal,
  discountedUnitPrice,
  convertLineDiscount,
  quoteChargeLines,
  quoteFeeLines,
  quoteUsesPaymentLedger,
  normalizeQuotePayments,
  compactQuotePayments,
  quoteIsCompleted,
  quotePaymentsTotal,
  quoteDownPaymentDue,
  derivePayStatusFromPayments,
  effectivePayStatus,
  quotePaymentSummary,
  paymentAmountCheck,
  paymentConfirmCopy,
  canAddPayment,
  mergeQuotePayments,
  migrateShopState,
  spoolPerGram,
  tabAfterSync,
  draftAfterAdopt,
  quoteDraftIsDirty,
  lowestFreeQuoteNumber,
  quoteNumberOf,
  quoteNumberRank,
  quoteNumberValue,
  formatQuoteNumber,
  migrateQuoteNumber,
  quoteDisplayNumberFor,
  nextSeriesNumberFor,
  testQuoteNumberOf,
  isTestQuoteCode,
  formatTestQuoteCode,
  assignQuoteNumbers,
  quotesByNumber,
  quotesByNumberDesc,
  quoteMatchesQuery,
  colorsByName,
  productsByName,
  productNameMatches,
  normalizeTextPresets,
  textPresetsByName,
  findTextPreset,
  addTextPreset,
  presetTextProblem,
  textPresetClash,
  mergeTextPresets,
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
  productionSetKey,
  productionEntryForSet,
  upsertProductionSetSchedule,
  clearProductionSetSchedule,
  quoteScheduledMinutes,
  quoteHasSchedule,
  PRODUCTION_STATUSES,
  normalizeProductionStatus,
  productionStatusOf,
  productionIsOpen,
  STATUS_DATE_STEPS,
  normalizeStatusDates,
  statusDateFor,
  monthLabelFromKey,
  customerBookByDpMonth,
  pickCustomerDpMonthKey,
  applyStatusProgression,
  overrideStatusDate,
  mergeStatusDates,
  latestStartTone,
  DEFAULT_SOON_DAYS,
  scheduleMinutesByDate,
  latestStartFor,
  productionDateAllowed,
  productionDateRefusal,
  lastProductionDate,
  deliveryDateRefusal,
  latestOfDates,
  mergeSharedAssembly,
  mergeShowInOrderForm,
  productionDayFull,
  dayMinutesLeft,
  pullIsSafe,
  mergeProducts,
  normalizeCategory,
  normalizeCategories,
  hasCategory,
  mergeCategories,
  addCategory,
  renameCategory,
  removeCategory,
  categoryChips,
  newCategoryId,
  isCategoryId,
  mergeTombstones,
  marginToMarkupPct,
  markupToMarginPct,
  normalizeBuyerName,
  customerKeyOf,
  customerGroups,
  findCustomerMatch,
  normalizeCustomerAliases,
  mergeCustomerAliases,
  aliasCustomerKey,
  fileCustomerByName,
  unfileCustomer,
  mergeCustomers,
  normalizeCustomerNames,
  mergeCustomerNames,
  renameCustomer,
  normalizePricingInputs,
  priceFromUnit,
  titleCaseName,
} from "../lib/shop-model.mjs";

test("titleCaseName capitalises each word for buyer names", () => {
  assert.equal(titleCaseName("juan de la cruz"), "Juan De La Cruz");
  assert.equal(titleCaseName("JUAN DE LA CRUZ"), "Juan De La Cruz");
  assert.equal(titleCaseName("  juan   DE  la  "), "Juan De La");
  assert.equal(titleCaseName(""), "");
  assert.equal(titleCaseName(null), "");
});

test("margin and markup convert both ways", () => {
  assert.ok(Math.abs(marginToMarkupPct(55) - 122.22222222222223) < 1e-9);
  assert.ok(Math.abs(markupToMarginPct(122.22222222222223) - 55) < 1e-9);
  assert.equal(marginToMarkupPct(75), 300);
  assert.equal(markupToMarginPct(0), 0);
});

test("normalizePricingInputs converts margin once and drops the old key", () => {
  const out = normalizePricingInputs({ targetMarginPct: 55, taxPct: 0 });
  assert.equal(Object.prototype.hasOwnProperty.call(out, "targetMarginPct"), false);
  assert.ok(Math.abs(out.targetMarkupPct - 122.22222222222223) < 1e-9);
  assert.equal(out.taxPct, 0);
});

test("normalizePricingInputs prefers targetMarkupPct when both keys exist", () => {
  const out = normalizePricingInputs({ targetMarginPct: 55, targetMarkupPct: 200 });
  assert.equal(out.targetMarkupPct, 200);
  assert.equal(Object.prototype.hasOwnProperty.call(out, "targetMarginPct"), false);
});

test("normalizePricingInputs leaves already-markup inputs stable", () => {
  const once = normalizePricingInputs({ targetMarkupPct: 122.22222222222223 });
  const twice = normalizePricingInputs(once);
  assert.equal(twice.targetMarkupPct, once.targetMarkupPct);
});

test("markup and converted margin produce the same priceAtMargin", () => {
  const unit = 84.97;
  const cases = [
    { m: 55, tax: 0, fee: 0, promo: 0, fixed: 0 },
    { m: 55, tax: 3, fee: 0, promo: 0, fixed: 0 },
    { m: 55, tax: 3, fee: 5, promo: 10, fixed: 2 },
    { m: 70, tax: 3, fee: 2, promo: 0, fixed: 0 },
  ];
  for (const c of cases) {
    const markup = marginToMarkupPct(c.m);
    const viaMarkup = priceFromUnit(unit, {
      markupPct: markup, taxPct: c.tax, feePct: c.fee, promoPct: c.promo, fixedFee: c.fixed,
    }).priceAtMargin;
    const requiredNet = unit / (1 - c.m / 100);
    const retained = (1 - c.promo / 100) * (1 - (c.tax + c.fee) / 100);
    const legacy = (requiredNet + c.fixed) / retained;
    assert.ok(Math.abs(viaMarkup - legacy) < 1e-9, JSON.stringify(c));
  }
});

test("priceImpossible only when retained is gone", () => {
  const ok = deriveRates({ targetMarkupPct: 300, taxPct: 20, platformFeePct: 10 });
  assert.equal(ok.priceImpossible, false);
  const bad = deriveRates({ targetMarkupPct: 122, taxPct: 60, platformFeePct: 40 });
  assert.equal(bad.priceImpossible, true);
});

test("thinTake when tax plus fee is at least 90", () => {
  const thin = deriveRates({ targetMarkupPct: 122, taxPct: 50, platformFeePct: 40 });
  assert.equal(thin.priceImpossible, false);
  assert.equal(thin.thinTake, true);
  const fine = deriveRates({ targetMarkupPct: 122, taxPct: 3, platformFeePct: 0 });
  assert.equal(fine.thinTake, false);
});

test("suggested price at markup 122.222… matches old margin 55 for 84.97 cost", () => {
  const pr = priceFromUnit(84.97, { markupPct: marginToMarkupPct(55) });
  assert.ok(Math.abs(pr.priceAtMargin - 188.82222222222225) < 1e-9);
});

test("priceFromUnit converts legacy marginPct when markupPct is absent", () => {
  const viaMargin = priceFromUnit(84.97, { marginPct: 55 });
  const viaMarkup = priceFromUnit(84.97, { markupPct: marginToMarkupPct(55) });
  assert.equal(viaMargin.priceAtMargin, viaMarkup.priceAtMargin);
});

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
  targetMarkupPct: 0,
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

test("a spool without an id is not treated as the PLA spool", () => {
  /* PLA is one spool. A second material that has not been given an id yet must
     not borrow that id, or the two compare as the same material. */
  const list = filamentsFromInputs({
    filaments: [
      { id: "pla", name: "PLA", spoolPrice: 1000, netGrams: 1000 },
      { name: "PETG", spoolPrice: 1800, netGrams: 1000 },
    ],
  });
  assert.equal(list[0].id, "pla");
  assert.notEqual(list[1].id, "pla");
  assert.notEqual(list[1].id, "");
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

test("printerHourlySplit adds to printerPerHour", () => {
  const printer = { watts: 150, purchasePrice: 50000, lifeHours: 5000, maintPerHour: 2 };
  const kwh = 16;
  const split = printerHourlySplit(printer, kwh);
  assert.equal(split.electricityPerHour, 150 / 1000 * 16);
  assert.equal(split.machineCostPerHour, 50000 / 5000 + 2);
  assert.equal(split.perHour, split.electricityPerHour + split.machineCostPerHour);
  assert.equal(printerPerHour(printer, kwh), split.perHour);
});

test("printerRates exposes the hourly split on each printer", () => {
  const rates = deriveRates({
    watts: 150, kwh: 16, printerPrice: 50000, lifeHours: 5000, maintPerHour: 2,
    wastePct: 0, pricePerKg: 1000,
  });
  const p = rates.printers[0];
  assert.equal(p.electricityPerHour + p.machineCostPerHour, p.perHour);
});

test("pieceCost electricity and machineCost sum to machine", () => {
  const rates = deriveRates({
    watts: 150, kwh: 16, printerPrice: 50000, lifeHours: 5000, maintPerHour: 2,
    wastePct: 0, failurePct: 0, pricePerKg: 1000, laborRate: 0,
  });
  const piece = pieceCost({
    batchQuantity: 1,
    successfulQuantity: 1,
    parts: [{ minutes: 60, durationBasis: "per_batch" }],
    laborCost: 0,
    materialRequirements: [],
  }, rates);
  assert.equal(piece.electricity + piece.machineCost, piece.machine);
  assert.equal(piece.batchElectricity + piece.batchMachineCost, piece.batchMachine);
  assert.equal(piece.batchElectricity, rates.printers[0].electricityPerHour);
  assert.equal(piece.batchMachineCost, rates.printers[0].machineCostPerHour);
});

test("unsplittable perHour rates put all money on machineCost", () => {
  const rates = { perHour: 12, failurePct: 0, laborPerMinute: 0, filaments: [], pricing: {} };
  const piece = pieceCost({
    batchQuantity: 1,
    successfulQuantity: 1,
    parts: [{ minutes: 30, durationBasis: "per_batch" }],
    laborCost: 0,
    materialRequirements: [],
  }, rates);
  assert.equal(piece.electricity, 0);
  assert.equal(piece.machineCost, 6);
  assert.equal(piece.machine, 6);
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
    targetMarkupPct: 122,
    taxPct: 60,
    platformFeePct: 40,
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
  /* Fees are their own group, printed below the down payment, not mixed in
     with the item charges. */
  assert.deepEqual(quoteChargeLines(quote), []);
  assert.deepEqual(quoteFeeLines(quote), [
    {
      label: "Miscellaneous",
      kind: "feeGroup",
      items: [
        { label: "Packing", amount: 20 },
        { label: "Shipping", amount: 15 },
      ],
    },
  ]);
  assert.equal(quoteGrandTotal({ lines: quote.lines, packing: 0, shipping: 0 }), 250);
  assert.deepEqual(quoteChargeLines({ lines: quote.lines }), []);
  assert.deepEqual(quoteFeeLines({ lines: quote.lines }), []);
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

test("a discount changes the unit price the box shows and not the price that was stored", () => {
  const flat = { qty: 1, unitPrice: 189, discountMode: "amount", discountAmount: 40 };
  assert.equal(discountedUnitPrice(flat), 149);
  assert.equal(flat.unitPrice, 189);
  /* A peso amount beside the unit price is per piece, so two pieces each lose 40. */
  const each = { qty: 2, unitPrice: 189, discountMode: "amount", discountAmount: 40 };
  assert.equal(discountedUnitPrice(each), 149);
  assert.equal(quoteLineTotal(each), 298);
  const whole = { qty: 2, unitPrice: 189, discountMode: "amount", discountAmount: 40, discountScope: "total" };
  assert.equal(discountedUnitPrice(whole), 169);
  assert.equal(quoteLineTotal(whole), 338);
  const percent = { qty: 1, unitPrice: 189, discountPct: 10 };
  assert.equal(discountedUnitPrice(percent), 170.1);
  assert.equal(discountedUnitPrice({ qty: 1, unitPrice: 189, discountAmount: 0 }), 189);
  assert.equal(discountedUnitPrice({ qty: 3, unitPrice: 100, discountPct: 0 }), 100);
  assert.equal(quoteLineTotal({ qty: 1, unitPrice: 80, discountMode: "amount", discountAmount: 200 }), 0);
});

test("switching to a peso discount keeps it per piece and keeps what the buyer pays", () => {
  const line = { qty: 4, unitPrice: 100, discountMode: "pct", discountPct: 10 };
  convertLineDiscount(line, "amount");
  assert.equal(line.discountMode, "amount");
  assert.equal(line.discountScope, "piece");
  assert.equal(line.discountAmount, 10);
  assert.equal(quoteLineTotal(line), 360);
});

test("a line discount stays between nothing off and the whole line", () => {
  assert.equal(quoteLineTotal({ qty: 1, unitPrice: 80, discountPct: 100 }), 0);
  assert.equal(quoteLineTotal({ qty: 1, unitPrice: 80, discountPct: 150 }), 0);
  assert.equal(quoteLineTotal({ qty: 1, unitPrice: 80, discountPct: -5 }), 80);
  assert.equal(quoteLineTotal({ qty: 4, unitPrice: 25, discountPct: 12.5 }), 87.5);
});

test("a rush fee is an order fee between packing and shipping, not on the line", () => {
  assert.equal(quoteLineTotal({ qty: 2, unitPrice: 100, discountPct: 10 }), 180);
  assert.equal(quoteLineTotal({ qty: 1, unitPrice: 50 }), 50);
  const quote = {
    lines: [{ qty: 1, unitPrice: 40 }],
    packing: 5,
    rushFee: 10,
    shipping: 3,
  };
  assert.equal(quoteGrandTotal(quote), 58);
  assert.deepEqual(quoteFeeLines(quote), [
    {
      label: "Miscellaneous",
      kind: "feeGroup",
      items: [
        { label: "Packing", amount: 5 },
        { label: "Rush fee", amount: 10 },
        { label: "Shipping", amount: 3 },
      ],
    },
  ]);
  assert.equal(quoteGrandTotal({ lines: quote.lines, packing: 5, rushFee: 0, shipping: 3 }), 48);
  assert.deepEqual(quoteFeeLines({ lines: quote.lines, packing: 5, rushFee: 0, shipping: 3 }), [
    {
      label: "Miscellaneous",
      kind: "feeGroup",
      items: [
        { label: "Packing", amount: 5 },
        { label: "Shipping", amount: 3 },
      ],
    },
  ]);
  assert.equal(quoteGrandTotal({ lines: [{ qty: 1, unitPrice: 10 }], rushFee: -4 }), 10);
});

test("blank and negative packing and shipping count as zero", () => {
  const quote = { lines: [{ qty: 1, unitPrice: 10 }], packing: "", shipping: -4 };
  assert.equal(quoteGrandTotal(quote), 10);
  assert.deepEqual(quoteChargeLines(quote), []);
});

test("a special request is its own charge group, apart from the order fees", () => {
  const quote = {
    lines: [{ qty: 1, unitPrice: 40 }],
    packing: 5,
    specialRequest: 12,
    specialRequestNote: "  custom finish  ",
  };
  assert.equal(quoteGrandTotal(quote), 57);
  assert.deepEqual(quoteChargeLines(quote), [
    {
      label: "Special request",
      kind: "specialRequestGroup",
      items: [{ note: "custom finish", amount: 12 }],
    },
  ]);
  assert.deepEqual(quoteFeeLines(quote), [
    {
      label: "Miscellaneous",
      kind: "feeGroup",
      items: [{ label: "Packing", amount: 5 }],
    },
  ]);
  assert.deepEqual(quoteChargeLines({
    lines: quote.lines,
    specialRequest: 0,
    specialRequestNote: "ignored when free",
  }), []);
  assert.equal(quoteGrandTotal({ lines: [{ qty: 1, unitPrice: 10 }], specialRequest: -3 }), 10);
});

test("the down payment is half the items, and order fees stay out of it", () => {
  const quote = {
    lines: [{ qty: 1, unitPrice: 100 }],
    specialRequests: [{ id: "a", amount: 20, note: "Custom text" }],
    packing: 50,
    rushFee: 40,
    shipping: 60,
  };
  assert.equal(quoteDownPaymentBase(quote), 120);
  assert.equal(quoteFeesTotal(quote), 150);
  assert.equal(quoteGrandTotal(quote), 270);
  /* Half of 120, so packing, rush fee, and shipping are billed whole. */
  assert.equal(quoteDownPaymentBase(quote) * 0.5, 60);
  assert.equal(quoteDownPaymentBase({ lines: quote.lines }), 100);
  assert.equal(quoteFeesTotal({ lines: quote.lines }), 0);
  assert.equal(quoteFeesTotal({ packing: "", rushFee: -5, shipping: 12 }), 12);
});

test("the payment summary adds up: goods plus fees is the total, and the half is of the goods", () => {
  const withFees = {
    lines: [{ qty: 2, unitPrice: 100 }, { qty: 1, unitPrice: 50 }],
    specialRequests: [{ id: "a", amount: 20, note: "Custom text" }],
    packing: 50,
    rushFee: 40,
    shipping: 60,
  };
  /* The three figures the sheet prints, in the order it prints them, so the
     buyer can follow down the column without an explanatory note. */
  const goods = quoteDownPaymentBase(withFees);
  const fees = quoteFeesTotal(withFees);
  const total = quoteGrandTotal(withFees);
  assert.equal(goods, 270);
  assert.equal(fees, 150);
  assert.equal(total, 420);
  assert.equal(goods + fees, total);
  assert.equal(goods / 2, 135);

  /* With nothing charged the subtotal and the total are one number, which is
     why the sheet prints it once. */
  const bare = { lines: withFees.lines };
  assert.equal(quoteDownPaymentBase(bare), quoteGrandTotal(bare));
  assert.equal(quoteFeesTotal(bare), 0);
});

test("payment ledger: normalize, due, derive, summary, merge", () => {
  assert.equal(quoteUsesPaymentLedger({}), false);
  assert.equal(quoteUsesPaymentLedger({ payments: [] }), true);
  assert.deepEqual(
    normalizeQuotePayments([
      { id: "p1", amount: 50, date: "2026-12-01" },
      { id: "", amount: 10, date: "2026-12-01" },
      { id: "p2", amount: 0, date: "2026-12-01" },
      { id: "p3", amount: -5, date: "nope" },
      { id: "p4", amount: "12.5", date: "2026-12-02" },
    ]),
    [
      { id: "p1", amount: 50, date: "2026-12-01" },
      { id: "p2", amount: 0, date: "2026-12-01" },
      { id: "p3", amount: 0, date: "" },
      { id: "p4", amount: 12.5, date: "2026-12-02" },
    ],
  );
  assert.deepEqual(
    compactQuotePayments([
      { id: "p1", amount: 50, date: "2026-12-01" },
      { id: "p2", amount: 0, date: "2026-12-01" },
    ]),
    [{ id: "p1", amount: 50, date: "2026-12-01" }],
  );

  const goods = {
    lines: [{ qty: 1, unitPrice: 100 }],
    packing: 20,
    payments: [],
  };
  assert.equal(quoteDownPaymentDue(goods), 50);
  assert.equal(quoteDownPaymentDue({ ...goods, downPaymentDue: 40 }), 40);
  assert.equal(quotePaymentsTotal(goods), 0);
  assert.equal(derivePayStatusFromPayments(goods), "Pending");
  assert.equal(effectivePayStatus(goods), "Pending");

  const afterDp = {
    ...goods,
    payments: [{ id: "a", amount: 50, date: "2026-12-01" }],
  };
  assert.equal(derivePayStatusFromPayments(afterDp), "DP paid");
  assert.equal(quotePaymentSummary(afterDp).balance, 70);

  const partial = {
    ...goods,
    payments: [
      { id: "a", amount: 50, date: "2026-12-01" },
      { id: "b", amount: 20, date: "2026-12-03" },
    ],
  };
  assert.equal(derivePayStatusFromPayments(partial), "DP paid");
  assert.equal(quotePaymentSummary(partial).paid, 70);
  assert.equal(quotePaymentSummary(partial).balance, 50);

  const full = {
    ...goods,
    payments: [{ id: "a", amount: 120, date: "2026-12-01" }],
  };
  assert.equal(derivePayStatusFromPayments(full), "Fully Paid");
  assert.equal(quotePaymentSummary(full).balance, 0);

  assert.equal(derivePayStatusFromPayments({ lines: [], payments: [] }), "Pending");
  assert.equal(
    effectivePayStatus({ payStatus: "Fully Paid", lines: [{ qty: 1, unitPrice: 10 }] }),
    "Fully Paid",
  );
  assert.equal(
    quotePaymentSummary({ payStatus: "DP paid", lines: [{ qty: 1, unitPrice: 100 }], packing: 20 }).balance,
    70,
  );

  const stored = [{
    id: "q1",
    payments: [{ id: "a", amount: 50, date: "2026-12-01" }],
  }];
  const omitted = mergeQuotePayments(stored, [{ id: "q1", buyer: "Ada" }]);
  assert.deepEqual(omitted[0].payments, [{ id: "a", amount: 50, date: "2026-12-01" }]);
  const cleared = mergeQuotePayments(stored, [{ id: "q1", payments: [] }]);
  assert.deepEqual(cleared[0].payments, []);
  const replaced = mergeQuotePayments(stored, [{
    id: "q1",
    payments: [{ id: "b", amount: 30, date: "2026-12-04" }],
  }]);
  assert.deepEqual(replaced[0].payments, [{ id: "b", amount: 30, date: "2026-12-04" }]);
});

test("several special requests share one header then list each note", () => {
  const quote = {
    lines: [{ qty: 1, unitPrice: 40 }],
    specialRequests: [
      { id: "a", amount: 15, note: "Custom text - Chi" },
      { id: "b", amount: 15, note: "Custom text - Odette" },
      { id: "c", amount: 0, note: "free note ignored" },
    ],
  };
  assert.equal(quoteGrandTotal(quote), 70);
  assert.deepEqual(quoteChargeLines(quote), [
    {
      label: "Special requests",
      kind: "specialRequestGroup",
      items: [
        { note: "Custom text - Chi", amount: 15 },
        { note: "Custom text - Odette", amount: 15 },
      ],
    },
  ]);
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

test("a quotation draft is dirty until Save / Update quote", () => {
  assert.equal(quoteDraftIsDirty(null, null), false);
  assert.equal(quoteDraftIsDirty({ id: "q1", buyer: "", lines: [] }, null), false);
  assert.equal(quoteDraftIsDirty({ id: "q1", buyer: "Ana", lines: [] }, null), true);
  assert.equal(quoteDraftIsDirty({ id: "q1", buyer: "", lines: [{ id: "l1" }] }, null), true);
  assert.equal(quoteDraftIsDirty({ id: "q1", buyer: "", lines: [], notes: "rush" }, null), true);
  assert.equal(quoteDraftIsDirty({ id: "q1", buyer: "", lines: [], contact: "09" }, null), true);
  assert.equal(quoteDraftIsDirty({ id: "q1", buyer: "", lines: [], customerId: "c-00000001" }, null), true);

  const saved = { id: "q2", number: "KM00002", buyer: "Bea", lines: [] };
  assert.equal(quoteDraftIsDirty(saved, saved), false);
  assert.equal(quoteDraftIsDirty({ ...saved, buyer: "Bea Cruz" }, saved), true);
});

test("a sync reply keeps the tab already open on this device", () => {
  const known = (id) => id === "products" || id === "quotation" || id === "orders";
  assert.equal(tabAfterSync("quotation", "products", known), "quotation");
  assert.equal(tabAfterSync("orders", "quotation", known), "orders");
  assert.equal(tabAfterSync("retired", "products", known), "products");
  assert.equal(tabAfterSync(undefined, "orders", known), "orders");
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

test("a save cannot move a completed order to another customer", () => {
  /* The merge rule is unchanged by `customerId`: a closed order keeps the id it
     was filed under, even when the payload names a different customer. */
  const done = {
    id: "c1", buyer: "Ada", customerId: "c-00000001",
    orderStatus: "Quote Sent", payStatus: "Fully Paid", deliveryStatus: "Delivered",
  };
  const incoming = { ...done, customerId: "c-00000002" };
  const out = mergeQuoteRecords([done], [incoming], []).find((q) => q.id === "c1");
  assert.equal(out.customerId, "c-00000001");
});

test("an admin write may correct a closed order, and an omitted one still stays", () => {
  /* eddyb is the admin. A record that a new rule broke sometimes has to be put
     right in the record itself, and the lock has no other way in. The server takes
     the role from the session row, so no page can claim it by itself. The exception
     is not a licence to erase: a closed order the payload leaves out still stays,
     because a stale page is not a correction. */
  const prior = {
    id: "c1", buyer: "Ada", savedAt: "2026-12-01T00:00:00.000Z",
    orderStatus: "Quote Sent", payStatus: "Fully Paid", deliveryStatus: "Delivered",
    lines: [{ id: "l1", qty: 2, unitPrice: 500 }],
  };
  const corrected = {
    ...prior, savedAt: "2026-12-05T00:00:00.000Z", buyer: "Ada Lovelace",
    lines: [{ id: "l1", qty: 3, unitPrice: 480 }],
  };

  const locked = mergeQuoteRecords([prior], [corrected], []).find((q) => q.id === "c1");
  assert.equal(locked.buyer, "Ada", "without the exception the stored record stands");
  assert.equal(locked.lines[0].qty, 2, "its lines too");

  const admin = mergeQuoteRecords([prior], [corrected], [], { allowClosed: true }).find((q) => q.id === "c1");
  assert.equal(admin.buyer, "Ada Lovelace", "the admin write lands");
  assert.equal(admin.lines[0].qty, 3, "and its lines");
  assert.equal(admin.savedAt, "2026-12-05T00:00:00.000Z", "and its save stamp");

  assert.deepEqual(
    mergeQuoteRecords([prior], [], [], { allowClosed: true }).map((q) => q.id),
    ["c1"],
    "a closed order the admin payload leaves out still stays",
  );
});

test("a completed order is locked server-side, even against a newer write", () => {
  /* Completed is sent, paid, and delivered. The server re-imposes the stored
     record whatever the payload says, so a modified client cannot unlock a
     finished order — and cannot restamp its milestone dates either. A later
     `savedAt` is not authority: the whole record is refused, not merged. */
  const prior = {
    id: "c1", buyer: "Ada", rateSetId: "rs1", savedAt: "2026-12-01T00:00:00.000Z",
    orderStatus: "Quote Sent", payStatus: "Fully Paid", deliveryStatus: "Delivered",
    lines: [{ id: "l1", qty: 2, unitPrice: 500 }],
    statusDates: { delivery: { Delivered: "2026-12-01" } },
  };
  const later = "2026-12-05T00:00:00.000Z";
  const tampered = {
    ...prior, savedAt: later, deliveryStatus: "In transit", buyer: "Mallory",
    rateSetId: "rs2", lines: [{ id: "l1", qty: 99, unitPrice: 1 }],
    statusDates: { delivery: { "In transit": "2026-11-30", Delivered: "2026-11-15" } },
  };
  const out = mergeQuoteRecords([prior], [tampered], []).find((q) => q.id === "c1");

  assert.equal(out.deliveryStatus, "Delivered", "the status is locked");
  assert.equal(out.savedAt, prior.savedAt, "and so is the save stamp");
  assert.equal(out.statusDates.delivery.Delivered, "2026-12-01", "the milestone date is locked");
  assert.equal(out.buyer, "Ada", "the buyer is locked");
  assert.equal(out.rateSetId, "rs1", "the rate slot is locked");
  assert.equal(out.lines[0].qty, 2, "the lines are locked");
  assert.equal(out.lines[0].unitPrice, 500, "and so is the agreed price");
});

test("a restamped milestone date on a delivered order is refused", () => {
  /* The narrow case the unlock existed for: keep the statuses but change a
     milestone day. Refused like any other edit to a completed order. */
  const prior = {
    id: "c1", savedAt: "2026-12-01T00:00:00.000Z",
    orderStatus: "Quote Sent", payStatus: "Fully Paid", deliveryStatus: "Delivered",
    statusDates: { delivery: { Delivered: "2026-12-01" } },
  };
  const backfill = {
    ...prior, savedAt: "2026-12-05T00:00:00.000Z",
    statusDates: { delivery: { Delivered: "2026-11-15" } },
  };
  assert.equal(
    mergeQuoteRecords([prior], [backfill], [])[0].statusDates.delivery.Delivered,
    "2026-12-01",
  );
});

/* Two readers, on purpose: the editor and the save ask whether the money is
   settled (derived), while stock, an import and the calendar ask whether the work
   is closed (the stored word). A short ledger must not open a delivered order to a
   production tick. */
test("closed work reads the stored paid word, so a short ledger keeps it closed", () => {
  const delivered = {
    id: "c1", orderStatus: "Quote Sent", payStatus: "Fully Paid", deliveryStatus: "Delivered",
    lines: [{ id: "l1", qty: 2, unitPrice: 500 }],
    payments: [{ id: "p1", amount: 500, date: "2026-12-01" }],
  };
  assert.equal(derivePayStatusFromPayments(delivered), "DP paid", "the ledger is short, so an open row would read DP paid");
  assert.equal(quoteIsCompleted(delivered), true, "stock and an import still read closed");
  assert.equal(quoteIsCompleted({ ...delivered, payStatus: "Paid" }), true, "the old word still closes it");
});

/* The word the shop picked is the record's, not the ledger's. A load used to
   derive it, so a chosen Fully Paid over a short ledger came back DP paid, the
   order reopened, and the money box on it could not be reached. The badge is the
   one reader that shows the ledger's word, and only while the row is open. */
test("a chosen Fully Paid survives the load, and only the badge reads the ledger", async () => {
  const { normalizeQuote } = await import("../lib/quote-model.mjs");
  const loaded = normalizeQuote(
    {
      id: "c1",
      number: "KM00012",
      date: "2026-12-01",
      orderStatus: "Quote Sent",
      payStatus: "Fully Paid",
      deliveryStatus: "Delivered",
      lines: [{ id: "l1", qty: 2, unitPrice: 500 }],
      payments: [{ id: "p1", amount: 500, date: "2026-12-02" }],
    },
    () => "u1",
    "2026-12-10",
  );
  assert.equal(loaded.payStatus, "Fully Paid", "the stored word stands");
  assert.equal(quoteIsCompleted(loaded), true, "so the order stays closed");
  assert.equal(derivePayStatusFromPayments(loaded), "DP paid", "an open row would read the ledger");
  assert.equal(loaded.payments.length, 1, "and the ledger itself is untouched");
});

test("the money on a completed order can still be settled, its paper cannot", () => {
  /* A balance can be taken after the delivery, and a Fully Paid pick once left its
     row out of the record. That write may grow the ledger — never drop a row — and
     the pay word follows the ledger. Lines, buyer and dates stay as delivered. */
  /* The live state: the word says Fully Paid, the ledger is half of a 1000 paper. */
  const prior = {
    id: "c1", buyer: "Ada", savedAt: "2026-12-01T00:00:00.000Z",
    orderStatus: "Quote Sent", payStatus: "Fully Paid", deliveryStatus: "Delivered",
    lines: [{ id: "l1", qty: 2, unitPrice: 500 }],
    payments: [{ id: "p1", amount: 500, date: "2026-12-01" }],
  };
  const settling = {
    ...prior, savedAt: "2026-12-05T00:00:00.000Z",
    payments: [...prior.payments, { id: "p2", amount: 500, date: "2026-12-05" }],
    lines: [{ id: "l1", qty: 99, unitPrice: 1 }],
    buyer: "Mallory",
  };
  const out = mergeQuoteRecords([prior], [settling], [])[0];
  assert.equal(out.payments.length, 2, "the picked payment lands");
  assert.equal(out.payStatus, "Fully Paid", "and the word follows the ledger");
  assert.equal(out.lines[0].qty, 2, "the paper stays as delivered");
  assert.equal(out.lines[0].unitPrice, 500);
  assert.equal(out.buyer, "Ada", "the buyer stays");

  const partial = {
    ...prior, payments: [...prior.payments, { id: "p3", amount: 250, date: "2026-12-05" }],
  };
  assert.equal(
    mergeQuoteRecords([prior], [partial], [])[0].payStatus,
    "Fully Paid",
    "a part payment on a closed order cannot lower its word",
  );
  assert.equal(
    mergeQuoteRecords([prior], [partial], [])[0].payments.length,
    2,
    "the row still lands in the money box",
  );

  /* A plain Update quote does not reopen a closed record either: the ledger is
     unchanged, and the stored word is the one the lock and the paper read. */
  const same = { ...prior, savedAt: "2026-12-05T00:00:00.000Z" };
  const plain = mergeQuoteRecords([prior], [same], [])[0];
  assert.equal(plain.payments.length, 1, "the ledger stands");
  assert.equal(plain.payStatus, "Fully Paid", "and so does the word");
  /* The editor that saves a ledger may hold older statuses than the record: a page
     opened before the order closed still says Quote Sent + Pending, so its own
     `syncPayStatusFromPayments` derives DP paid and its payload carries that word.
     The stored record decides: the money exception takes the row and never lowers
     the word, so the delivered order stays closed. */
  const stale = {
    ...prior,
    orderStatus: "Quote Sent",
    deliveryStatus: "Pending",
    payStatus: "DP paid",
    statusDates: {},
    payments: [...prior.payments, { id: "p6", amount: 250, date: "2026-12-05" }],
  };
  const staleOut = mergeQuoteRecords([prior], [stale], [])[0];
  assert.equal(staleOut.payments.length, 2, "the stale save still settles its row");
  assert.equal(
    staleOut.payStatus,
    "Fully Paid",
    "but the stored word stands, so the order stays closed",
  );
  assert.equal(staleOut.deliveryStatus, "Delivered", "and the statuses stay the stored ones");
  assert.deepEqual(staleOut.statusDates, prior.statusDates, "nor does it restamp a milestone");

  const dropping = { ...prior, payments: [] };
  const kept = mergeQuoteRecords([prior], [dropping], [])[0];
  assert.equal(kept.payments.length, 1, "a stale page cannot drop a payment row");
  assert.equal(kept.payStatus, "Fully Paid", "nor move the word");

  const shrink = { ...prior, payments: [{ id: "p1", amount: 100, date: "2026-12-01" }] };
  assert.equal(mergeQuoteRecords([prior], [shrink], [])[0].payments[0].amount, 500, "nor lower an amount");

  /* Keeping every row and not lowering the total is not enough. A wrong extra
     row passes both and still overpays a closed order, and a completed order has
     no reopen path, so it would be permanent. The money may not pass the paper. */
  const overpaid = {
    ...prior, payments: [...prior.payments, { id: "p4", amount: 800, date: "2026-12-05" }],
  };
  const held = mergeQuoteRecords([prior], [overpaid], [])[0];
  assert.equal(held.payments.length, 1, "a row that overshoots the paper is refused");
  assert.equal(held.payStatus, "Fully Paid", "the stored record stands");

  /* The cap is the paper itself, to the cent: half a peso over is already more
     than the paper says, and a closed order cannot correct it. */
  const over = {
    ...prior, payments: [...prior.payments, { id: "p5", amount: 500.5, date: "2026-12-05" }],
  };
  const capped = mergeQuoteRecords([prior], [over], [])[0];
  assert.equal(capped.payments.length, 1, "half a peso over the paper is refused");
  assert.equal(capped.payStatus, "Fully Paid", "and the stored record stands");
});

test("a paper that totals nothing cannot judge, so its money still settles", () => {
  /* The cap is skipped when the stored paper totals zero. A completed order whose
     lines are gone still holds a ledger, and the shop has no figure to compare a
     settlement against, so the row lands and only the upward rules apply. */
  const prior = {
    id: "z1",
    savedAt: "2026-12-01T00:00:00.000Z",
    orderStatus: "Quote Sent",
    payStatus: "Fully Paid",
    deliveryStatus: "Delivered",
    lines: [],
    payments: [{ id: "p1", amount: 500, date: "2026-12-01" }],
  };
  const settling = {
    ...prior,
    payments: [...prior.payments, { id: "p2", amount: 500, date: "2026-12-05" }],
  };
  const out = mergeQuoteRecords([prior], [settling], [])[0];
  assert.equal(quoteGrandTotal(prior), 0, "the paper says nothing to compare against");
  assert.equal(out.payments.length, 2, "the row still lands, because no paper total judges it");
  assert.equal(out.payStatus, "Fully Paid", "and the word follows the ledger");
});

test("an open order is still editable", () => {
  /* The lock is only for completed orders. Anything short of all three statuses
     saves normally, or the shop could not work on live orders at all. */
  const prior = {
    id: "o1", savedAt: "2026-12-01T00:00:00.000Z",
    orderStatus: "Quote Sent", payStatus: "Fully Paid", deliveryStatus: "Booking",
    statusDates: { delivery: { Booking: "2026-12-01" } },
  };
  const edited = {
    ...prior, savedAt: "2026-12-05T00:00:00.000Z", deliveryStatus: "In transit",
    statusDates: { delivery: { Booking: "2026-12-01", "In transit": "2026-12-04" } },
  };
  const out = mergeQuoteRecords([prior], [edited], [])[0];
  assert.equal(out.deliveryStatus, "In transit");
  assert.equal(out.statusDates.delivery["In transit"], "2026-12-04");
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

/* ---------------- the two walls around a production date ---------------- */

test("the heads-up window pulls the last production date back", () => {
  /* The shop says work should finish a few days before the buyer gets it, so
     the window is subtracted from the delivery date rather than only tinting a
     date that is otherwise fine. */
  assert.equal(lastProductionDate("2026-11-30", 3), "2026-11-27");
  assert.equal(lastProductionDate("2026-11-30", 0), "2026-11-29");
  assert.equal(lastProductionDate("2026-11-30", undefined), "2026-11-29");
});

test("a window of zero still leaves the day before delivery", () => {
  /* Turning the heads-up off must not mean booking work for the morning the
     order is due, so one day remains the floor. */
  assert.equal(lastProductionDate("2026-11-30", 0), "2026-11-29");
  assert.equal(productionDateRefusal("2026-11-30", "2026-11-30", 0, ""), "after-last");
});

test("a production date cannot be earlier than the quote", () => {
  /* Work cannot start before the order exists. */
  assert.equal(productionDateRefusal("2026-11-18", "2026-11-30", 1, "2026-11-19"), "before-quote");
  assert.equal(productionDateRefusal("2026-11-19", "2026-11-30", 1, "2026-11-19"), "");
});

test("the window is measured from delivery, not from the quote", () => {
  const last = lastProductionDate("2026-12-10", 5);
  assert.equal(last, "2026-12-05");
  assert.equal(productionDateRefusal("2026-12-05", "2026-12-10", 5, "2026-11-20"), "");
  assert.equal(productionDateRefusal("2026-12-06", "2026-12-10", 5, "2026-11-20"), "after-last");
});

test("a refused production date says which wall it hit", () => {
  /* The two refusals get different sentences on screen, so they must not
     collapse into one code. */
  assert.equal(productionDateRefusal("2026-11-10", "2026-11-30", 3, "2026-11-15"), "before-quote");
  assert.equal(productionDateRefusal("2026-11-30", "2026-11-30", 3, "2026-11-15"), "after-last");
  assert.equal(productionDateRefusal("2026-11-20", "2026-11-30", 3, "2026-11-15"), "");
  assert.equal(productionDateRefusal("2026-11-20", "", 3, "2026-11-15"), "no-delivery");
  assert.equal(productionDateRefusal("", "2026-11-30", 3, "2026-11-15"), "not-a-date");
});

test("a delivery date cannot come before the quote it belongs to", () => {
  assert.equal(deliveryDateRefusal("2026-11-18", "2026-11-19", []), "before-quote");
  assert.equal(deliveryDateRefusal("2026-11-19", "2026-11-19", []), "");
});

test("a delivery date cannot land on or before work already scheduled", () => {
  /* Production has to stay before delivery, so the earliest delivery is the day
     after the last run. */
  assert.equal(deliveryDateRefusal("2026-11-20", "", ["2026-11-20"]), "before-production");
  assert.equal(deliveryDateRefusal("2026-11-19", "", ["2026-11-20"]), "before-production");
  assert.equal(deliveryDateRefusal("2026-11-21", "", ["2026-11-20"]), "");
  assert.equal(deliveryDateRefusal("2026-11-21", "", ["2026-11-18", "2026-11-20"]), "");
  assert.equal(deliveryDateRefusal("2026-11-20", "", ["2026-11-18", "2026-11-20"]), "before-production");
});

test("the last scheduled date ignores rows still waiting for a date", () => {
  assert.equal(latestOfDates(["", "2026-11-22", "2026-11-20"]), "2026-11-22");
  assert.equal(latestOfDates([""]), "");
  assert.equal(latestOfDates(null), "");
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

test("a save from a page without isPrintText does not clear a stored mark", () => {
  const stored = [{ id: "p1", parts: [{ id: "t1", minutes: 30, isPrintText: true }] }];
  const incoming = [{ id: "p1", parts: [{ id: "t1", minutes: 30 }] }];
  const out = mergeSharedAssembly(incoming, stored, 4, 4);
  assert.equal(out.products[0].parts[0].isPrintText, true);
});

test("an explicit isPrintText false is kept over a stored true", () => {
  const stored = [{ id: "p1", parts: [{ id: "t1", isPrintText: true }] }];
  const incoming = [{ id: "p1", parts: [{ id: "t1", isPrintText: false }] }];
  const out = mergeSharedAssembly(incoming, stored, 4, 4);
  assert.equal(out.products[0].parts[0].isPrintText, false);
});

test("a save that did not read Show on order form cannot clear it", () => {
  const stored = [{ id: "p1", name: "Case", showInOrderForm: true }];
  const omitted = mergeShowInOrderForm([{ id: "p1", name: "Case" }], stored);
  assert.equal(omitted[0].showInOrderForm, true);
  const stale = mergeShowInOrderForm(
    [{ id: "p1", name: "Case", showInOrderForm: false }],
    stored,
  );
  assert.equal(stale[0].showInOrderForm, true);
  assert.equal(Object.prototype.hasOwnProperty.call(stale[0], "showInOrderFormBase"), false);
});

test("Show on order form changes only from the value the page read", () => {
  const stored = [{ id: "p1", showInOrderForm: false }];
  const turnedOn = mergeShowInOrderForm(
    [{ id: "p1", showInOrderForm: true, showInOrderFormBase: false }],
    stored,
  );
  assert.equal(turnedOn[0].showInOrderForm, true);

  const nowOn = [{ id: "p1", showInOrderForm: true }];
  const turnedOff = mergeShowInOrderForm(
    [{ id: "p1", showInOrderForm: false, showInOrderFormBase: true }],
    nowOn,
  );
  assert.equal(turnedOff[0].showInOrderForm, false);

  const behind = mergeShowInOrderForm(
    [{ id: "p1", showInOrderForm: false, showInOrderFormBase: false }],
    nowOn,
  );
  assert.equal(behind[0].showInOrderForm, true);
});

test("a new product keeps the Show on order form value it was created with", () => {
  const out = mergeShowInOrderForm(
    [{ id: "p2", showInOrderForm: true, showInOrderFormBase: false }],
    [{ id: "p1", showInOrderForm: false }],
  );
  assert.equal(out[0].showInOrderForm, true);
  assert.equal(Object.prototype.hasOwnProperty.call(out[0], "showInOrderFormBase"), false);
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

test("productionSetKey is order-independent", () => {
  assert.equal(productionSetKey(["b", "a"]), productionSetKey(["a", "b"]));
  assert.equal(productionSetKey(["a", "b"]), "a\u001eb");
});

test("upsertProductionSetSchedule stamps a colour set once and keeps the first date", () => {
  const q = { production: [] };
  upsertProductionSetSchedule(q, productionSetKey(["k1"]), "2026-12-01", 40);
  upsertProductionSetSchedule(q, productionSetKey(["k1"]), "2026-12-05", 40);
  assert.equal(productionEntryForSet(q, productionSetKey(["k1"])).date, "2026-12-01");
  assert.equal(q.production.length, 1);
});

test("upsertProductionSetSchedule force replaces the date for a manual edit", () => {
  const q = { production: [] };
  const key = productionSetKey(["k1"]);
  upsertProductionSetSchedule(q, key, "2026-12-01", 40);
  upsertProductionSetSchedule(q, key, "2026-12-05", 40, true);
  assert.equal(productionEntryForSet(q, key).date, "2026-12-05");
});

test("clearProductionSetSchedule removes that set's date", () => {
  const q = { production: [] };
  const key = productionSetKey(["k1", "k2"]);
  upsertProductionSetSchedule(q, key, "2026-12-02", 90);
  clearProductionSetSchedule(q, key);
  assert.equal(productionEntryForSet(q, key), null);
  assert.equal(q.production.length, 0);
});

test("normalizeProductionEntries keeps setKey", () => {
  const list = normalizeProductionEntries([
    { id: "p1", date: "2026-12-01", minutes: 30, setKey: "a\u001eb" },
  ]);
  assert.equal(list[0].setKey, "a\u001eb");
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

/* ---------------- status milestone dates (first write + jump fill) ---------------- */

test("each status track lists its milestone steps in order", () => {
  assert.deepEqual(STATUS_DATE_STEPS.order, ["Quote Sent"]);
  assert.deepEqual(STATUS_DATE_STEPS.payment, ["DP paid", "Fully Paid"]);
  assert.deepEqual(STATUS_DATE_STEPS.delivery, ["Booking", "In transit", "Delivered"]);
  assert.deepEqual(STATUS_DATE_STEPS.production, ["Started", "Done"]);
});

test("normalizeStatusDates keeps valid ISO dates and drops junk", () => {
  const out = normalizeStatusDates({
    delivery: { Booking: "2026-12-01", "In transit": "nope", Delivered: "2026-12-03", Pending: "2026-12-01" },
    payment: { "DP paid": "2026-11-30" },
    mystery: { X: "2026-01-01" },
  });
  assert.deepEqual(out.delivery, { Booking: "2026-12-01", Delivered: "2026-12-03" });
  assert.deepEqual(out.payment, { "DP paid": "2026-11-30" });
  assert.equal(out.mystery, undefined);
  assert.equal(out.delivery.Pending, undefined);
});

test("normalizeStatusDates renames legacy Paid and Sent to buyer keys", () => {
  const out = normalizeStatusDates({
    order: { "Sent to buyer": "2026-11-20" },
    payment: { Paid: "2026-11-21" },
  });
  assert.deepEqual(out.order, { "Quote Sent": "2026-11-20" });
  assert.deepEqual(out.payment, { "Fully Paid": "2026-11-21" });
});

test("first visit to a status stamps today; a second visit keeps the first date", () => {
  let dates = applyStatusProgression({}, "delivery", "Booking", "2026-12-01");
  assert.equal(statusDateFor({ statusDates: dates }, "delivery", "Booking"), "2026-12-01");
  dates = applyStatusProgression(dates, "delivery", "Booking", "2026-12-05");
  assert.equal(statusDateFor({ statusDates: dates }, "delivery", "Booking"), "2026-12-01");
});

test("jumping Pending to Delivered fills Booking, In transit, and Delivered with the same day", () => {
  const dates = applyStatusProgression({}, "delivery", "Delivered", "2026-12-02");
  assert.deepEqual(dates.delivery, {
    Booking: "2026-12-02",
    "In transit": "2026-12-02",
    Delivered: "2026-12-02",
  });
});

test("a jump only fills empty steps and leaves earlier stamps alone", () => {
  let dates = applyStatusProgression({}, "delivery", "Booking", "2026-12-01");
  dates = applyStatusProgression(dates, "delivery", "Delivered", "2026-12-04");
  assert.deepEqual(dates.delivery, {
    Booking: "2026-12-01",
    "In transit": "2026-12-04",
    Delivered: "2026-12-04",
  });
});

test("a backfilled earlier step never lands after the step above it", () => {
  /* A legacy row can already carry `Fully Paid` with no DP stamp. Reaching the
     status again backfills DP — but from *today*, which would record a down
     payment made after the balance. It takes the day of the step above instead. */
  const legacy = { payment: { "Fully Paid": "2026-11-22" } };
  const filled = applyStatusProgression(legacy, "payment", "Fully Paid", "2026-12-01");
  assert.deepEqual(filled.payment, {
    "DP paid": "2026-11-22",
    "Fully Paid": "2026-11-22",
  });

  /* Same rule on the other tracks, so a late backfill cannot invert them either. */
  const delivered = applyStatusProgression(
    { delivery: { Delivered: "2026-11-23" } }, "delivery", "Delivered", "2026-12-05",
  );
  assert.equal(delivered.delivery.Booking, "2026-11-23");
  assert.equal(delivered.delivery["In transit"], "2026-11-23");
  assert.equal(delivered.delivery.Delivered, "2026-11-23");

  const done = applyStatusProgression(
    { production: { Done: "2026-11-20" } }, "production", "Done", "2026-12-01",
  );
  assert.equal(done.production.Started, "2026-11-20");
});

test("a stamp already earlier than the step above it is left alone", () => {
  /* Only *empty* steps are backfilled. A DP day before the balance is the
     ordinary forward path and must survive a second visit unchanged. */
  const dates = applyStatusProgression(
    { payment: { "DP paid": "2026-11-01" } }, "payment", "Fully Paid", "2026-11-22",
  );
  assert.deepEqual(dates.payment, {
    "DP paid": "2026-11-01",
    "Fully Paid": "2026-11-22",
  });
});

test("Pending and unknown statuses do not stamp dates", () => {
  const dates = applyStatusProgression({}, "delivery", "Pending", "2026-12-01");
  assert.deepEqual(dates.delivery || {}, {});
  assert.equal(statusDateFor({ statusDates: dates }, "delivery", "Pending"), "");
});

test("overrideStatusDate replaces a stamp for backfill", () => {
  let dates = applyStatusProgression({}, "payment", "DP paid", "2026-12-03");
  dates = overrideStatusDate(dates, "payment", "DP paid", "2026-12-01");
  assert.equal(statusDateFor({ statusDates: dates }, "payment", "DP paid"), "2026-12-01");
});

test("monthLabelFromKey formats YYYY-MM and No DP date", () => {
  assert.equal(monthLabelFromKey("2025-12"), "December 2025");
  assert.equal(monthLabelFromKey("2026-01"), "January 2026");
  assert.equal(monthLabelFromKey("__none__"), "No DP date");
  assert.equal(monthLabelFromKey(""), "");
  assert.equal(monthLabelFromKey("bad"), "");
});

test("customerBookByDpMonth buckets by DP paid day", () => {
  const line = { qty: 1, unitPrice: 100, productId: "", production: "" };
  const dec = {
    id: "q-dec",
    lines: [line],
    statusDates: applyStatusProgression({}, "payment", "DP paid", "2025-12-15"),
  };
  const nov = {
    id: "q-nov",
    lines: [{ qty: 1, unitPrice: 50, productId: "", production: "" }],
    statusDates: applyStatusProgression({}, "payment", "DP paid", "2025-11-01"),
  };
  const pending = { id: "q-pend", lines: [line], payStatus: "Pending" };
  const testQ = {
    id: "q-test",
    isTest: true,
    lines: [line],
    statusDates: applyStatusProgression({}, "payment", "DP paid", "2025-12-20"),
  };
  const book = customerBookByDpMonth([dec, nov, pending, testQ], () => null, RATES2);
  assert.equal(book.months.length, 2);
  assert.equal(book.months[0].key, "2025-12");
  assert.equal(book.months[0].label, "December 2025");
  assert.equal(book.months[0].count, 1);
  assert.equal(book.months[0].value, 100);
  assert.equal(book.months[1].key, "2025-11");
  assert.equal(book.months[1].count, 1);
  assert.ok(book.unassigned);
  assert.equal(book.unassigned.key, "__none__");
  assert.equal(book.unassigned.count, 1);
  assert.equal(book.unassigned.value, 100);
});

test("Fully Paid progression backfills DP into a month", () => {
  const dates = applyStatusProgression({}, "payment", "Fully Paid", "2026-02-10");
  const q = {
    id: "q1",
    lines: [{ qty: 1, unitPrice: 20, productId: "", production: "" }],
    statusDates: dates,
  };
  const book = customerBookByDpMonth([q], () => null, RATES2);
  assert.equal(book.months.length, 1);
  assert.equal(book.months[0].key, "2026-02");
  assert.equal(book.unassigned, null);
});

test("a legacy Fully Paid row with no DP stamp buckets by its Fully Paid day", () => {
  /* Written before `applyStatusProgression` backfilled both payment steps, so
     only `Fully Paid` exists. It is settled work, not unassigned: bucketing it
     under "No DP date" made that bucket look like unpaid orders. */
  const q = {
    id: "legacy",
    lines: [{ qty: 1, unitPrice: 40, productId: "", production: "" }],
    payStatus: "Fully Paid",
    statusDates: { payment: { "Fully Paid": "2026-03-04" } },
  };
  const book = customerBookByDpMonth([q], () => null, RATES2);
  assert.equal(book.months.length, 1);
  assert.equal(book.months[0].key, "2026-03");
  assert.equal(book.months[0].count, 1);
  assert.equal(book.unassigned, null, "settled work must not read as unassigned");
});

test("pickCustomerDpMonthKey keeps preferred then falls back", () => {
  const line = { qty: 1, unitPrice: 10, productId: "", production: "" };
  const book = customerBookByDpMonth([
    {
      id: "a",
      lines: [line],
      statusDates: applyStatusProgression({}, "payment", "DP paid", "2025-10-01"),
    },
    {
      id: "b",
      lines: [line],
      statusDates: applyStatusProgression({}, "payment", "DP paid", "2025-08-01"),
    },
    { id: "c", lines: [line] },
  ], () => null, RATES2);
  assert.equal(pickCustomerDpMonthKey(book, "2025-08", "2025-12"), "2025-08");
  assert.equal(pickCustomerDpMonthKey(book, "2025-12", "2025-12"), "2025-10",
    "today missing → most recent month");
  assert.equal(pickCustomerDpMonthKey(book, "", "2025-10"), "2025-10");
  assert.equal(pickCustomerDpMonthKey(book, "__none__", "2025-12"), "__none__");
  assert.equal(pickCustomerDpMonthKey(book, "gone", "2099-01"), "2025-10");
  const onlyNone = customerBookByDpMonth([{ id: "c", lines: [line] }], () => null, RATES2);
  assert.equal(pickCustomerDpMonthKey(onlyNone, "", "2025-12"), "__none__");
  assert.equal(pickCustomerDpMonthKey({ months: [], unassigned: null }, "", "2025-12"), "");
});

test("mergeStatusDates restores stamps a stale page omitted", () => {
  const stored = [{ id: "q1", statusDates: { delivery: { Booking: "2026-12-01", Delivered: "2026-12-02" } } }];
  const incoming = [{ id: "q1", statusDates: { delivery: { Booking: "2026-12-01" } } }];
  const merged = mergeStatusDates(stored, incoming);
  assert.deepEqual(merged[0].statusDates.delivery, {
    Booking: "2026-12-01",
    Delivered: "2026-12-02",
  });
});

test("mergeStatusDates keeps stored map when the write omits statusDates", () => {
  const stored = [{ id: "q1", statusDates: { order: { "Quote Sent": "2026-11-20" } } }];
  const incoming = [{ id: "q1", buyer: "Ada" }];
  const merged = mergeStatusDates(stored, incoming);
  assert.deepEqual(merged[0].statusDates.order, { "Quote Sent": "2026-11-20" });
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

test("a test quote does not fill the hours allotted to a day", () => {
  const load = scheduleMinutesByDate([
    { production: [{ date: "2026-11-26", minutes: 200 }] },
    { isTest: true, production: [{ date: "2026-11-26", minutes: 540 }] },
  ]);
  assert.equal(load["2026-11-26"], 200);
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

/* ---------------- quote line colorways ---------------- */

const CASE_AND_CURVE = [{ key: "case", label: "Case" }, { key: "curve", label: "Curve" }];

test("a colour saved under a part name is read as that part's key", () => {
  const line = {
    colors: [{ part: "Case", hex: "#111111", name: "Black", colorId: "c1", materialId: "pla" }],
    colorways: [{
      id: "cw",
      qty: 20,
      colors: [
        { part: "Case", hex: "#111111", name: "Black", colorId: "c1", materialId: "pla" },
        { part: "Dome Text", hex: "#222222", name: "Gold", colorId: "c2", materialId: "pla" },
      ],
    }],
  };
  const parts = [
    { key: "req-case", label: "Case", printPart: { name: "Case" } },
    { key: "req-dome", label: "Dome Text", printPart: { name: "Dome Text" } },
  ];
  assert.deepEqual(missingPartLabels(line.colorways[0], parts), ["Case", "Dome Text"]);
  alignLineColorParts(line, parts);
  assert.equal(line.colors[0].part, "req-case");
  assert.deepEqual(line.colorways[0].colors.map((c) => c.part), ["req-case", "req-dome"]);
  assert.deepEqual(missingPartLabels(line.colorways[0], parts), []);
  alignLineColorParts(line, parts);
  assert.deepEqual(line.colorways[0].colors.map((c) => c.part), ["req-case", "req-dome"]);
});

test("a colorway keeps one colour per part plus its own quantity", () => {
  const way = normalizeColorway({
    id: "w1",
    qty: 12,
    colors: [
      { part: "case", materialId: "pla", colorId: "c1", name: "Black", hex: "#1b1b1d" },
      { part: "curve", materialId: "pla", colorId: "c2", name: "Gold", hex: "#d4af37" },
    ],
  }, 0);
  assert.equal(way.id, "w1");
  assert.equal(way.qty, 12);
  assert.deepEqual(way.colors.map((c) => c.part), ["case", "curve"]);
  assert.deepEqual(way.colors.map((c) => c.name), ["Black", "Gold"]);
});

test("a way with no quantity is kept so a half-built row does not vanish", () => {
  const ways = normalizeColorways([{ id: "w1", qty: 0, colors: [] }, { id: "w2", qty: 3 }]);
  assert.equal(ways.length, 2);
  assert.equal(ways[0].qty, 0);
});

test("a part with no colour yet survives so the part is still named", () => {
  const way = normalizeColorway({
    qty: 5,
    colors: [{ part: "case", materialId: "pla", colorId: "", name: "", hex: "" }],
  }, 0);
  assert.equal(way.colors.length, 1);
  assert.equal(way.colors[0].part, "case");
  assert.equal(way.colors[0].hex, "");
});

test("a bad hex makes a colour unset rather than dropping the part", () => {
  const way = normalizeColorway({
    qty: 1,
    colors: [{ part: "case", name: "Red", hex: "#GGGGGG" }],
  }, 0);
  assert.equal(way.colors.length, 1);
  assert.equal(way.colors[0].hex, "");
});

test("duplicated ways get distinct ids", () => {
  const ways = normalizeColorways([{ id: "same", qty: 1 }, { id: "same", qty: 2 }]);
  assert.notEqual(ways[0].id, ways[1].id);
  assert.equal(new Set(ways.map((w) => w.id)).size, 2);
});

test("the line quantity is the sum of its ways", () => {
  assert.equal(colorwayTotalQty([{ qty: 12 }, { qty: 5 }, { qty: 3 }]), 20);
});

test("a line with no ways keeps its own quantity", () => {
  /* null means "not split", which the caller tells apart from a sum of zero. */
  assert.equal(colorwayTotalQty([]), null);
  assert.equal(colorwayTotalQty(null), null);
});

test("a way is complete only with a quantity and every part coloured", () => {
  const full = normalizeColorway({
    qty: 4,
    colors: [
      { part: "case", name: "Black", hex: "#1b1b1d" },
      { part: "curve", name: "Gold", hex: "#d4af37" },
    ],
  }, 0);
  assert.equal(colorwayIsComplete(full, CASE_AND_CURVE), true);

  const missingCurve = normalizeColorway({
    qty: 4,
    colors: [{ part: "case", name: "Black", hex: "#1b1b1d" }],
  }, 0);
  assert.equal(colorwayIsComplete(missingCurve, CASE_AND_CURVE), false);

  const noQty = normalizeColorway({
    qty: 0,
    colors: [
      { part: "case", name: "Black", hex: "#1b1b1d" },
      { part: "curve", name: "Gold", hex: "#d4af37" },
    ],
  }, 0);
  assert.equal(colorwayIsComplete(noQty, CASE_AND_CURVE), false);
});

test("a single-part way names just the colour", () => {
  const way = normalizeColorway({ qty: 1, colors: [{ part: "case", name: "Black", hex: "#1b1b1d" }] }, 0);
  assert.equal(colorwayColorText(way), "Black");
});

test("a multi-part way names each part so the pair is readable", () => {
  const way = normalizeColorway({
    qty: 1,
    colors: [
      { part: "case", name: "Black", hex: "#1b1b1d" },
      { part: "curve", name: "Gold", hex: "#d4af37" },
    ],
  }, 0);
  /* The stored part is a key; the buyer must read the label. */
  assert.equal(colorwayColorText(way, CASE_AND_CURVE), "Case Black, Curve Gold");
});

test("a part key with no matching label still reads as itself", () => {
  const way = normalizeColorway({
    qty: 1,
    colors: [
      { part: "case", name: "Black", hex: "#1b1b1d" },
      { part: "ghost", name: "Gold", hex: "#d4af37" },
    ],
  }, 0);
  assert.equal(colorwayColorText(way, CASE_AND_CURVE), "Case Black, ghost Gold");
});

test("a renamed library colour reads live in flat text; a record with no id keeps its copy", () => {
  const spools = [
    { id: "pla", name: "PLA", colors: [{ id: "c1", name: "Black Charcoal", hex: "#101010" }] },
  ];
  const findFilament = (id) => spools.find((f) => f.id === id) || null;
  const way = normalizeColorway({
    qty: 1,
    colors: [{ part: "case", materialId: "pla", colorId: "c1", name: "Black", hex: "#342e2e" }],
  }, 0);
  assert.equal(colorwayColorText(way, undefined, findFilament), "Black Charcoal");
  assert.equal(
    liveColorRecord(findFilament, { materialId: "pla", colorId: "c1", name: "Black", hex: "#342e2e" }).hex,
    "#101010",
    "the hex follows the library too",
  );
  /* No id: the record was saved before ids were stored, so its own copy prints. */
  const orphan = normalizeColorway({
    qty: 1,
    colors: [{ part: "case", name: "Black", hex: "#342e2e" }],
  }, 0);
  assert.equal(colorwayColorText(orphan, undefined, findFilament), "Black");
  /* The id names a colour the library no longer has: keep the stored copy. */
  const gone = normalizeColorway({
    qty: 1,
    colors: [{ part: "case", materialId: "pla", colorId: "c9", name: "Black", hex: "#342e2e" }],
  }, 0);
  assert.equal(colorwayColorText(gone, undefined, findFilament), "Black");
  /* No lookup at all (an older caller): the stored copy prints. */
  assert.equal(colorwayColorText(way, undefined), "Black");
});

test("a way with no chosen colours reads as empty, not as stray commas", () => {
  const way = normalizeColorway({ qty: 2, colors: [{ part: "case", hex: "" }] }, 0);
  assert.equal(colorwayColorText(way), "");
});

test("colorways round-trip through normalisation unchanged", () => {
  const raw = [
    { id: "w1", qty: 12, colors: [{ part: "case", materialId: "pla", colorId: "c1", name: "Black", hex: "#1b1b1d" }] },
    { id: "w2", qty: 5, colors: [{ part: "case", materialId: "pla", colorId: "c2", name: "Red", hex: "#dc2626" }] },
  ];
  const once = normalizeColorways(raw);
  const twice = normalizeColorways(once);
  assert.deepEqual(twice, once);
});

/* ---------------- cost and profit across quotes ---------------- */

const RATES = deriveRates({});
const PLA = { id: "pla", name: "PLA", spoolPrice: 1000, netGrams: 1000 };
const SIMPLE_PRODUCT = {
  id: "p1",
  name: "Thing",
  parts: [{ id: "a", name: "Body", minutes: 30, materialId: "pla", grams: 20 }],
  batchQuantity: 1,
  successfulQuantity: 1,
  laborCost: 0,
  design: 0, hardware: 0, finishing: 0, packaging: 0, other: 0,
};
const RATES2 = deriveRates({ filaments: [PLA] });

/* A quote with two priced lines, so grand total = 1,000 and DP due = 500. */
const PAY_QUOTE = {
  id: "pay-quote",
  lines: [
    { id: "l1", qty: 1, unitPrice: 500, productId: "", production: "" },
    { id: "l2", qty: 1, unitPrice: 500, productId: "", production: "" },
  ],
};

test("a payment matching the DP or the total is not questioned", () => {
  /* The two amounts someone types on purpose. */
  assert.equal(paymentAmountCheck(PAY_QUOTE, 500), null, "the DP asks for no question");
  assert.equal(paymentAmountCheck(PAY_QUOTE, 1000), null, "settling in full asks for no question");
});

test("a payment between the DP and the total is questioned, not refused", () => {
  /* More than the deposit, less than the order — ordinary when a customer paid
     for what they had and then added more. Worth confirming, never an error. */
  const check = paymentAmountCheck(PAY_QUOTE, 700);
  assert.equal(check.kind, "ambiguous");
  assert.equal(check.cents, 70000);
  assert.equal(check.dpCents, 50000);
  assert.equal(check.totalCents, 100000);
});

test("a payment below the DP is questioned", () => {
  assert.equal(paymentAmountCheck(PAY_QUOTE, 100).kind, "ambiguous");
});

test("a payment over the total reports over-total, which outranks ambiguity", () => {
  const check = paymentAmountCheck(PAY_QUOTE, 1500);
  assert.equal(check.kind, "over-total");
});

test("an empty or zero payment is not questioned", () => {
  assert.equal(paymentAmountCheck(PAY_QUOTE, 0), null);
  assert.equal(paymentAmountCheck(PAY_QUOTE, ""), null);
  assert.equal(paymentAmountCheck(PAY_QUOTE, null), null);
});

test("an unpriceable quote is not questioned", () => {
  assert.equal(paymentAmountCheck({ id: "empty", lines: [] }, 100), null);
});

test("a row with nothing to revert to offers one outcome", () => {
  /* Typing the first amount into a blank row: there is no previous figure, so a
     Revert button would appear to do nothing. */
  const check = paymentAmountCheck(PAY_QUOTE, 700);
  const fresh = paymentConfirmCopy(check, (p) => "P" + p, false);
  assert.equal(fresh.canRevert, false);
  assert.equal(fresh.cancelLabel, "");
  const edit = paymentConfirmCopy(check, (p) => "P" + p, true);
  assert.equal(edit.canRevert, true);
  assert.equal(edit.cancelLabel, "Revert");
  /* Omitting the flag keeps the two-button dialog, so older callers still revert. */
  assert.equal(paymentConfirmCopy(check, (p) => "P" + p).canRevert, true);
});

test("the confirmation quotes pesos, not cents", () => {
  /* `money()` takes pesos. Feeding it cents printed 700 as ₱70,000.00 — a
     hundred-fold error inside a dialog whose whole job is the figure. */
  const seen = [];
  const format = (pesos) => {
    seen.push(pesos);
    return "P" + pesos.toFixed(2);
  };
  const check = paymentAmountCheck(PAY_QUOTE, 700);
  const copy = paymentConfirmCopy(check, format);
  assert.ok(copy);
  assert.match(copy.body, /P700\.00/);
  assert.match(copy.confirmLabel, /P700\.00/);
  assert.doesNotMatch(copy.body, /70000/);
  /* And the amounts it names are the DP and the total, in pesos. */
  assert.ok(seen.includes(500), "down payment passed in pesos");
  assert.ok(seen.includes(1000), "order total passed in pesos");
});

test("the over-total confirmation names the total, not the DP as the ceiling", () => {
  const copy = paymentConfirmCopy(paymentAmountCheck(PAY_QUOTE, 1500), (p) => "P" + p);
  assert.match(copy.title, /more than the order/i);
  assert.match(copy.body, /P1000/);
});

test("no check means no copy to show", () => {
  assert.equal(paymentConfirmCopy(null, (p) => String(p)), null);
  assert.equal(paymentConfirmCopy(paymentAmountCheck(PAY_QUOTE, 500), (p) => String(p)), null);
});

test("another payment row is refused while the last row is blank", () => {
  const q = { ...PAY_QUOTE, payments: [{ id: "a", amount: 0, date: "" }] };
  assert.equal(canAddPayment(q), false);
  const filled = { ...PAY_QUOTE, payments: [{ id: "a", amount: 500, date: "2026-12-01" }] };
  assert.equal(canAddPayment(filled), true);
});

test("another payment row is refused once the payments cover the total", () => {
  const settled = {
    ...PAY_QUOTE,
    payments: [
      { id: "a", amount: 500, date: "2026-12-01" },
      { id: "b", amount: 500, date: "2026-12-02" },
    ],
  };
  assert.equal(canAddPayment(settled), false);
  /* Exactly at the total is the boundary: nothing remains, so no more rows. */
  const exact = { ...PAY_QUOTE, payments: [{ id: "a", amount: 1000, date: "2026-12-01" }] };
  assert.equal(canAddPayment(exact), false);
});


test("a line's cost is its unit cost times the quantity sold", () => {
  const l = { qty: 10, unitPrice: 500 };
  const unit = pieceCost(SIMPLE_PRODUCT, RATES2).cost;
  assert.ok(unit > 0);
  assert.equal(quoteLineCost(l, SIMPLE_PRODUCT, RATES2), unit * 10);
});

test("a custom line with no product contributes no cost", () => {
  assert.equal(quoteLineCost({ qty: 10, unitPrice: 500 }, null, RATES2), 0);
});

test("a discount does not reduce what the pieces cost to make", () => {
  /* It comes off the money collected, not off the material consumed. */
  const full = quoteLineCost({ qty: 10 }, SIMPLE_PRODUCT, RATES2);
  const discounted = quoteLineCost({ qty: 10, discountPct: 50 }, SIMPLE_PRODUCT, RATES2);
  assert.equal(discounted, full);
});

test("a zero-quantity line costs nothing", () => {
  assert.equal(quoteLineCost({ qty: 0 }, SIMPLE_PRODUCT, RATES2), 0);
});

test("a total-loss batch costs the whole batch, not a unit price", () => {
  const lossy = Object.assign({}, SIMPLE_PRODUCT, { batchQuantity: 4, successfulQuantity: 0 });
  const cost = quoteLineCost({ qty: 2 }, lossy, RATES2);
  assert.ok(cost > 0);
  assert.equal(cost, pieceCost(lossy, RATES2).batchCost);
});

/* ---------------- a deleted product, costed from its quoted text ---------------- */

test("the production text yields each segment's material and grams", () => {
  const one = parseMaterialText("PLA 6.44g · 34min");
  assert.deepEqual(one, [{ material: "PLA", grams: 6.44 }]);
  const two = parseMaterialText("Case PLA 11g · 34min, Curved Text PLA 5g · 31min");
  assert.equal(two.length, 2);
  assert.deepEqual(two.map((s) => s.grams), [11, 5]);
});

test("hours in the text do not become grams, and thousands separators are read", () => {
  /* A segment with only a duration has nothing to cost as material. */
  assert.deepEqual(parseMaterialText("PLA 16g · 1 h 5 min").map((s) => s.grams), [16]);
  assert.deepEqual(parseMaterialText("PETG 1,200g · 40min").map((s) => s.grams), [1200]);
});

test("a production text with no grams yields nothing to cost", () => {
  assert.deepEqual(parseMaterialText(""), []);
  assert.deepEqual(parseMaterialText("2 h 56min"), []);
  assert.deepEqual(parseMaterialText(undefined), []);
});

test("a deleted product is costed from the grams and minutes it was quoted at", () => {
  /* Before this, a deleted product cost ₱0 and its whole price read as profit. */
  const line = { qty: 1, unitPrice: 95, productId: "gone", production: "PLA 6.44g · 34min" };
  const cost = quoteLineCost(line, null, RATES2);
  const perGram = RATES2.filaments.find((f) => f.id === "pla").perGram;
  const expected = 6.44 * perGram + (34 / 60) * RATES2.perHour;
  assert.ok(cost > 0, "a deleted product must not cost nothing");
  assert.equal(Math.round(cost * 100) / 100, Math.round(expected * 100) / 100);
});

test("a deleted product with several spools costs each at its own rate", () => {
  const rates = deriveRates({
    filaments: [
      { id: "pla", name: "PLA", spoolPrice: 600, netGrams: 1000 },
      { id: "petg", name: "PETG", spoolPrice: 1500, netGrams: 1000 },
    ],
  });
  const line = { qty: 1, unitPrice: 500, productId: "gone", production: "Body PLA 10g · 30min, Clip PETG 5g · 10min" };
  const cost = quoteLineCost(line, null, rates);
  const pla = rates.filaments.find((f) => f.id === "pla").perGram;
  const petg = rates.filaments.find((f) => f.id === "petg").perGram;
  const expected = 10 * pla + 5 * petg + (40 / 60) * rates.perHour;
  assert.equal(Math.round(cost * 100) / 100, Math.round(expected * 100) / 100);
});

test("a longer spool name is not shadowed by a shorter one", () => {
  /* "PLA" is a prefix of "PLA Matte"; the text names the matte spool. */
  const rates = deriveRates({
    filaments: [
      { id: "pla", name: "PLA", spoolPrice: 600, netGrams: 1000 },
      { id: "matte", name: "PLA Matte", spoolPrice: 1400, netGrams: 1000 },
    ],
  });
  const matte = rates.filaments.find((f) => f.id === "matte").perGram;
  const line = { qty: 1, unitPrice: 500, productId: "gone", production: "PLA Matte 10g · 0min" };
  assert.equal(Math.round(quoteLineCost(line, null, rates) * 100) / 100, Math.round(10 * matte * 100) / 100);
});

test("a deleted product with no readable text still costs nothing, and is reported as custom", () => {
  const line = { qty: 1, unitPrice: 200, productId: "gone", production: "2 h 56min" };
  assert.equal(quoteLineCost(line, null, RATES2), 0);
  const sum = quoteProfitSummary([{ id: "q1", lines: [line] }], () => null, RATES2);
  assert.equal(sum.uncosted, 1, "no grams means no cost at all");
  assert.equal(sum.recovered, 0);
});

test("a line recovered from its text is counted apart from a custom item", () => {
  const gone = { id: "l1", qty: 1, unitPrice: 95, productId: "gone", production: "PLA 6.44g · 34min" };
  const custom = { id: "l2", qty: 1, unitPrice: 50, productId: "" };
  const sum = quoteProfitSummary([{ id: "q1", lines: [gone, custom] }], () => null, RATES2);
  assert.equal(sum.recovered, 1, "the deleted product has a cost again");
  assert.equal(sum.uncosted, 1, "the custom item still has none");
  assert.equal(sum.live, 0, "neither is costed at today's product recipe");
  assert.ok(sum.cost > 0);
});

test("a recorded cost still wins over the quoted text", () => {
  /* The text is a fallback for a line that captured nothing, not a replacement
     for a figure taken while the work was being done. */
  const line = { qty: 1, unitPrice: 95, productId: "p1", production: "PLA 999g · 1min" };
  line.costSnapshot = captureLineCost(SIMPLE_PRODUCT, RATES2);
  assert.equal(quoteLineCost(line, null, RATES2), line.costSnapshot.unitCost);
});

test("profit is value minus cost", () => {
  const quote = { id: "q1", lines: [{ id: "l1", productId: "p1", qty: 10, unitPrice: 500 }] };
  const sum = quoteProfitSummary([quote], (id) => (id === "p1" ? SIMPLE_PRODUCT : null), RATES2);
  assert.equal(sum.count, 1);
  assert.equal(sum.value, 5000);
  assert.ok(sum.cost > 0);
  assert.equal(sum.profit, sum.value - sum.cost);
});

test("an uncosted line counts fully as revenue and is reported, not hidden", () => {
  const quote = { id: "q1", lines: [{ id: "l1", productId: "", qty: 3, unitPrice: 100 }] };
  const sum = quoteProfitSummary([quote], () => null, RATES2);
  assert.equal(sum.value, 300);
  assert.equal(sum.cost, 0);
  assert.equal(sum.profit, 300);
  assert.equal(sum.uncosted, 1);
  /* Not a line "at today's rates": no rate produced a figure for it. Counting it
     as live would promise a cost the shop never computed. */
  assert.equal(sum.live, 0);
});

test("a custom line and a live line are counted apart", () => {
  /* The card reads "N lines at today's rates", and a custom line adds ₱0. If the
     two were pooled, a book of nothing but custom items would claim every line
     was costed at today's rates while the total stayed at zero. */
  const sum = quoteProfitSummary([{
    id: "q1",
    lines: [
      { id: "l1", productId: "p1", qty: 1, unitPrice: 500 },
      { id: "l2", productId: "", qty: 2, unitPrice: 100 },
      { id: "l3", qty: 1, unitPrice: 50 },
    ],
  }], (id) => (id === "p1" ? SIMPLE_PRODUCT : null), RATES2);
  assert.equal(sum.live, 1, "only the line with a product behind it");
  assert.equal(sum.uncosted, 2, "two custom lines, one of them with no productId at all");
});

test("a custom line with zero quantity is counted in neither total", () => {
  const sum = quoteProfitSummary([{
    id: "q1",
    lines: [{ id: "l1", productId: "", qty: 0, unitPrice: 100 }],
  }], () => null, RATES2);
  assert.equal(sum.uncosted, 0);
  assert.equal(sum.live, 0);
});

test("a discounted line earns less without costing less, so profit falls", () => {
  const plain = quoteProfitSummary(
    [{ id: "q1", lines: [{ id: "l1", productId: "p1", qty: 1, unitPrice: 500 }] }],
    () => SIMPLE_PRODUCT, RATES2,
  );
  const cut = quoteProfitSummary(
    [{ id: "q1", lines: [{ id: "l1", productId: "p1", qty: 1, unitPrice: 500, discountPct: 50 }] }],
    () => SIMPLE_PRODUCT, RATES2,
  );
  assert.equal(cut.value, 250);
  assert.equal(cut.cost, plain.cost);
  assert.ok(cut.profit < plain.profit);
});

test("no quotes summarises to zero rather than NaN", () => {
  const sum = quoteProfitSummary([], () => null, RATES2);
  assert.deepEqual(sum, { count: 0, value: 0, cost: 0, profit: 0, uncosted: 0, live: 0, estimated: 0, recovered: 0 });
});

/* ---------------- recorded line cost ---------------- */

const DEARER_PLA = { id: "pla", name: "PLA", spoolPrice: 2000, netGrams: 1000 };
const DEARER_RATES = deriveRates({ filaments: [DEARER_PLA] });

test("a recorded cost survives a spool price change", () => {
  const line = { qty: 2, unitPrice: 500, productId: "p1" };
  line.costSnapshot = captureLineCost(SIMPLE_PRODUCT, RATES2);
  const before = quoteLineCost(line, SIMPLE_PRODUCT, RATES2);
  const after = quoteLineCost(line, SIMPLE_PRODUCT, DEARER_RATES);
  assert.equal(after, before);
  assert.ok(quoteLineCost(line, SIMPLE_PRODUCT, DEARER_RATES) < quoteLineCost({ qty: 2 }, SIMPLE_PRODUCT, DEARER_RATES));
});

test("a recorded cost survives an edit to the product recipe", () => {
  const line = { qty: 2, unitPrice: 500, productId: "p1" };
  line.costSnapshot = captureLineCost(SIMPLE_PRODUCT, RATES2);
  /* Twice the material and twice the machine time. */
  const heavier = Object.assign({}, SIMPLE_PRODUCT, {
    parts: [{ id: "a", name: "Body", minutes: 60, materialId: "pla", grams: 40 }],
  });
  assert.equal(quoteLineCost(line, heavier, RATES2), quoteLineCost(line, SIMPLE_PRODUCT, RATES2));
});

test("a recorded cost survives the product being deleted", () => {
  const line = { qty: 2, unitPrice: 500, productId: "p1" };
  line.costSnapshot = captureLineCost(SIMPLE_PRODUCT, RATES2);
  const recorded = quoteLineCost(line, SIMPLE_PRODUCT, RATES2);
  assert.ok(recorded > 0);
  /* The product is gone, so there is no recipe to cost against. */
  assert.equal(quoteLineCost(line, null, RATES2), recorded);
});

test("a line with no recorded cost still costs at today's rates", () => {
  const line = { qty: 2, productId: "p1" };
  assert.equal(quoteLineCost(line, SIMPLE_PRODUCT, RATES2), pieceCost(SIMPLE_PRODUCT, RATES2).cost * 2);
  assert.equal(lineCostIsSnapshotted(line), false);
  assert.equal(lineCostIsSnapshotted({ productId: "p1", costSnapshot: captureLineCost(SIMPLE_PRODUCT, RATES2) }), true);
});

test("a recorded cost for a different product is ignored", () => {
  const line = { qty: 1, productId: "other", costSnapshot: captureLineCost(SIMPLE_PRODUCT, RATES2) };
  assert.equal(lineCostIsSnapshotted(line), false);
  /* It falls back to the live product rather than applying the wrong capture. */
  assert.equal(quoteLineCost(line, SIMPLE_PRODUCT, RATES2), pieceCost(SIMPLE_PRODUCT, RATES2).cost);
});

test("quantity still multiplies a recorded unit cost", () => {
  const snap = captureLineCost(SIMPLE_PRODUCT, RATES2);
  const one = quoteLineCost({ qty: 1, productId: "p1", costSnapshot: snap }, SIMPLE_PRODUCT, RATES2);
  const three = quoteLineCost({ qty: 3, productId: "p1", costSnapshot: snap }, SIMPLE_PRODUCT, RATES2);
  assert.equal(three, one * 3);
});

test("a total-loss batch records the batch it burned, not a unit price", () => {
  const lossy = Object.assign({}, SIMPLE_PRODUCT, { batchQuantity: 4, successfulQuantity: 0 });
  const snap = captureLineCost(lossy, RATES2);
  assert.equal(snap.totalLoss, true);
  assert.equal(snap.unitCost, null);
  assert.ok(snap.batchCost > 0);
  const line = { qty: 2, productId: "p1", costSnapshot: snap };
  /* Twice the quantity does not double a batch that produced nothing. */
  assert.equal(quoteLineCost(line, lossy, RATES2), snap.batchCost);
});

test("a normal snapshot carries no batch figure", () => {
  /* Every byte is rewritten on every save, so a field only a total-loss line
     reads is not stored on the others. */
  const snap = captureLineCost(SIMPLE_PRODUCT, RATES2);
  assert.equal(snap.totalLoss, false);
  assert.equal("batchCost" in snap, false);
});

test("a total-loss capture with no batch figure is not treated as free", () => {
  /* The shape a missing number would take. Returning 0 here would report the
     line as pure profit, which is what this feature exists to prevent. */
  const broken = { productId: "p1", totalLoss: true, unitCost: null, at: "2026-11-28T00:00:00.000Z" };
  const line = { qty: 1, productId: "p1", costSnapshot: broken };
  assert.equal(lineCostIsSnapshotted(line), false);
  const lossy = Object.assign({}, SIMPLE_PRODUCT, { batchQuantity: 4, successfulQuantity: 0 });
  /* It falls back to the live batch cost rather than costing nothing. */
  assert.equal(quoteLineCost(line, lossy, RATES2), pieceCost(lossy, RATES2).batchCost);
  const sum = quoteProfitSummary([{ id: "q1", lines: [line] }], () => lossy, RATES2);
  assert.equal(sum.live, 1);
});

test("a deleted product with a recorded cost is not reported as uncosted", () => {
  const line = { id: "l1", productId: "p1", qty: 2, unitPrice: 500 };
  line.costSnapshot = captureLineCost(SIMPLE_PRODUCT, RATES2);
  const sum = quoteProfitSummary([{ id: "q1", lines: [line] }], () => null, RATES2);
  assert.equal(sum.uncosted, 0);
  assert.ok(sum.cost > 0);
  assert.equal(sum.live, 0);
});

test("lines still on today's rates are counted", () => {
  const recorded = { id: "l1", productId: "p1", qty: 1, unitPrice: 500 };
  recorded.costSnapshot = captureLineCost(SIMPLE_PRODUCT, RATES2);
  const sum = quoteProfitSummary([{
    id: "q1",
    lines: [recorded, { id: "l2", productId: "p1", qty: 4, unitPrice: 500 }],
  }], () => SIMPLE_PRODUCT, RATES2);
  assert.equal(sum.live, 1);
});

test("a stored recorded cost is not erased by a save that omits it", () => {
  const snap = captureLineCost(SIMPLE_PRODUCT, RATES2);
  const stored = [{ id: "q1", lines: [{ id: "l1", productId: "p1", qty: 1, costSnapshot: snap }] }];
  const incoming = [{ id: "q1", lines: [{ id: "l1", productId: "p1", qty: 1 }] }];
  const merged = mergeQuoteCostSnapshots(stored, incoming);
  assert.deepEqual(merged[0].lines[0].costSnapshot, snap);
});

test("a later recorded cost replaces an earlier one, an earlier one does not", () => {
  const older = Object.assign(captureLineCost(SIMPLE_PRODUCT, RATES2), { at: "2026-01-01T00:00:00.000Z", unitCost: 1 });
  const newer = Object.assign(captureLineCost(SIMPLE_PRODUCT, DEARER_RATES), { at: "2026-06-01T00:00:00.000Z", unitCost: 2 });
  const stored = [{ id: "q1", lines: [{ id: "l1", productId: "p1", costSnapshot: older }] }];

  const forward = mergeQuoteCostSnapshots(stored, [{ id: "q1", lines: [{ id: "l1", productId: "p1", costSnapshot: newer }] }]);
  assert.equal(forward[0].lines[0].costSnapshot.unitCost, 2);

  const backward = mergeQuoteCostSnapshots(
    [{ id: "q1", lines: [{ id: "l1", productId: "p1", costSnapshot: newer }] }],
    [{ id: "q1", lines: [{ id: "l1", productId: "p1", costSnapshot: older }] }],
  );
  assert.equal(backward[0].lines[0].costSnapshot.unitCost, 2);
});

test("a line repointed at another product does not inherit the old cost", () => {
  const snap = captureLineCost(SIMPLE_PRODUCT, RATES2);
  const stored = [{ id: "q1", lines: [{ id: "l1", productId: "p1", costSnapshot: snap }] }];
  const incoming = [{ id: "q1", lines: [{ id: "l1", productId: "p2" }] }];
  const merged = mergeQuoteCostSnapshots(stored, incoming);
  assert.equal(merged[0].lines[0].costSnapshot, undefined);
});

test("a quotation with no recorded costs merges untouched", () => {
  const stored = [{ id: "q1", lines: [{ id: "l1", productId: "p1" }] }];
  const incoming = [{ id: "q1", lines: [{ id: "l1", productId: "p1" }] }];
  assert.deepEqual(mergeQuoteCostSnapshots(stored, incoming), incoming);
});

/* ---------------- explicit snapshot of saved orders ---------------- */

const findP1 = (id) => (id === "p1" ? SIMPLE_PRODUCT : null);

test("saves the cost on saved orders that have none", () => {
  const quotes = [
    { id: "q1", lines: [{ id: "l1", productId: "p1", qty: 2, unitPrice: 500 }] },
    { id: "q2", lines: [{ id: "l2", productId: "p1", qty: 1, unitPrice: 500 }] },
  ];
  const result = snapshotQuoteCosts(quotes, findP1, RATES2);
  assert.equal(result.captured, 2);
  assert.ok(result.quotes[0].lines[0].costSnapshot);
  assert.ok(result.quotes[1].lines[0].costSnapshot);
  /* The figure is the one those rates produce, not a later one. */
  assert.equal(result.quotes[0].lines[0].costSnapshot.unitCost, pieceCost(SIMPLE_PRODUCT, RATES2).cost);
});

test("uses the rates it is given, which is how the pre-edit figure is kept", () => {
  const quotes = [{ id: "q1", lines: [{ id: "l1", productId: "p1", qty: 1, unitPrice: 500 }] }];
  const cheap = snapshotQuoteCosts(quotes, findP1, RATES2);
  const dear = snapshotQuoteCosts(quotes, findP1, DEARER_RATES);
  assert.notEqual(cheap.quotes[0].lines[0].costSnapshot.unitCost, dear.quotes[0].lines[0].costSnapshot.unitCost);
  /* The cost after the snapshot follows the snapshot, not whichever rates are
     live now. */
  const line = cheap.quotes[0].lines[0];
  assert.equal(quoteLineCost(line, SIMPLE_PRODUCT, DEARER_RATES), quoteLineCost(line, SIMPLE_PRODUCT, RATES2));
});

test("a line that already has a cost is not re-captured", () => {
  const existing = captureLineCost(SIMPLE_PRODUCT, DEARER_RATES);
  const quotes = [{ id: "q1", lines: [{ id: "l1", productId: "p1", qty: 1, costSnapshot: existing }] }];
  const result = snapshotQuoteCosts(quotes, findP1, RATES2);
  assert.equal(result.captured, 0);
  assert.deepEqual(result.quotes[0].lines[0].costSnapshot, existing);
});

test("an order already on the slot being updated is not filled at the old rates", () => {
  const quotes = [
    { id: "on", rateSetId: "slot", lines: [{ id: "l1", productId: "p1", qty: 1, unitPrice: 500 }] },
    { id: "off", lines: [{ id: "l2", productId: "p1", qty: 1, unitPrice: 500 }] },
  ];
  const result = snapshotQuoteCosts(quotes, findP1, RATES2, "slot");
  assert.equal(result.quotes[0].lines[0].costSnapshot, undefined);
  assert.ok(result.quotes[1].lines[0].costSnapshot);
  assert.equal(result.captured, 1);
});

test("a line whose product is gone is left alone rather than invented", () => {
  const quotes = [{ id: "q1", lines: [{ id: "l1", productId: "missing", qty: 1, unitPrice: 500 }] }];
  const result = snapshotQuoteCosts(quotes, findP1, RATES2);
  assert.equal(result.captured, 0);
  assert.equal(result.quotes[0].lines[0].costSnapshot, undefined);
});

test("a custom line with no product is skipped", () => {
  const quotes = [{ id: "q1", lines: [{ id: "l1", productId: "", qty: 1, unitPrice: 500 }] }];
  const result = snapshotQuoteCosts(quotes, findP1, RATES2);
  assert.equal(result.captured, 0);
});

test("a saved order with no snapshot stops being counted as live", () => {
  const quotes = [{ id: "q1", lines: [{ id: "l1", productId: "p1", qty: 2, unitPrice: 500 }] }];
  assert.equal(quoteProfitSummary(quotes, findP1, RATES2).live, 1);
  const result = snapshotQuoteCosts(quotes, findP1, RATES2);
  assert.equal(quoteProfitSummary(result.quotes, findP1, DEARER_RATES).live, 0);
});

test("an empty book snapshots nothing and keeps its shape", () => {
  const result = snapshotQuoteCosts([], findP1, RATES2);
  assert.equal(result.captured, 0);
  assert.deepEqual(result.quotes, []);
});

/* ---------------- what produced a capture ---------------- */

test("a capture records the rates that produced it", () => {
  const snap = captureLineCost(SIMPLE_PRODUCT, RATES2);
  assert.ok(snap.basis, "a basis is attached");
  /* The shop-wide rate is the one a reader asks about first. */
  assert.equal(typeof snap.basis.perGram.pla, "number");
});

test("the basis names electricity, so two figures an hour apart can be told apart", () => {
  /* A product with machine minutes, so the rate actually moves the cost. */
  const printed = {
    ...SIMPLE_PRODUCT,
    parts: [{ id: "a", name: "Body", minutes: 120, materialId: "pla", grams: 20 }],
    printerId: "printer",
  };
  const printers = [{ id: "printer", name: "A1", watts: 350, purchasePrice: 30000, lifeHours: 5000, maintPerHour: 2 }];
  const a = captureLineCost(printed, deriveRates({ filaments: [PLA], printers, kwh: 17 }));
  const b = captureLineCost(printed, deriveRates({ filaments: [PLA], printers, kwh: 18 }));
  assert.equal(a.basis.kwh, 17);
  assert.equal(b.basis.kwh, 18);
  assert.notEqual(a.unitCost, b.unitCost, "a higher rate costs more");
  assert.match(costBasisText(a), /17/);
  assert.match(costBasisText(b), /18/);
});

test("only the spools the product uses are recorded", () => {
  const rates = deriveRates({
    filaments: [
      { id: "pla", name: "PLA", spoolPrice: 600, netGrams: 1000 },
      { id: "petg", name: "PETG", spoolPrice: 900, netGrams: 1000 },
    ],
  });
  const basis = costBasisFor(SIMPLE_PRODUCT, rates);
  assert.ok(basis.perGram.pla, "the spool it uses is kept");
  assert.equal(basis.perGram.petg, undefined, "the spool it never touches is not");
});

test("a capture with no basis still reads cleanly", () => {
  /* One taken before bases existed. The honest answer is nothing, not a guess. */
  assert.equal(costBasisText({ unitCost: 10 }), "");
  assert.equal(costBasisText(null), "");
  const snap = captureLineCost(SIMPLE_PRODUCT, RATES2);
  assert.ok(costBasisText(snap).length > 0);
});

test("the basis reads in plain words", () => {
  const text = costBasisText(
    { basis: { kwh: 18, perHour: 30, wastePct: 5, perGram: { pla: 0.00063 } } },
    (id) => (id === "pla" ? "PLA" : id),
  );
  assert.match(text, /electricity ₱18\/kWh/);
  assert.match(text, /machine ₱30\/h/);
  assert.match(text, /waste 5%/);
  assert.match(text, /PLA ₱0\.0006\/g/);
});

test("a backfilled figure is marked as an estimate", () => {
  /* An order saved before costs were recorded has no figure of its own. Filling
     one in from today's rates is a guess, and the Customers cards have to be
     able to say so. */
  const quotes = [{ id: "q1", lines: [{ id: "l1", productId: "p1", qty: 2, unitPrice: 500 }] }];
  const result = snapshotQuoteCosts(quotes, findP1, RATES2);
  assert.equal(result.quotes[0].lines[0].costSnapshot.estimated, true);
});

test("a figure captured while the line was being made is not an estimate", () => {
  const live = captureLineCost(SIMPLE_PRODUCT, RATES2);
  assert.equal("estimated" in live, false);
});

test("the summary counts estimates apart from lines on live rates", () => {
  const live = { id: "l1", productId: "p1", qty: 1, unitPrice: 500 };
  const guess = { id: "l2", productId: "p1", qty: 1, unitPrice: 500, costSnapshot: captureLineCost(SIMPLE_PRODUCT, RATES2, { estimated: true }) };
  const real = { id: "l3", productId: "p1", qty: 1, unitPrice: 500, costSnapshot: captureLineCost(SIMPLE_PRODUCT, RATES2) };
  const sum = quoteProfitSummary([{ id: "q1", lines: [live, guess, real] }], findP1, RATES2);
  assert.equal(sum.live, 1, "one line has no figure at all");
  assert.equal(sum.estimated, 1, "one was filled in after the fact");
});

test("an estimated figure still holds across a rate change", () => {
  /* It is a guess about which rates applied, but once recorded it does not keep
     moving — otherwise it would be no better than the live estimate. */
  const snap = captureLineCost(SIMPLE_PRODUCT, RATES2, { estimated: true });
  const line = { qty: 2, productId: "p1", costSnapshot: snap };
  assert.equal(quoteLineCost(line, SIMPLE_PRODUCT, DEARER_RATES), quoteLineCost(line, SIMPLE_PRODUCT, RATES2));
});

/* ---------------- saved rate sets ---------------- */

const KWH16 = { filaments: [PLA], kwh: 16, wastePct: 5 };
const KWH17 = { filaments: [PLA], kwh: 17, wastePct: 5 };
const KWH18 = { filaments: [PLA], kwh: 18, wastePct: 5 };

test("a rate set copies the rates it was saved with", () => {
  const set = upsertRateSet([], KWH17, "Nov increase").set;
  assert.equal(set.name, "Nov increase");
  assert.equal(set.inputs.kwh, 17);
  assert.ok(set.id);
});

test("saving the same rates twice does not create a second set", () => {
  const first = upsertRateSet([], KWH17, "Nov increase");
  const again = upsertRateSet(first.rateSets, KWH17, "");
  assert.equal(again.rateSets.length, 1);
  assert.equal(again.added, false);
});

test("the same rates under a new name keeps one entry and renames it", () => {
  /* The name is part of what identifies a slot, so renaming goes through the slot
     it names rather than through the figures: this is what the flow's Rename does. */
  const first = upsertRateSet([], KWH17, "Nov increase");
  const named = upsertRateSet(first.rateSets, KWH17, "Electricity hike", first.rateSets[0].id);
  assert.equal(named.rateSets.length, 1);
  assert.equal(named.rateSets[0].name, "Electricity hike");
});

test("different rates make different sets", () => {
  let sets = upsertRateSet([], KWH16, "").rateSets;
  sets = upsertRateSet(sets, KWH17, "").rateSets;
  sets = upsertRateSet(sets, KWH18, "").rateSets;
  assert.equal(sets.length, 3);
  assert.deepEqual(sets.map((s) => s.inputs.kwh), [16, 17, 18]);
});

test("a set is labelled by its figures when it has no name", () => {
  const set = upsertRateSet([], KWH17, "").set;
  assert.match(rateSetLabel(set), /17/);
});

test("a set can be found again by its rates", () => {
  const sets = upsertRateSet([], KWH17, "Nov").rateSets;
  assert.equal(findRateSetFor(sets, KWH17).name, "Nov");
  assert.equal(findRateSetFor(sets, KWH18), null);
});

test("a set costs a product the way its own rates do", () => {
  const set = upsertRateSet([], KWH18, "").set;
  const rates = ratesFromSet(set);
  assert.equal(rates.kwh, 18);
});

/* The user's scenario: A and B made at 18, C made at 17, then swapped. */
test("a quote can be re-costed at another set, and keeps the figure it had", () => {
  const set18 = upsertRateSet([], KWH18, "").set;
  const set17 = upsertRateSet([], KWH17, "").set;
  /* A product with machine minutes, so the electricity rate actually moves its
     cost. A product with no print time would be unaffected by any kWh rate. */
  const printed = {
    ...SIMPLE_PRODUCT,
    id: "p2",
    parts: [{ id: "a", name: "Body", minutes: 120, materialId: "pla", grams: 20 }],
    printerId: "printer",
  };
  const withPrinter = (i) => ({ ...i, printers: [{ id: "printer", name: "A1", watts: 350, purchasePrice: 30000, lifeHours: 5000, maintPerHour: 2 }] });
  const s18 = upsertRateSet([], withPrinter(KWH18), "").set;
  const s17 = upsertRateSet([], withPrinter(KWH17), "").set;

  const quote = {
    id: "qA",
    lines: [{ id: "l1", productId: "p2", qty: 5, unitPrice: 500, costSnapshot: captureLineCost(printed, ratesFromSet(s18)), costHistory: [] }],
  };
  const at18 = quote.lines[0].costSnapshot.unitCost;

  const moved = recostQuoteAtSet(quote, s17, () => printed);
  assert.equal(moved.changed, 1);
  assert.notEqual(moved.quote.lines[0].costSnapshot.unitCost, at18, "a lower electricity rate costs less");
  assert.equal(moved.quote.rateSetId, s17.id);
  /* The figure it had is still readable. */
  assert.equal(moved.quote.lines[0].costHistory[0].unitCost, at18);
});

test("re-costing does not touch the price the buyer pays", () => {
  const set17 = upsertRateSet([], KWH17, "").set;
  const quote = { id: "qA", lines: [{ id: "l1", productId: "p1", qty: 5, unitPrice: 500, costSnapshot: captureLineCost(SIMPLE_PRODUCT, RATES2) }] };
  const moved = recostQuoteAtSet(quote, set17, () => SIMPLE_PRODUCT);
  assert.equal(moved.quote.lines[0].unitPrice, 500);
  assert.equal(moved.quote.lines[0].qty, 5);
});

test("a line whose product is gone keeps the cost it had", () => {
  const set17 = upsertRateSet([], KWH17, "").set;
  const snap = captureLineCost(SIMPLE_PRODUCT, RATES2);
  const quote = { id: "qA", lines: [{ id: "l1", productId: "gone", qty: 1, unitPrice: 500, costSnapshot: snap }] };
  const moved = recostQuoteAtSet(quote, set17, () => null);
  assert.equal(moved.changed, 0);
  assert.deepEqual(moved.quote.lines[0].costSnapshot, snap);
});

test("updating a slot recosts the orders that name it and keeps the old figure", () => {
  const withPrinter = (kwh) => ({
    filaments: [PLA],
    kwh: kwh,
    printers: [{ id: "printer", name: "A1", watts: 350, purchasePrice: 30000, lifeHours: 5000, maintPerHour: 2 }],
  });
  const printed = {
    ...SIMPLE_PRODUCT,
    id: "p2",
    parts: [{ id: "a", name: "Body", minutes: 120, materialId: "pla", grams: 20 }],
    printerId: "printer",
  };
  const idle = {
    ...SIMPLE_PRODUCT,
    id: "p3",
    parts: [{ id: "a", name: "Body", minutes: 0, materialId: "pla", grams: 20 }],
  };
  const before = upsertRateSet([], withPrinter(17), "Before").set;
  const after = upsertRateSet([], withPrinter(30), "After", before.id).set;
  const other = upsertRateSet([], withPrinter(17), "Other").set;
  const find = (id) => (id === "p2" ? printed : id === "p3" ? idle : null);
  const named = {
    id: "on",
    rateSetId: before.id,
    lines: [
      { id: "moved", productId: "p2", qty: 2, unitPrice: 500, costSnapshot: captureLineCost(printed, ratesFromSet(before)) },
      { id: "still", productId: "p3", qty: 1, unitPrice: 80, costSnapshot: captureLineCost(idle, ratesFromSet(before)) },
    ],
  };
  const elsewhere = {
    id: "off",
    rateSetId: other.id,
    lines: [{ id: "other", productId: "p2", qty: 1, unitPrice: 500, costSnapshot: captureLineCost(printed, ratesFromSet(other)) }],
  };
  const was = named.lines[0].costSnapshot.unitCost;
  const idleCost = named.lines[1].costSnapshot.unitCost;
  const otherCost = elsewhere.lines[0].costSnapshot.unitCost;
  const result = recostQuotesNamedAtSet([named, elsewhere], after, find);
  assert.equal(result.recosted, 1);
  assert.equal(result.quotes[1], elsewhere, "an order on another slot is not rewritten");
  const moved = result.quotes[0].lines[0];
  const still = result.quotes[0].lines[1];
  assert.notEqual(moved.costSnapshot.unitCost, was);
  assert.equal(moved.costHistory[0].unitCost, was);
  assert.equal(moved.unitPrice, 500);
  assert.equal(still.costSnapshot.unitCost, idleCost);
  assert.equal(still.costHistory, undefined);
  assert.equal(elsewhere.lines[0].costSnapshot.unitCost, otherCost);
});

test("rate sets merge as a union, so a stale page cannot erase the library", () => {
  const stored = upsertRateSet([], KWH17, "Nov").rateSets;
  const merged = mergeRateSets(stored, []);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].name, "Nov");
});

test("the same rates saved on two devices do not appear twice", () => {
  const a = upsertRateSet([], KWH17, "Nov").rateSets;
  const b = upsertRateSet([], KWH17, "Nov").rateSets;
  /* Different ids, identical figures and name. */
  assert.notEqual(a[0].id, b[0].id);
  const merged = mergeRateSets(a, b);
  assert.equal(merged.length, 1, "one entry, not two identical ones");
  /* The stored id wins, so a quote pointing at either still resolves. */
  assert.equal(merged[0].id, a[0].id);
});

/* ---------------- rate slots: the flow, the product half, and the gaps ------- */

const SPOOL = (spoolPrice, id = "pla", name = "PLA") => ({ id, name, spoolPrice, netGrams: 1000 });
const SLOT_RATES = (spoolPrice, kwh = 16) => ({ kwh, wastePct: 5, filaments: [SPOOL(spoolPrice)] });

test("updating a slot replaces its figures and keeps its id", () => {
  const saved = upsertRateSet([], SLOT_RATES(800), "Dec2026").rateSets;
  const id = saved[0].id;
  const out = upsertRateSet(saved, SLOT_RATES(900), "", id).rateSets;
  assert.equal(out.length, 1);
  assert.equal(out[0].id, id, "quotes may point at this id");
  assert.equal(out[0].inputs.filaments[0].spoolPrice, 900);
});

test("updating a slot keeps its name when none is given", () => {
  const saved = upsertRateSet([], SLOT_RATES(800), "Dec2026").rateSets;
  const out = upsertRateSet(saved, SLOT_RATES(900), "", saved[0].id).rateSets;
  assert.equal(out[0].name, "Dec2026", "an update must not drop the shop's name");
});

test("updating a slot with a name renames it in the same entry", () => {
  const saved = upsertRateSet([], SLOT_RATES(800), "Dec2026").rateSets;
  const out = upsertRateSet(saved, SLOT_RATES(900), "December 2026", saved[0].id).rateSets;
  assert.equal(out.length, 1);
  assert.equal(out[0].name, "December 2026");
});

test("updating a slot moves its date forward", () => {
  const saved = upsertRateSet([], SLOT_RATES(800), "Dec2026").rateSets;
  const before = saved[0].at;
  const out = upsertRateSet(saved, SLOT_RATES(900), "", saved[0].id).rateSets;
  assert.ok(Date.parse(out[0].at) >= Date.parse(before));
});

test("updating a slot that is gone re-appends it under the id the page intended", () => {
  const out = upsertRateSet([], SLOT_RATES(800), "Dec2026", "rs-fixed").rateSets;
  assert.equal(out.length, 1);
  assert.equal(out[0].id, "rs-fixed");
});

test("a rename survives a merge", () => {
  /* The failing case that started this: two entries sharing one id. */
  const saved = upsertRateSet([], SLOT_RATES(800), "").rateSets;
  const renamed = upsertRateSet(saved, SLOT_RATES(800), "Rates 30 Nov", saved[0].id).rateSets;
  assert.equal(mergeRateSets(saved, renamed).length, 1);
});

test("an overwrite survives a merge with the new figures, not the old", () => {
  const saved = upsertRateSet([], SLOT_RATES(800), "Dec2026").rateSets;
  const edited = upsertRateSet(saved, SLOT_RATES(950), "", saved[0].id).rateSets;
  const merged = mergeRateSets(saved, edited);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].inputs.filaments[0].spoolPrice, 950);
});

test("two slots with the same figures under different names stay two", () => {
  let sets = upsertRateSet([], SLOT_RATES(800), "A").rateSets;
  sets = upsertRateSet(sets, SLOT_RATES(800), "B").rateSets;
  assert.equal(sets.length, 2, "the name is part of what identifies a slot");
  assert.equal(mergeRateSets(sets, sets).length, 2);
});

test("a deleted slot stays deleted when a page that still holds it saves", () => {
  const saved = upsertRateSet([], SLOT_RATES(800), "Dec2026").rateSets;
  const id = saved[0].id;
  const merged = mergeRateSets(saved, saved, { deletedIds: [id] });
  assert.equal(merged.length, 0);
});

const capRow = (i) => {
  /* A strictly increasing date per row: the cap evicts by age, so a repeated date
     would make which slot is oldest depend on sort stability rather than on the
     rule under test. */
  const at = new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString();
  return { id: "rs" + i, name: "slot" + i, at, inputs: { kwh: i, filaments: [SPOOL(800)] } };
};

test("a slot a saved quote points at is not evicted by the cap", () => {
  /* Built past the cap directly, because `upsertRateSet` has already trimmed:
     this is the `mergeRateSets` rule under test, and the merge is what runs on
     every write. */
  const rows = [];
  for (let i = 0; i < RATE_SET_LIMIT + 4; i++) rows.push(capRow(i));
  const quotedId = rows[0].id;
  const merged = mergeRateSets(rows, rows, { referencedIds: [quotedId] });
  assert.equal(merged.length, RATE_SET_LIMIT);
  assert.ok(merged.some((s) => s.id === quotedId), "the quoted basis survives");
});

test("the cap still drops the oldest when nothing points at it", () => {
  const rows = [];
  for (let i = 0; i < RATE_SET_LIMIT + 4; i++) rows.push(capRow(i));
  const oldestId = rows[0].id;
  const merged = mergeRateSets(rows, rows);
  assert.equal(merged.length, RATE_SET_LIMIT);
  assert.ok(!merged.some((s) => s.id === oldestId));
});

test("a slot keeps no pricePerKg alias, which could become the rate", () => {
  const slot = rateSetInputs({ pricePerKg: 5000, filaments: [SPOOL(800)] });
  assert.equal(Object.prototype.hasOwnProperty.call(slot, "pricePerKg"), false);
});

test("two saves with the same electricity but different labour are two slots", () => {
  const product = (laborCost) => ({ id: "p1", name: "Case", laborCost });
  const a = upsertRateSet([], SLOT_RATES(800), "A", "", [productRateSet(product(20))]).rateSets;
  const b = upsertRateSet(a, SLOT_RATES(800), "B", "", [productRateSet(product(25))]).rateSets;
  assert.equal(b.length, 2);
});

/* The product half */

test("a slot's product half keeps the costing fields and drops the definition", () => {
  const row = productRateSet({
    id: "p1", name: "Case", laborCost: 20, laborBasis: "per_batch",
    design: 1, hardware: 2, finishing: 3, packaging: 4,
    otherCosts: [{ id: "o1", name: "Insert", amount: 10 }],
    batchQuantity: 10, successfulQuantity: 8, printerId: "printer",
    isPrintText: true, showInOrderForm: true, roundPrice: true,
  });
  assert.equal(row.laborCost, 20);
  assert.equal(row.laborBasis, "per_batch");
  assert.equal(row.otherCosts[0].amount, 10);
  assert.equal(Object.prototype.hasOwnProperty.call(row.otherCosts[0], "name"), false);
  assert.equal(row.batchQuantity, 10);
  assert.equal(row.successfulQuantity, 8);
  for (const gone of ["isPrintText", "showInOrderForm", "roundPrice"]) {
    assert.equal(Object.prototype.hasOwnProperty.call(row, gone), false, gone + " is not a rate");
  }
});

test("a slot's display label is kept, so a deleted product can still be named", () => {
  const row = productRateSet({ id: "p1", name: "Katinko Case" });
  assert.equal(row.label, "Katinko Case");
});

test("a label is not part of the fingerprint, so a rename is not a rate change", () => {
  const before = productRateSet({ id: "p1", name: "Old name", laborCost: 20 });
  const after = productRateSet({ id: "p1", name: "New name", laborCost: 20 });
  assert.equal(
    JSON.stringify(productRateSetFingerprint([before])),
    JSON.stringify(productRateSetFingerprint([after])),
  );
});

test("an assembly minute is not in a slot: no price reads it", () => {
  const row = productRateSet({ id: "p1", parts: [{ id: "t1", minutes: 60, assemblyMin: 5 }] });
  assert.equal(row.parts[0].minutes, 60);
  assert.equal(Object.prototype.hasOwnProperty.call(row.parts[0], "assemblyMin"), false);
});

/* Applying a slot back */

test("applying a slot restores labour, grams, minutes and each other amount", () => {
  const product = {
    id: "p1", name: "Case", laborCost: 99, design: 0, hardware: 0, finishing: 0, packaging: 0,
    otherCosts: [{ id: "o1", name: "Insert", amount: 0 }],
    batchQuantity: 12, successfulQuantity: 12,
    materialRequirements: [{ id: "m1", materialId: "pla", grams: 1, measurementBasis: "per_unit" }],
    parts: [{ id: "t1", minutes: 1, measurementBasis: "per_unit" }],
  };
  const saved = productRateSet({
    ...product, laborCost: 20,
    otherCosts: [{ id: "o1", name: "Insert", amount: 10 }],
    materialRequirements: [{ id: "m1", materialId: "pla", grams: 20, measurementBasis: "per_unit" }],
    parts: [{ id: "t1", minutes: 60, measurementBasis: "per_unit" }],
  });
  const out = productsWithRateSet([product], [saved])[0];
  assert.equal(out.laborCost, 20);
  assert.equal(out.materialRequirements[0].grams, 20);
  assert.equal(out.parts[0].minutes, 60);
  assert.equal(out.otherCosts[0].amount, 10);
});

test("applying a slot leaves the product's name and flags alone", () => {
  const product = { id: "p1", name: "Case", isPrintText: true, roundPrice: true, showInOrderForm: true, laborCost: 1 };
  const saved = productRateSet({ ...product, name: "Other name", laborCost: 20 });
  const out = productsWithRateSet([product], [saved])[0];
  assert.equal(out.name, "Case");
  assert.equal(out.isPrintText, true);
  assert.equal(out.roundPrice, true);
  assert.equal(out.showInOrderForm, true);
});

test("applying a slot never writes its label onto a live product", () => {
  const product = { id: "p1", name: "Live name", laborCost: 1 };
  const saved = { ...productRateSet({ id: "p1", name: "Slot label", laborCost: 20 }) };
  const out = productsWithRateSet([product], [saved])[0];
  assert.equal(out.name, "Live name");
});

test("applying a slot leaves a product it does not name at its own figures", () => {
  const product = { id: "p2", name: "Later", laborCost: 7 };
  const saved = productRateSet({ id: "p1", laborCost: 20 });
  const out = productsWithRateSet([product], [saved]);
  assert.equal(out.length, 1);
  assert.equal(out[0].laborCost, 7);
});

test("applying a slot does not resurrect a product the shop deleted", () => {
  const saved = productRateSet({ id: "gone", laborCost: 20 });
  const out = productsWithRateSet([], [saved]);
  assert.deepEqual(out, []);
});

test("an other line the slot does not carry is gone, because removal moves the cost", () => {
  const product = {
    id: "p1", otherCosts: [{ id: "o1", name: "A", amount: 10 }, { id: "o2", name: "B", amount: 7 }],
  };
  const saved = productRateSet({ id: "p1", otherCosts: [{ id: "o1", name: "A", amount: 10 }] });
  const out = productsWithRateSet([product], [saved])[0];
  assert.deepEqual(out.otherCosts.map((l) => l.id), ["o1"]);
  assert.equal(out.other, 10);
});

test("applying a slot keeps each other line's name when the id matches", () => {
  const product = {
    id: "p1",
    otherCosts: [{ id: "o1", name: "Cabochon glass", amount: 0 }],
  };
  const saved = productRateSet({
    id: "p1",
    otherCosts: [{ id: "o1", name: "ignored by the slot", amount: 25 }],
  });
  const out = productsWithRateSet([product], [saved])[0];
  assert.equal(out.otherCosts[0].amount, 25);
  assert.equal(out.otherCosts[0].name, "Cabochon glass");
});

test("an other line only the slot has arrives with an empty name", () => {
  const product = { id: "p1", otherCosts: [{ id: "o1", name: "Existing", amount: 10 }] };
  const saved = productRateSet({
    id: "p1",
    otherCosts: [{ id: "o2", name: "New from slot", amount: 7 }],
  });
  const out = productsWithRateSet([product], [saved])[0];
  assert.deepEqual(out.otherCosts.map((l) => l.id), ["o2"]);
  assert.equal(out.otherCosts[0].name, "");
  assert.equal(out.otherCosts[0].amount, 7);
});

/* Measured against the Products tab: Dec carries o2 ("Buffer"), Nov does not.
   Opening Nov used to drop the name with the row; opening Dec again brought the
   amount back blank. Names are product data, so a line the shop already named
   must keep that name across a round trip through a slot that omits it. */
test("an other line's name survives a slot that omits it and comes back", () => {
  const live = [{
    id: "p1",
    otherCosts: [
      { id: "o1", name: "Katinko 2", amount: 15 },
      { id: "o2", name: "Buffer", amount: 5 },
    ],
  }];
  const dec = [productRateSet({
    id: "p1",
    otherCosts: [
      { id: "o1", amount: 15 },
      { id: "o2", amount: 5 },
    ],
  })];
  const nov = [productRateSet({
    id: "p1",
    otherCosts: [{ id: "o1", amount: 15 }],
  })];
  const onNov = productsWithRateSet(live, nov);
  assert.deepEqual(onNov[0].otherCosts.map((l) => l.id), ["o1"]);
  const back = productsWithRateSet(onNov, dec)[0];
  assert.equal(back.otherCosts.find((l) => l.id === "o1").name, "Katinko 2");
  assert.equal(back.otherCosts.find((l) => l.id === "o2").name, "Buffer");
  assert.equal(back.otherCosts.find((l) => l.id === "o2").amount, 5);
});

/* normalizeProduct rebuilds a product from a fixed field list. If it drops
   otherCostNames, a reload while Nov is open forgets Buffer and Dec comes back
   blank — the same bug as before, one save later. */
test("parked other names still apply after a reload that kept only otherCostNames", () => {
  const afterNov = {
    id: "p1",
    otherCosts: [{ id: "o1", name: "Katinko 2", amount: 15 }],
    otherCostNames: { o1: "Katinko 2", o2: "Buffer" },
  };
  const kept = otherCostNamesFrom({
    otherCosts: afterNov.otherCosts,
    otherCostNames: afterNov.otherCostNames,
  });
  assert.equal(kept.o2, "Buffer");
  const reloaded = {
    id: "p1",
    otherCosts: afterNov.otherCosts,
    otherCostNames: kept,
  };
  const dec = [productRateSet({
    id: "p1",
    otherCosts: [
      { id: "o1", amount: 15 },
      { id: "o2", amount: 5 },
    ],
  })];
  const back = productsWithRateSet([reloaded], dec)[0];
  assert.equal(back.otherCosts.find((l) => l.id === "o2").name, "Buffer");
});

test("a slot missing its products half takes a baseline from the live catalogue", () => {
  const live = [{
    id: "p1",
    name: "Case",
    otherCosts: [{ id: "o1", name: "Insert", amount: 15 }],
  }];
  const empty = {
    id: "rs1",
    name: "2026 Nov",
    inputs: rateSetInputs(SLOT_RATES(800)),
    products: [],
  };
  const filled = withProductBaseline(empty, live);
  assert.equal(filled.products.length, 1);
  assert.deepEqual(
    filled.products[0].otherCosts.map((l) => [l.id, l.amount]),
    [["o1", 15]],
  );
  assert.equal(empty.products.length, 0);
});

test("a slot that already has products is left alone by the baseline helper", () => {
  const live = [{ id: "p1", otherCosts: [{ id: "o1", amount: 99 }] }];
  const slot = {
    id: "rs1",
    products: [productRateSet({ id: "p1", otherCosts: [{ id: "o1", amount: 15 }] })],
  };
  const out = withProductBaseline(slot, live);
  assert.equal(out.products[0].otherCosts[0].amount, 15);
  assert.equal(out, slot);
});

test("upsertRateSet stores a copy of products so two slots never share one array", () => {
  const rows = [productRateSet({
    id: "p1",
    otherCosts: [{ id: "o1", amount: 15 }],
  })];
  const first = upsertRateSet([], SLOT_RATES(800), "Nov", "", rows).rateSets;
  const second = upsertRateSet(first, SLOT_RATES(900), "Dec", "", rows).rateSets;
  const nov = findRateSetById(second, first[0].id);
  const dec = second.find((s) => s.name === "Dec");
  dec.products[0].otherCosts.push({ id: "o2", amount: 5 });
  assert.equal(nov.products[0].otherCosts.length, 1);
});

test("applying a slot never removes a material or part row from a live product", () => {
  const product = {
    id: "p1",
    materialRequirements: [{ id: "m1", materialId: "pla", grams: 5 }, { id: "m2", materialId: "pla", grams: 9 }],
    parts: [{ id: "t1", minutes: 10 }, { id: "t2", minutes: 20 }],
  };
  const saved = productRateSet({ id: "p1", materialRequirements: [{ id: "m1", materialId: "pla", grams: 1 }], parts: [{ id: "t1", minutes: 1 }] });
  const out = productsWithRateSet([product], [saved])[0];
  assert.equal(out.materialRequirements.length, 2);
  assert.equal(out.parts.length, 2);
});

/* The inputs half */

test("applying a slot sets spool prices and keeps the palette", () => {
  const live = { filaments: [{ id: "pla", name: "PLA", spoolPrice: 500, netGrams: 1000, colors: [{ name: "Black", hex: "#000000" }] }] };
  const slot = rateSetInputs({ filaments: [SPOOL(900)] });
  const out = inputsWithRateSet(live, slot);
  assert.equal(out.filaments[0].spoolPrice, 900);
  assert.equal(out.filaments[0].colors.length, 1);
  assert.equal(out.filaments[0].colors[0].name, "Black");
});

test("applying a slot leaves a spool it does not name at its current price", () => {
  const live = { filaments: [SPOOL(800, "pla", "PLA"), SPOOL(500, "petg", "PETG")] };
  const slot = rateSetInputs({ filaments: [SPOOL(900)] });
  const out = inputsWithRateSet(live, slot);
  assert.equal(out.filaments.find((f) => f.id === "petg").spoolPrice, 500);
});

test("applying a slot adds a spool the library does not have", () => {
  const live = { filaments: [SPOOL(800)] };
  const slot = rateSetInputs({ filaments: [SPOOL(900), SPOOL(700, "tpu", "TPU")] });
  const out = inputsWithRateSet(live, slot);
  assert.ok(out.filaments.some((f) => f.id === "tpu"));
});

test("applying a slot derives pricePerKg from the spool, not from a stale alias", () => {
  const live = { pricePerKg: 800, filaments: [SPOOL(800)] };
  const slot = { kwh: 16, pricePerKg: 5000, filaments: [SPOOL(900)] };
  const out = inputsWithRateSet(live, slot);
  assert.equal(out.pricePerKg, 900);
});

test("rateSetInputs converts targetMarginPct to targetMarkupPct", () => {
  const copy = rateSetInputs({ targetMarginPct: 55, taxPct: 0, filaments: [], printers: [] });
  assert.equal(Object.prototype.hasOwnProperty.call(copy, "targetMarginPct"), false);
  assert.ok(Math.abs(copy.targetMarkupPct - 122.22222222222223) < 1e-9);
});

test("converted live inputs and matching rate set stay fingerprint-equal", () => {
  const live = rateSetInputs({ targetMarginPct: 55, kwh: 16, wastePct: 5, filaments: [], printers: [] });
  const slot = rateSetInputs({ targetMarkupPct: live.targetMarkupPct, kwh: 16, wastePct: 5, filaments: [], printers: [] });
  assert.equal(rateSetFingerprint(live), rateSetFingerprint(slot));
});

test("rateSetDigest reports targetMarkupPct", () => {
  const d = rateSetDigest({ inputs: { targetMarginPct: 75 } });
  assert.equal(d.calculator.targetMarkupPct, 300);
});

/* Viewing */

test("a digest lists every spool and product the slot holds", () => {
  const slot = {
    id: "rs1", name: "Dec2026", at: "2026-11-30T00:00:00.000Z",
    inputs: rateSetInputs({ kwh: 17, filaments: [SPOOL(800), SPOOL(700, "pla2", "PLA+")] }),
    products: [productRateSet({ id: "p1", name: "A" }), productRateSet({ id: "p2", name: "B" })],
  };
  const digest = rateSetDigest(slot);
  assert.equal(digest.materials.length, 2);
  assert.equal(digest.products.length, 2);
  assert.equal(digest.productsRecorded, true);
  assert.equal(digest.calculator.kwh, 17);
});

test("a digest of a slot with no product half says so, rather than showing none", () => {
  const digest = rateSetDigest({ id: "rs1", name: "Old", inputs: rateSetInputs({ kwh: 16, filaments: [SPOOL(800)] }) });
  assert.equal(digest.productsRecorded, false);
  assert.deepEqual(digest.products, []);
});

test("a digest reads only: the slot it was given is unchanged", () => {
  const slot = {
    id: "rs1", name: "Dec2026",
    inputs: rateSetInputs({ kwh: 17, filaments: [SPOOL(800)] }),
    products: [productRateSet({ id: "p1", name: "A", laborCost: 20 })],
  };
  const before = JSON.stringify(slot);
  rateSetDigest(slot);
  assert.equal(JSON.stringify(slot), before);
});

test("rateSetUsage counts saved orders at a slot, and not test quotes", () => {
  const quotes = [
    { rateSetId: "rs1" }, { rateSetId: "rs1", isTest: true },
    { rateSetId: "rs2" }, { rateSetId: "" },
  ];
  assert.equal(rateSetUsage(quotes, "rs1"), 1);
});

test("rateSetProductChanges counts products whose figures would move", () => {
  /* Both products go through `productRateSet`, so the defaults match and only the
     labour figure differs. A hand-built row would differ on every default. */
  const products = [{ id: "p1", laborCost: 30 }, { id: "p2", laborCost: 20 }];
  const set = { products: [productRateSet({ id: "p1", laborCost: 20 }), productRateSet({ id: "p2", laborCost: 20 })] };
  assert.equal(rateSetProductChanges(products, set), 1);
});
/* ---------------- recorded cost history ---------------- */

const snapAt = (iso, unitCost, productId = "p1") =>
  ({ productId, unitCost, totalLoss: false, at: iso });

test("a replaced capture goes into history, newest first", () => {
  const line = { productId: "p1", costSnapshot: snapAt("2026-01-01T00:00:00.000Z", 10) };
  appendCostHistory(line, line.costSnapshot);
  appendCostHistory(line, snapAt("2026-02-01T00:00:00.000Z", 20));
  assert.deepEqual(line.costHistory.map((c) => c.unitCost), [20, 10]);
});

test("recalculating when nothing moved does not grow the history", () => {
  /* The common accidental case: press the button twice with no rate change. */
  const line = { productId: "p1", costSnapshot: snapAt("2026-01-01T00:00:00.000Z", 10) };
  appendCostHistory(line, line.costSnapshot);
  assert.equal(line.costHistory.length, 1);
  appendCostHistory(line, snapAt("2026-03-01T00:00:00.000Z", 10));
  assert.equal(line.costHistory.length, 1, "same figures are not stored twice");
});

test("history is capped, keeping the newest and the original", () => {
  const line = { productId: "p1" };
  for (let i = 0; i < COST_HISTORY_LIMIT + 8; i++) {
    appendCostHistory(line, snapAt("2026-01-" + String(i + 1).padStart(2, "0") + "T00:00:00.000Z", i));
  }
  assert.equal(line.costHistory.length, COST_HISTORY_LIMIT + 1);
  /* Newest first, and the very first capture survives at the end. */
  assert.equal(line.costHistory[0].unitCost, COST_HISTORY_LIMIT + 7);
  assert.equal(line.costHistory[line.costHistory.length - 1].unitCost, 0);
});

test("history from another product is not shown", () => {
  const line = {
    productId: "p1",
    costHistory: [snapAt("2026-01-01T00:00:00.000Z", 10, "p1"), snapAt("2026-02-01T00:00:00.000Z", 99, "p2")],
  };
  assert.deepEqual(costHistoryFor(line).map((c) => c.unitCost), [10]);
});

test("history is a union, so a stale page cannot delete captures", () => {
  const stored = [snapAt("2026-01-01T00:00:00.000Z", 10), snapAt("2026-02-01T00:00:00.000Z", 20)];
  const incoming = [snapAt("2026-02-01T00:00:00.000Z", 20)];
  const merged = mergeCostHistory(stored, incoming);
  assert.deepEqual(merged.map((c) => c.unitCost), [20, 10]);
});

test("a save that omits history does not erase it", () => {
  const stored = [{
    id: "q1",
    lines: [{ id: "l1", productId: "p1", costSnapshot: snapAt("2026-02-01T00:00:00.000Z", 20), costHistory: [snapAt("2026-01-01T00:00:00.000Z", 10)] }],
  }];
  const incoming = [{ id: "q1", lines: [{ id: "l1", productId: "p1" }] }];
  const merged = mergeQuoteCostSnapshots(stored, incoming);
  const line = merged[0].lines[0];
  assert.equal(line.costSnapshot.unitCost, 20, "snapshot restored");
  assert.deepEqual(line.costHistory.map((c) => c.unitCost), [10], "history restored");
});

test("history survives even when only the history is stored", () => {
  /* A line can carry a trail while its current capture is what a stale page
     dropped; losing the trail as well would be worse. */
  const stored = [{
    id: "q1",
    lines: [{ id: "l1", productId: "p1", costHistory: [snapAt("2026-01-01T00:00:00.000Z", 10)] }],
  }];
  const incoming = [{ id: "q1", lines: [{ id: "l1", productId: "p1" }] }];
  const merged = mergeQuoteCostSnapshots(stored, incoming);
  assert.deepEqual(merged[0].lines[0].costHistory.map((c) => c.unitCost), [10]);
});

test("a repointed line keeps no history from the old product", () => {
  const stored = [{
    id: "q1",
    lines: [{ id: "l1", productId: "p1", costSnapshot: snapAt("2026-01-01T00:00:00.000Z", 10), costHistory: [snapAt("2026-01-01T00:00:00.000Z", 10)] }],
  }];
  const incoming = [{ id: "q1", lines: [{ id: "l1", productId: "p2" }] }];
  const merged = mergeQuoteCostSnapshots(stored, incoming);
  assert.equal(merged[0].lines[0].costSnapshot, undefined);
  assert.equal(merged[0].lines[0].costHistory, undefined);
});

test("recorded orders summarise products by production status", () => {
  const summary = recordedOrderProductSummary([
    { id: "wait", productionStatus: "Pending", lines: [{ name: "Keychain", qty: 2 }, { name: "keychain", qty: 3 }] },
    { id: "also", lines: [{ name: "  Stand  ", qty: 1 }] },
    { id: "run", productionStatus: "Started", lines: [{ name: "Keychain", qty: 4 }, { name: "", qty: 2 }] },
    { id: "done", productionStatus: "Done", lines: [{ name: "Stand", qty: 6 }] },
    { id: "practice", isTest: true, productionStatus: "Started", lines: [{ name: "Keychain", qty: 99 }] },
    null,
  ]);
  assert.equal(summary.orders, 4);
  assert.equal(summary.pieces, 18);
  assert.deepEqual(summary.sections.map((s) => s.label), ["Pending", "In production", "Finished"]);
  assert.equal(summary.sections[0].orders, 2);
  assert.equal(summary.sections[0].pieces, 6);
  assert.deepEqual(summary.sections[0].products, [
    { name: "Keychain", qty: 5 },
    { name: "Stand", qty: 1 },
  ]);
  assert.deepEqual(summary.sections[1].products, [
    { name: "Keychain", qty: 4 },
    { name: "Unnamed item", qty: 2 },
  ]);
  assert.deepEqual(summary.sections[2].products, [{ name: "Stand", qty: 6 }]);
});

test("an empty book still has the three product groups", () => {
  const summary = recordedOrderProductSummary([]);
  assert.equal(summary.orders, 0);
  assert.equal(summary.pieces, 0);
  assert.deepEqual(summary.sections.map((s) => [s.orders, s.pieces, s.products.length]), [[0, 0, 0], [0, 0, 0], [0, 0, 0]]);
});

function moneyCents(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function assertMachineSplitSum(electricity, machineCost, machine) {
  assert.ok(
    Math.abs((electricity + machineCost) - machine) <= 0.01,
    `electricity+machineCost should match machine: ${electricity}+${machineCost} vs ${machine}`
  );
}

test("manufacturing breakdown of an empty book is zeros", () => {
  const out = quoteManufacturingBreakdown([], () => null, () => null, {
    rates: RATES2,
    products: [],
  });
  assert.equal(out.orders, 0);
  assert.equal(out.grams, 0);
  assert.equal(out.minutes, 0);
  assert.equal(out.material, 0);
  assert.equal(out.electricity, 0);
  assert.equal(out.machineCost, 0);
  assert.equal(out.machine, 0);
  assert.equal(out.labor, 0);
  assert.equal(out.removed, 0);
  assert.equal(out.recomputedCost, 0);
  assert.equal(out.recordedCost, 0);
  assert.equal(out.slotsWithoutProducts, false);
});

test("manufacturing breakdown scales pieceCost by qty at the quote's rate slot", () => {
  const slot = {
    id: "rs1",
    name: "Slot",
    at: "2026-11-01T00:00:00.000Z",
    inputs: rateSetInputs({ filaments: [PLA] }),
    products: rateSetProducts([SIMPLE_PRODUCT]),
  };
  const quote = {
    id: "q1",
    rateSetId: "rs1",
    lines: [{ id: "l1", productId: "p1", qty: 3, unitPrice: 100 }],
  };
  const findP = (id) => (id === "p1" ? SIMPLE_PRODUCT : null);
  const findS = (id) => (id === "rs1" ? slot : null);
  const out = quoteManufacturingBreakdown([quote], findP, findS, {
    rates: RATES2,
    products: [SIMPLE_PRODUCT],
  });
  const folded = productsWithRateSet([SIMPLE_PRODUCT], slot.products)[0];
  const t = pieceCost(folded, ratesFromSet(slot));
  assert.equal(out.orders, 1);
  assert.equal(out.material, moneyCents(t.material * 3));
  assert.equal(out.machine, moneyCents(t.machine * 3));
  assert.equal(out.labor, moneyCents(t.labor * 3));
  assert.equal(out.grams, (t.grams / t.successfulQuantity) * 3);
  assert.equal(out.minutes, (t.minutes / t.successfulQuantity) * 3);
  const labelSum = Object.values(out.otherByLabel).reduce((a, v) => a + v, 0);
  assert.equal(out.recomputedCost, out.material + out.electricity + out.machineCost + out.labor + out.design
    + out.hardware + out.finishing + out.packaging + out.other + out.failure + out.removed + labelSum);
  assert.equal(out.slotsWithoutProducts, false);
});

test("a test quote stays out of the manufacturing breakdown", () => {
  const slot = {
    id: "rs1",
    inputs: rateSetInputs({ filaments: [PLA] }),
    products: rateSetProducts([SIMPLE_PRODUCT]),
  };
  const book = [
    { id: "q1", rateSetId: "rs1", isTest: true, lines: [{ productId: "p1", qty: 2, unitPrice: 50 }] },
  ];
  const out = quoteManufacturingBreakdown(
    book,
    (id) => (id === "p1" ? SIMPLE_PRODUCT : null),
    (id) => (id === "rs1" ? slot : null),
    { rates: RATES2, products: [SIMPLE_PRODUCT] },
  );
  assert.equal(out.orders, 0);
  assert.equal(out.recomputedCost, 0);
  assert.equal(out.recordedCost, 0);
});

test("snapshotted cost with a deleted product goes into removed, not material", () => {
  const snap = captureLineCost(SIMPLE_PRODUCT, RATES2);
  const line = { id: "l1", productId: "p1", qty: 2, unitPrice: 100, costSnapshot: snap };
  const quote = { id: "q1", rateSetId: "", lines: [line] };
  const out = quoteManufacturingBreakdown([quote], () => null, () => null, {
    rates: RATES2,
    products: [],
  });
  assert.equal(out.removed, moneyCents(snap.unitCost * 2));
  assert.equal(out.material, 0);
  assert.equal(out.machine, 0);
  assert.equal(out.recordedCost, out.removed);
  assert.equal(out.recomputedCost, out.removed);
});

test("deleted product without snapshot contributes material and machine floor only", () => {
  const line = {
    id: "l1",
    productId: "gone",
    qty: 1,
    unitPrice: 95,
    production: "PLA 6.44g · 34min",
  };
  const out = quoteManufacturingBreakdown(
    [{ id: "q1", lines: [line] }],
    () => null,
    () => null,
    { rates: RATES2, products: [] }
  );
  const perGram = RATES2.filaments.find((f) => f.id === "pla").perGram;
  const material = moneyCents(6.44 * perGram);
  const machine = moneyCents((34 / 60) * RATES2.perHour);
  assert.equal(out.material, material);
  assert.equal(out.machine, machine);
  assert.equal(out.labor, 0);
  assert.equal(out.removed, 0);
  assert.equal(out.recomputedCost, moneyCents(material + machine));
});

test("a custom line adds nothing to the manufacturing breakdown", () => {
  const out = quoteManufacturingBreakdown(
    [{ id: "q1", lines: [{ id: "l1", productId: "", qty: 3, unitPrice: 100 }] }],
    () => null,
    () => null,
    { rates: RATES2, products: [] }
  );
  assert.equal(out.recomputedCost, 0);
  assert.equal(out.recordedCost, 0);
});

test("manufacturing breakdown exposes electricity and machineCost that sum to machine", () => {
  const src = {
    filaments: [PLA],
    watts: 150, kwh: 16, printerPrice: 50000, lifeHours: 5000, maintPerHour: 2,
    wastePct: 0, failurePct: 0, laborRate: 0,
  };
  const product = Object.assign({}, SIMPLE_PRODUCT, {
    parts: [{ minutes: 60, durationBasis: "per_batch" }],
    laborCost: 0,
  });
  const slot = {
    id: "rs1", name: "Slot", at: "2026-11-01T00:00:00.000Z",
    inputs: rateSetInputs(src),
    products: rateSetProducts([product]),
  };
  const quote = {
    id: "q1", rateSetId: "rs1",
    lines: [{ id: "l1", productId: product.id, qty: 2, unitPrice: 100 }],
  };
  const out = quoteManufacturingBreakdown(
    [quote],
    (id) => (id === product.id ? product : null),
    (id) => (id === "rs1" ? slot : null),
    { rates: deriveRates(src), products: [product] },
  );
  assertMachineSplitSum(out.electricity, out.machineCost, out.machine);
  assert.ok(out.electricity > 0);
  assert.ok(out.machineCost > 0);
});

test("deleted-product floor uses the first printer rate, not id printer", () => {
  const src = {
    filaments: [PLA],
    wastePct: 0,
    failurePct: 0,
    laborRate: 0,
    kwh: 10,
    printers: [
      { id: "prnA", name: "A", watts: 2000, purchasePrice: 0, lifeHours: 1, maintPerHour: 0 },
      { id: "printer", name: "Shop", watts: 0, purchasePrice: 0, lifeHours: 1, maintPerHour: 5 },
    ],
  };
  const rates = deriveRates(src);
  assert.equal(rates.printers[0].id, "prnA");
  assert.equal(resolvePrinterId("", rates.printers), "printer");
  const line = { qty: 1, production: "Case PLA 100g · 60min" };
  const out = quoteManufacturingBreakdown(
    [{ id: "q1", lines: [line] }],
    () => null,
    () => null,
    { rates, products: [] },
  );
  const first = rates.printers[0];
  const floorMachine = moneyCents(first.electricityPerHour + first.machineCostPerHour);
  const wrongMachine = moneyCents(rates.printers[1].perHour);
  assert.equal(floorMachine, moneyCents(rates.perHour));
  assert.notEqual(floorMachine, wrongMachine);
  assertMachineSplitSum(out.electricity, out.machineCost, out.machine);
  assert.equal(out.machine, floorMachine);
  assert.equal(out.electricity, moneyCents(first.electricityPerHour));
  assert.equal(out.machineCost, moneyCents(first.machineCostPerHour));
});

test("deleted-product recovered floor puts combined perHour on machineCost", () => {
  const line = {
    qty: 1,
    production: "Case PLA 100g · 60min",
  };
  const rates = deriveRates({ filaments: [PLA], watts: 0, kwh: 0, printerPrice: 0, lifeHours: 1, maintPerHour: 10, wastePct: 0 });
  const out = quoteManufacturingBreakdown(
    [{ id: "q1", lines: [line] }],
    () => null,
    () => null,
    { rates: rates, products: [] },
  );
  assert.equal(out.electricity, 0);
  assert.equal(out.machineCost, out.machine);
  assert.ok(out.machine > 0);
});

test("a total-loss line adds batch components once, not times qty", () => {
  const lossy = Object.assign({}, SIMPLE_PRODUCT, {
    batchQuantity: 4,
    successfulQuantity: 0,
  });
  const slot = {
    id: "rs1",
    inputs: rateSetInputs({ filaments: [PLA] }),
    products: rateSetProducts([lossy]),
  };
  const t = pieceCost(lossy, ratesFromSet(slot));
  const out = quoteManufacturingBreakdown(
    [{
      id: "q1",
      rateSetId: "rs1",
      lines: [{ id: "l1", productId: "p1", qty: 3, unitPrice: 0,
        costSnapshot: captureLineCost(lossy, ratesFromSet(slot)) }],
    }],
    (id) => (id === "p1" ? lossy : null),
    (id) => (id === "rs1" ? slot : null),
    { rates: RATES2, products: [lossy] }
  );
  assert.equal(out.material, moneyCents(t.batchMaterial));
  assert.equal(out.machine, moneyCents(t.batchMachine));
  assert.equal(out.labor, moneyCents(t.batchLabor));
  /* qty must not triple the batch */
  assert.notEqual(out.material, moneyCents(t.batchMaterial * 3));
});

test("a slot without products sets slotsWithoutProducts and uses live recipe", () => {
  const slot = {
    id: "rs1",
    inputs: rateSetInputs({ filaments: [PLA] }),
    /* no products half */
  };
  const out = quoteManufacturingBreakdown(
    [{ id: "q1", rateSetId: "rs1", lines: [{ productId: "p1", qty: 1, unitPrice: 50 }] }],
    (id) => (id === "p1" ? SIMPLE_PRODUCT : null),
    (id) => (id === "rs1" ? slot : null),
    { rates: RATES2, products: [SIMPLE_PRODUCT] }
  );
  assert.equal(out.slotsWithoutProducts, true);
  assert.ok(out.recomputedCost > 0);
});

test("stale snapshot makes recordedCost disagree with recomputedCost", () => {
  const slot = {
    id: "rs1",
    inputs: rateSetInputs({ filaments: [PLA] }),
    products: rateSetProducts([SIMPLE_PRODUCT]),
  };
  const dear = Object.assign({}, SIMPLE_PRODUCT, { laborCost: 50 });
  const stale = captureLineCost(SIMPLE_PRODUCT, ratesFromSet(slot));
  /* Slot product half still has labor 0; snapshot was cheap; live find returns dear only for identity */
  const out = quoteManufacturingBreakdown(
    [{
      id: "q1",
      rateSetId: "rs1",
      lines: [{ productId: "p1", qty: 1, unitPrice: 100, costSnapshot: stale }],
    }],
    (id) => (id === "p1" ? dear : null),
    (id) => (id === "rs1" ? slot : null),
    { rates: RATES2, products: [dear] }
  );
  /* Recompute uses slot product figures (labor 0), recorded uses snapshot */
  assert.equal(out.recordedCost, moneyCents(stale.unitCost));
  assert.equal(out.recomputedCost, moneyCents(pieceCost(
    productsWithRateSet([dear], slot.products)[0],
    ratesFromSet(slot)
  ).cost));
});

test("failure and labor do not false-mismatch recordedCost against recomputedRaw", () => {
  const rates = deriveRates({ filaments: [PLA], failurePct: 7, laborRate: 100 });
  const rich = Object.assign({}, SIMPLE_PRODUCT, {
    laborCost: 3.33,
    design: 0.07,
    hardware: 0.03,
    laborBasis: "per_piece",
  });
  const quotes = [{ id: "q1", rateSetId: "", lines: [{ productId: "p1", qty: 2, unitPrice: 80 }] }];
  const findP = (id) => (id === "p1" ? rich : null);
  const out = quoteManufacturingBreakdown(quotes, findP, () => null, { rates, products: [rich] });
  const card = quoteProfitSummary(quotes, findP, rates).cost;
  assert.equal(moneyCents(out.recomputedRaw), out.recordedCost);
  assert.equal(moneyCents(out.recomputedRaw), moneyCents(card));
  const labelSum = Object.values(out.otherByLabel).reduce((a, v) => a + v, 0);
  assert.equal(
    out.recomputedCost,
    out.material + out.machine + out.labor + out.design + out.hardware
      + out.finishing + out.packaging + out.other + out.failure + out.removed + labelSum,
    "printed rows add up to the printed total",
  );
});

test("empty rateSetId uses fallback rates and products", () => {
  const out = quoteManufacturingBreakdown(
    [{ id: "q1", rateSetId: "", lines: [{ productId: "p1", qty: 1, unitPrice: 50 }] }],
    (id) => (id === "p1" ? SIMPLE_PRODUCT : null),
    () => null,
    { rates: RATES2, products: [SIMPLE_PRODUCT] }
  );
  const t = pieceCost(SIMPLE_PRODUCT, RATES2);
  assert.equal(out.material, moneyCents(t.material));
  assert.equal(out.recomputedCost, moneyCents(
    t.material + t.machine + t.labor + t.design + t.hardware + t.finishing + t.packaging + t.other + t.failure
  ));
});

test("a test quote stays out of the customer book", () => {
  const book = quotesForCustomerBook([
    { id: "a" },
    { id: "b", isTest: true, lines: [{ qty: 1, unitPrice: 900 }] },
    { id: "c", isTest: false },
    null,
  ]);
  assert.deepEqual(book.map((q) => q.id), ["a", "c"]);
  const sum = quoteProfitSummary(book.concat([]), () => null, RATES2);
  const withTest = quoteProfitSummary(
    quotesForCustomerBook([
      { id: "a", lines: [{ qty: 2, unitPrice: 100 }], packing: 0, shipping: 0 },
      { id: "b", isTest: true, lines: [{ qty: 1, unitPrice: 900 }] },
    ]),
    () => null,
    RATES2,
  );
  assert.equal(sum.count, 2);
  assert.equal(withTest.count, 1);
  assert.equal(withTest.value, 200);
  assert.equal(withTest.cost, 0);
});

/* ---------------- customer identity ---------------- */

test("a minted customer id has one shape and does not repeat", () => {
  const seen = new Set();
  for (let i = 0; i < 2000; i += 1) {
    const id = newCustomerId();
    assert.match(id, /^c-[0-9a-f]{8}$/);
    assert.equal(isCustomerId(id), true);
    seen.add(id);
  }
  assert.equal(seen.size, 2000, "2000 draws must not collide");
});

test("only a minted id or nothing counts as a customer id", () => {
  assert.equal(isCustomerId("c-abcdef12"), true);
  assert.equal(isCustomerId("  c-abcdef12 "), true);
  assert.equal(isCustomerId(""), false);
  assert.equal(isCustomerId(null), false);
  assert.equal(isCustomerId("c-1234567"), false);
  assert.equal(isCustomerId("c-1234567A"), false);
  assert.equal(isCustomerId("Lance Cruz"), false);
});

/* ---------------- customer rows (slice 3) ---------------- */

test("a buyer name normalizes to one fallback key", () => {
  assert.equal(normalizeBuyerName("  Kristelle   SUMBILON "), "kristelle sumbilon");
  assert.equal(normalizeBuyerName("Kristelle-Sumbilon"), "kristelle sumbilon");
  assert.equal(normalizeBuyerName("José D'Angelo-Reyes"), "jose d angelo reyes");
  /* Letters outside ASCII are names, not punctuation: an ASCII-only strip would
     turn every such customer into the one empty key and merge them all. */
  assert.equal(normalizeBuyerName("张 伟"), "张 伟");
  assert.equal(normalizeBuyerName("Ñoño Peña"), "nono pena");
  assert.equal(normalizeBuyerName("———"), "");
  assert.equal(normalizeBuyerName(null), "");
});

test("a quote keys by its customer id, else by its buyer's name", () => {
  assert.equal(customerKeyOf({ customerId: "c-00000001", buyer: "Lance" }), "c-00000001");
  assert.equal(customerKeyOf({ customerId: "   ", buyer: "Lance Cruz" }), "name:lance cruz");
  assert.equal(customerKeyOf({}), "name:");

  /* Any non-empty id keys as an id, deliberately. Mint shape is enforced where
     ids are written (`isCustomerId` in the editor, `fileCustomer` in slice 5), so
     this read never demotes a stored id to the name key: a gate here would split
     one customer in two the day the id format changes, with nothing to report it. */
  assert.equal(customerKeyOf({ customerId: "c-1234", buyer: "Lance" }), "c-1234");
  assert.equal(customerKeyOf({ customerId: "Lance Cruz", buyer: "Lance" }), "Lance Cruz");
});

test("one id is one customer however the buyer is spelled", () => {
  const groups = customerGroups([
    { id: "q1", customerId: "c-00000001", buyer: "Lance", savedAt: "2026-12-01" },
    { id: "q2", customerId: "c-00000001", buyer: "LANCE CRUZ", savedAt: "2026-12-05" },
    { id: "q3", customerId: "c-00000002", buyer: "Ada Lovelace", savedAt: "2026-12-03" },
  ]);
  assert.deepEqual(groups.map((g) => g.key), ["c-00000002", "c-00000001"], "sorted by name");
  const lance = groups[1];
  assert.equal(lance.customerId, "c-00000001");
  assert.equal(lance.displayName, "LANCE CRUZ", "the newest quote names the customer");
  assert.deepEqual(lance.quotes.map((q) => q.id), ["q1", "q2"]);
});

test("a renamed customer wins over every quote's name and keeps its id", () => {
  const quotes = [
    { id: "q1", customerId: "c-00000001", buyer: "Lance", savedAt: "2026-12-01" },
    { id: "q2", customerId: "c-00000001", buyer: "Lance Cruz", savedAt: "2026-12-05" },
    { id: "q3", customerId: "c-00000002", buyer: "Ada", savedAt: "2026-12-03" },
  ];
  const rename = renameCustomer(quotes, {}, "c-00000001", "  Lance C.  ");
  assert.deepEqual(rename.names, { "c-00000001": "Lance C." }, "the map is trimmed");
  assert.deepEqual(
    rename.quotes.filter((q) => q.customerId === "c-00000001").map((q) => q.buyer),
    ["Lance C.", "Lance C."],
    "the open quotes carry the new name for a fresh print",
  );
  assert.deepEqual(rename.quotes.map((q) => q.id), ["q1", "q2", "q3"], "no quote moves or is lost");
  assert.deepEqual(rename.quotes[2], quotes[2], "another customer is untouched");
  const row = customerGroups(rename.quotes, rename.names).find((g) => g.customerId === "c-00000001");
  assert.equal(row.key, "c-00000001", "the id is the identity, not the name");
  assert.equal(row.displayName, "Lance C.");
});

test("Add Customer finds the customer a typed number or name already answers to", () => {
  const quotes = [
    { id: "q1", customerId: "c-00000001", buyer: "Lance Cruz", contact: "0917 111 2222", savedAt: "2026-12-01" },
    { id: "q2", customerId: "c-00000001", buyer: "Lance Cruz", contact: "0917 111 2222", savedAt: "2026-12-06" },
    { id: "q3", buyer: "Ada Lovelace", savedAt: "2026-12-03" },
  ];

  const byNumber = findCustomerMatch(quotes, {}, { buyer: "L.", contact: " 0917 111 2222 " });
  assert.equal(byNumber.customerId, "c-00000001", "the number finds the customer");
  assert.equal(byNumber.matchedBy, "contact");
  assert.equal(byNumber.quoteId, "q2", "the newest quote is the one offered");
  assert.equal(byNumber.quoteCount, 2);

  /* A name is a spelling, so it is compared the way the book groups it: another
     case or another hyphen is still one person. */
  const byName = findCustomerMatch(quotes, {}, { buyer: "  lance-CRUZ " });
  assert.equal(byName.customerId, "c-00000001");
  assert.equal(byName.matchedBy, "name");

  /* A buyer the shop never filed is a row too, and it answers with no id: that is
     how the form tells a by-name row from a customer and offers to add the buyer
     instead of warning about a duplicate. */
  const unfiled = findCustomerMatch(quotes, {}, { buyer: "ADA  lovelace", contact: "" });
  assert.equal(unfiled.key, "name:ada lovelace");
  assert.equal(unfiled.customerId, "");
  assert.equal(unfiled.quoteId, "q3", "a quote id, not a customer the form may open");

  /* A number can be on a by-name row and on a filed customer at once, and the
     groups arrive in name order: the filed customer is the one the order can be
     written against, so it wins even though the row sorts first. */
  const shared = [
    { id: "q7", buyer: "Anna", contact: "0999 000", savedAt: "2026-12-02" },
    { id: "q8", customerId: "c-00000007", buyer: "Zoe", contact: "0999 000", savedAt: "2026-12-03" },
  ];
  const bySharedNumber = findCustomerMatch(shared, {}, { buyer: "", contact: "0999 000" });
  assert.equal(bySharedNumber.customerId, "c-00000007", "a filed customer beats a by-name row");
  assert.equal(bySharedNumber.matchedBy, "contact");

  /* The number identifies one person and a name is shared, so the number decides
     when the two point at different customers. */
  const split = quotes.concat([
    { id: "q4", customerId: "c-00000002", buyer: "Lance Cruz", savedAt: "2026-12-04" },
  ]);
  assert.equal(findCustomerMatch(split, {}, { buyer: "Lance Cruz", contact: "0917 111 2222" }).customerId, "c-00000001");

  /* An open quote is the way out even when a closed one was saved later: the
     closed record opens locked, so it is only the fallback. */
  const closed = {
    id: "q5", customerId: "c-00000005", buyer: "Closed Only", savedAt: "2026-12-09",
    orderStatus: "Quote Sent", payStatus: "Fully Paid", deliveryStatus: "Delivered",
  };
  const open = { id: "q6", customerId: "c-00000005", buyer: "Closed Only", savedAt: "2026-12-02" };
  assert.equal(findCustomerMatch([closed, open], {}, { buyer: "Closed Only" }).quoteId, "q6");
  assert.equal(
    findCustomerMatch([closed], {}, { buyer: "Closed Only" }).quoteId,
    "q5",
    "every quote closed: the newest closed one, which opens locked",
  );

  assert.equal(findCustomerMatch(quotes, {}, { buyer: "Someone Else", contact: "0999" }), null);
  assert.equal(findCustomerMatch(quotes, {}, { buyer: "", contact: "" }), null);

  /* A test quote is not a customer: the book drops it, so a number only a test
     quote carries answers nothing. */
  const withTest = quotes.concat([
    { id: "t1", customerId: "c-00000009", buyer: "Xent Testing", contact: "0900", isTest: true, savedAt: "2026-12-07" },
  ]);
  assert.equal(findCustomerMatch(withTest, {}, { buyer: "", contact: "0900" }), null);
});

test("a filed buyer joins its customer's row and no stored quote changes", () => {
  const closed = {
    id: "q1", buyer: "Juan Cruz", savedAt: "2026-12-01",
    orderStatus: "Quote Sent", payStatus: "Fully Paid", deliveryStatus: "Delivered",
  };
  const open = { id: "q2", customerId: "c-00000001", buyer: "Juan Cruz", savedAt: "2026-12-05" };
  const aliases = { "name:juan cruz": "c-00000001" };

  /* Two rows before, one after: the closed order could never take an id, so the
     join has to be a read. */
  assert.equal(customerGroups([closed, open], {}).length, 2);
  const joined = customerGroups([closed, open], {}, aliases);
  assert.equal(joined.length, 1);
  assert.equal(joined[0].key, "c-00000001");
  assert.equal(joined[0].customerId, "c-00000001");
  assert.deepEqual(joined[0].quotes.map((q) => q.id), ["q1", "q2"]);
  assert.equal(closed.customerId, undefined, "the stored record is never rewritten");

  /* No entry is the key itself, so a caller that never heard of the map reads
     exactly what it read before. */
  assert.equal(aliasCustomerKey("c-00000001", aliases), "c-00000001");
  assert.equal(aliasCustomerKey("name:juan cruz", aliases), "c-00000001");
  assert.equal(aliasCustomerKey("name:nobody", aliases), "name:nobody");
  assert.equal(aliasCustomerKey("name:juan cruz", null), "name:juan cruz");

  /* The form's guard sees the joined row too, so it does not offer to mint a
     third id for a buyer it already holds. */
  const match = findCustomerMatch([closed, open], {}, { buyer: "juan-cruz" }, aliases);
  assert.equal(match.customerId, "c-00000001");
  assert.equal(match.quoteId, "q2", "the open quote, even though both are open here");
});

test("the alias map holds only a grouping key and a customer that exists", () => {
  assert.deepEqual(
    normalizeCustomerAliases({
      "name:  Juan   CRUZ ": "c-00000001",
      "name:": "c-00000001",
      "name:x": "nope",
      "c-1234": "c-00000001",
      "c-00000001": "c-00000001",
    }),
    { "name:juan cruz": "c-00000001" },
    "one key per spelling, a minted target, and never itself",
  );
  assert.deepEqual(normalizeCustomerAliases({ "c-00000002": "c-00000001" }), { "c-00000002": "c-00000001" }, "two filed customers may be joined later");

  /* A map this write sends wins; then it is pruned against the merged book, so
     an alias whose customer no quote carries points at nobody. */
  const quotes = [{ id: "q1", customerId: "c-00000001", buyer: "A" }];
  assert.deepEqual(
    mergeCustomerAliases({ "name:old": "c-00000002" }, { "name:new": "c-00000001" }, quotes),
    { "name:new": "c-00000001" },
  );
  assert.deepEqual(mergeCustomerAliases({ "name:old": "c-00000002" }, undefined, quotes), {});
  assert.deepEqual(
    mergeCustomerAliases({ "name:old": "c-00000002" }, undefined),
    { "name:old": "c-00000002" },
    "no quote list: a shape-only read prunes nothing",
  );
});

test("filing a name-only buyer needs a customer that holds a quote", () => {
  const quotes = [{ id: "q1", customerId: "c-00000001", buyer: "Juan" }];
  assert.deepEqual(
    fileCustomerByName(quotes, {}, "name:Juan  Cruz", "c-00000001"),
    { aliases: { "name:juan cruz": "c-00000001" } },
    "the key is normalized the way the book groups it",
  );
  assert.equal(fileCustomerByName(quotes, {}, "name:Juan", "c-00000002"), null, "no quote carries that customer");
  assert.equal(fileCustomerByName(quotes, {}, "c-00000001", "c-00000002"), null, "only a name row is filed");
  assert.equal(fileCustomerByName(quotes, {}, "name:", "c-00000001"), null, "a blank name is nothing to file");
});

test("a join is named on the row it lands in, and can be undone", () => {
  const closed = {
    id: "q1", buyer: "Juan Cruz", savedAt: "2026-12-01",
    orderStatus: "Quote Sent", payStatus: "Fully Paid", deliveryStatus: "Delivered",
  };
  const open = { id: "q2", customerId: "c-00000001", buyer: "Juan", savedAt: "2026-12-05" };
  const filed = fileCustomerByName([closed, open], {}, "name:Juan Cruz", "c-00000001");
  const joined = customerGroups([closed, open], {}, filed.aliases);
  assert.equal(joined.length, 1);
  /* The row names the buyer a press would bring back, and how many quotes go with
     it: the screen that offers the undo does not re-derive either. */
  assert.deepEqual(joined[0].joins, [
    { key: "name:juan cruz", kind: "name", name: "Juan Cruz", quotes: 1 },
  ]);

  const undone = unfileCustomer(filed.aliases, "name:juan cruz");
  assert.deepEqual(undone, { aliases: {} });
  const split = customerGroups([closed, open], {}, undone.aliases);
  assert.deepEqual(split.map((group) => group.key), ["c-00000001", "name:juan cruz"]);
  assert.equal(split[0].joins.length, 0, "the row that held the join holds none after");
  assert.equal(closed.customerId, undefined, "no stored quote was rewritten");

  assert.equal(unfileCustomer({}, "name:juan cruz"), null, "no entry, nothing to undo");
  assert.equal(unfileCustomer({ "name:x": "c-00000001" }, "  "), null, "a blank key is nothing");
});

test("two filed customers merge into one, and the target keeps its name", () => {
  const first = { id: "q1", customerId: "c-00000001", buyer: "Anna", savedAt: "2026-12-01" };
  const second = { id: "q2", customerId: "c-00000002", buyer: "Anna B.", savedAt: "2026-12-08" };
  const nameOnly = {
    id: "q3", buyer: "Anna B.", savedAt: "2026-12-02",
    orderStatus: "Quote Sent", payStatus: "Fully Paid", deliveryStatus: "Delivered",
  };
  const merged = mergeCustomers([first, second, nameOnly], {}, { "name:anna b": "c-00000002" }, "c-00000002", "c-00000001");
  /* The source is joined, and the buyer already filed under it is re-pointed in
     the same write: the map is read one hop, so a child left on a vanished id
     would invent a row. */
  assert.deepEqual(merged.aliases, {
    "name:anna b": "c-00000001",
    "c-00000002": "c-00000001",
  });
  assert.equal(merged.names["c-00000001"], "Anna", "the customer merged into keeps its name");

  const groups = customerGroups([first, second, nameOnly], merged.names, merged.aliases);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].customerId, "c-00000001");
  assert.equal(groups[0].displayName, "Anna", "the source's newer name does not win");
  assert.deepEqual(groups[0].quotes.map((q) => q.id).sort(), ["q1", "q2", "q3"]);
  assert.deepEqual(
    groups[0].joins.map((join) => `${join.kind}:${join.name}:${join.quotes}`),
    ["customer:Anna B.:1", "name:Anna B.:1"],
  );
  assert.equal(second.customerId, "c-00000002", "no stored quote is rewritten");

  assert.equal(mergeCustomers([first, second], {}, {}, "c-00000002", "c-00000002"), null, "a customer cannot merge into itself");
  assert.equal(mergeCustomers([first, second], {}, {}, "Anna", "c-00000001"), null, "both sides must be minted ids");
  assert.equal(mergeCustomers([first], {}, {}, "c-00000002", "c-00000001"), null, "a customer with no quote does not exist");
});

test("undoing a merge brings the customer back, and a buyer filed under it stays with the survivor", () => {
  const first = { id: "q1", customerId: "c-00000001", buyer: "Anna", savedAt: "2026-12-01" };
  const second = { id: "q2", customerId: "c-00000002", buyer: "Anna B.", savedAt: "2026-12-08" };
  const nameOnly = {
    id: "q3", buyer: "Anna B.", savedAt: "2026-12-02",
    orderStatus: "Quote Sent", payStatus: "Fully Paid", deliveryStatus: "Delivered",
  };
  const merged = mergeCustomers([first, second, nameOnly], {}, { "name:anna b": "c-00000002" }, "c-00000002", "c-00000001");
  const undone = unfileCustomer(merged.aliases, "c-00000002");
  const groups = customerGroups([first, second, nameOnly], merged.names, undone.aliases);
  assert.equal(groups.length, 2);
  const survivor = groups.find((group) => group.customerId === "c-00000001");
  const back = groups.find((group) => group.customerId === "c-00000002");
  /* The row comes back; the buyer the merge re-pointed stays where the merge put
     it, because that second edit has no history to walk back. */
  assert.deepEqual(survivor.quotes.map((q) => q.id).sort(), ["q1", "q3"]);
  assert.deepEqual(back.quotes.map((q) => q.id), ["q2"]);
  assert.equal(back.displayName, "Anna B.", "the source keeps the name it had");
});

test("a rename leaves a completed order as it was closed, and the map still reads", () => {
  const closed = {
    id: "q1",
    customerId: "c-00000001",
    buyer: "Lance",
    orderStatus: "Quote Sent",
    payStatus: "Fully Paid",
    deliveryStatus: "Delivered",
    savedAt: "2026-12-01",
  };
  const open = { id: "q2", customerId: "c-00000001", buyer: "Lance", savedAt: "2026-12-02" };
  const rename = renameCustomer([closed, open], {}, "c-00000001", "Lance Cruz");
  /* The server re-imposes a closed order's stored record, so rewriting it here
     would only look like a rename until the next read. */
  assert.equal(rename.quotes[0], closed);
  assert.equal(rename.quotes[1].buyer, "Lance Cruz");
  assert.equal(customerGroups(rename.quotes, rename.names)[0].displayName, "Lance Cruz");
});

test("a rename needs a minted id and a name", () => {
  assert.equal(renameCustomer([], {}, "Lance", "Lance C."), null, "no customer without an id");
  assert.equal(renameCustomer([], {}, "c-00000001", "   "), null, "no blank name");
});

test("the renamed-name map keeps only minted ids with a name", () => {
  assert.deepEqual(
    normalizeCustomerNames({ "c-00000001": " Ada ", Ada: "x", "c-0000000z": "Bad id", "c-00000002": "  " }),
    { "c-00000001": "Ada" },
  );
  assert.deepEqual(normalizeCustomerNames(null), {});
  assert.deepEqual(mergeCustomerNames({ "c-00000001": "Old" }, { "c-00000001": "New" }), {
    "c-00000001": "New",
  });
  assert.deepEqual(mergeCustomerNames({ "c-00000001": "Old" }, undefined), { "c-00000001": "Old" });
});

test("a name whose customer has no stored quote is dropped by the merge", () => {
  /* The merged list is the authority: an id it does not carry names nobody, so the
     entry goes. This is the customer whose quotes were all deleted. */
  assert.deepEqual(
    mergeCustomerNames({ "c-00000001": "Keep", "c-00000002": "Gone" }, undefined, [
      { id: "q1", customerId: "c-00000001" },
    ]),
    { "c-00000001": "Keep" },
  );
  /* A quote with no id holds no name, and an id-less book keeps nothing. */
  assert.deepEqual(
    mergeCustomerNames({ "c-00000001": "Keep" }, { "c-00000001": "Keep" }, [{ id: "q1", buyer: "Ada" }]),
    {},
  );
  /* No list at all — a shape-only read — prunes nothing: a stored map comes back
     as it is, and a sent one still wins outright. */
  assert.deepEqual(mergeCustomerNames({ "c-00000001": "Keep" }, undefined), { "c-00000001": "Keep" });
  assert.deepEqual(
    mergeCustomerNames({ "c-00000001": "Keep" }, { "c-00000002": "Also" }),
    { "c-00000002": "Also" },
  );
  /* A map this write sends is pruned the same way, so a stale page cannot keep one. */
  assert.deepEqual(
    mergeCustomerNames(undefined, { "c-00000001": "Sent", "c-00000002": "Orphan" }, [
      { id: "q1", customerId: "c-00000001" },
    ]),
    { "c-00000001": "Sent" },
  );
});

test("id-less quotes group by their normalized buyer name", () => {
  const groups = customerGroups([
    { id: "q1", buyer: "José  Cruz", savedAt: "2026-12-01" },
    { id: "q2", buyer: "jose cruz", savedAt: "2026-12-02" },
    { id: "q3", buyer: "Jose Cruze", savedAt: "2026-12-03" },
  ]);
  assert.deepEqual(groups.map((g) => g.key), ["name:jose cruz", "name:jose cruze"]);
  assert.equal(groups[0].customerId, "");
  assert.deepEqual(groups[0].quotes.map((q) => q.id), ["q1", "q2"]);
  assert.equal(groups[0].displayName, "jose cruz");
});

test("an id and a matching name stay two customers until the shop assigns one", () => {
  /* The fallback is a grouping heuristic, not a merge: only a pick can join them. */
  const groups = customerGroups([
    { id: "q1", customerId: "c-00000001", buyer: "Lance Cruz" },
    { id: "q2", buyer: "Lance Cruz" },
  ]);
  assert.deepEqual(groups.map((g) => g.key).sort(), ["c-00000001", "name:lance cruz"]);
  assert.equal(groups.length, 2);
});

test("a customer row takes its fields from the newest quote without erasing older ones", () => {
  const groups = customerGroups([
    {
      id: "q1",
      customerId: "c-00000001",
      buyer: "Lance",
      contact: "09171112222",
      address: "12 Old Street",
      socials: [{ platform: "Facebook", handle: "lance" }],
      savedAt: "2026-12-01",
    },
    {
      id: "q2",
      customerId: "c-00000001",
      buyer: "   ",
      contact: "09171112222 ",
      address: "",
      socials: [],
      savedAt: "2026-12-05",
    },
    {
      id: "q3",
      customerId: "c-00000001",
      buyer: "Lance Cruz",
      contact: "09998887777",
      address: "34 New Road",
      socials: [{ platform: "Instagram", handle: "lance.cruz" }],
      savedAt: "2026-12-03",
    },
  ]);
  assert.equal(groups.length, 1);
  const row = groups[0];
  assert.equal(row.displayName, "Lance Cruz", "a blank newest name does not erase the name");
  assert.equal(row.address, "34 New Road", "the newest quote that has an address supplies it");
  assert.deepEqual(row.contacts, ["09171112222", "09998887777"], "numbers dedupe and keep every one");
  assert.equal(row.contact, "09171112222", "the newest quote that has a number supplies the pick's one");
  assert.deepEqual(row.socials, [{ platform: "Instagram", handle: "lance.cruz" }], "blank rows never replace handles");
  assert.equal("nameAt" in row, false, "the sort bookkeeping does not leak into the row");
});

test("a legacy single social handle still reaches a customer row", () => {
  const groups = customerGroups([
    { id: "q1", buyer: "Lance", socialHandle: "lance.old", savedAt: "2026-12-01" },
  ]);
  assert.deepEqual(groups[0].socials, [{ platform: "Facebook", handle: "lance.old" }]);
  /* The local reader cannot import the platform list, so this is what keeps the
     one hardcoded default from drifting away from it. */
  assert.equal(groups[0].socials[0].platform, SOCIAL_PLATFORMS[0]);
});

test("a practice quote is not a customer", () => {
  assert.deepEqual(customerGroups([{ id: "q1", isTest: true, buyer: "Xent Testing" }]), []);
  assert.deepEqual(customerGroups(null), []);
});

/* ---------------- saved quotes listed by number ---------------- */

test("a quote number reads through its code, not its digits as text", () => {
  /* KM00010 must outrank KM00009; string order would put it first. */
  assert.equal(quoteNumberOf({ number: "KM00010" }), 10);
  assert.equal(quoteNumberOf({ number: "KM00009" }), 9);
  assert.ok(quoteNumberOf({ number: "KM00010" }) > quoteNumberOf({ number: "KM00009" }));
});

test("one place formats, migrates and finds the next free quote code", () => {
  /* These used to be copied into the blob and four view snapshots. */
  assert.equal(formatQuoteNumber(7.6), "KM00008");
  assert.equal(formatQuoteNumber(0), "KM00001");
  assert.equal(migrateQuoteNumber("Q-0004"), "KM00004");
  assert.equal(migrateQuoteNumber("KT00003"), "KT00003");
  assert.equal(migrateQuoteNumber(null), "KM00001");
  assert.equal(quoteNumberValue("KM00003"), 3);
  assert.equal(quoteNumberValue("KT00003"), 0);
  var quotes = [
    { id: "a", number: "KM00001" },
    { id: "b", number: "KM00003" },
    { id: "c", number: "KT00002", isTest: true },
  ];
  assert.equal(nextSeriesNumberFor(quotes, false), "KM00002");
  assert.equal(nextSeriesNumberFor(quotes, true), "KT00001");
  /* The quote being moved gives its own number back to the pool. */
  assert.equal(nextSeriesNumberFor(quotes, false, "b"), "KM00002");
});

test("quoteDisplayNumberFor matches next series on drafts and kept codes on saved", () => {
  const quotes = [
    { id: "a", number: "KM00001" },
    { id: "b", number: "KM00003" },
  ];
  assert.equal(quoteDisplayNumberFor({ id: "draft", isDraft: true, number: "" }, quotes), "KM00002");
  assert.equal(quoteDisplayNumberFor({ id: "missing", number: "" }, quotes), "KM00002");
  assert.equal(quoteDisplayNumberFor({ id: "a", number: "KM00001" }, quotes), "KM00001");
  assert.equal(quoteDisplayNumberFor({ id: "t", isDraft: true, isTest: true, number: "" }, quotes), "KT00001");
});

test("older code forms still give a number", () => {
  assert.equal(quoteNumberOf({ number: "Q-0001" }), 1);
  assert.equal(quoteNumberOf({ number: "0007" }), 7);
  assert.equal(quoteNumberOf({ number: "4" }), 4);
  assert.equal(quoteNumberOf({ number: "km00012" }), 12);
});

test("a test code is not a real quote number", () => {
  assert.equal(quoteNumberOf({ number: "KT00001" }), 0);
  assert.equal(testQuoteNumberOf({ number: "KT00001" }), 1);
  assert.equal(testQuoteNumberOf("kt00012"), 12);
  assert.equal(isTestQuoteCode("KT00007"), true);
  assert.equal(isTestQuoteCode("KM00007"), false);
  assert.equal(formatTestQuoteCode(3), "KT00003");
});

test("an existing test quote leaves the real number sequence", () => {
  const existing = new Map([
    ["real", { id: "real", number: "KM00001", isTest: false }],
    ["test", { id: "test", number: "KM00007", isTest: true }],
  ]);
  const list = [
    { id: "real", number: "KM00001", isTest: false },
    { id: "test", number: "KM00007", isTest: true },
    { id: "next", number: "", isTest: false },
  ];
  const assigned = assignQuoteNumbers(list, existing, [], []);
  const byId = Object.fromEntries(assigned.quotes.map((q) => [q.id, q.number]));
  assert.equal(byId.real, "KM00001");
  assert.equal(byId.test, "KT00001");
  assert.equal(byId.next, "KM00002");
});

test("a second test quote takes the next KT number", () => {
  const existing = new Map([
    ["a", { id: "a", number: "KT00001", isTest: true }],
  ]);
  const assigned = assignQuoteNumbers([
    { id: "a", number: "KT00001", isTest: true },
    { id: "b", number: "", isTest: true },
  ], existing, [], []);
  const byId = Object.fromEntries(assigned.quotes.map((q) => [q.id, q.number]));
  assert.equal(byId.a, "KT00001");
  assert.equal(byId.b, "KT00002");
});

test("a new test quote listed ahead of an existing one does not take its number", () => {
  const existing = new Map([
    ["a", { id: "a", number: "KT00001", isTest: true, savedAt: "2026-11-01T00:00:00.000Z" }],
  ]);
  const assigned = assignQuoteNumbers([
    { id: "b", number: "KM00001", isTest: true },
    { id: "a", number: "KT00001", isTest: true, savedAt: "2026-11-01T00:00:00.000Z" },
  ], existing, [], []);
  const byId = Object.fromEntries(assigned.quotes.map((q) => [q.id, q.number]));
  assert.equal(byId.a, "KT00001");
  assert.equal(byId.b, "KT00002");
  assert.deepEqual(assigned.renumbered.map((r) => r.id), ["b"]);
});

test("a new quote that asks for an existing test number is the one that moves", () => {
  const existing = new Map([
    ["a", { id: "a", number: "KT00001", isTest: true, savedAt: "2026-11-01T00:00:00.000Z" }],
  ]);
  const assigned = assignQuoteNumbers([
    { id: "b", number: "KT00001", isTest: true },
    { id: "a", number: "KT00001", isTest: true, savedAt: "2026-11-01T00:00:00.000Z" },
  ], existing, [], []);
  const byId = Object.fromEntries(assigned.quotes.map((q) => [q.id, q.number]));
  assert.equal(byId.a, "KT00001");
  assert.equal(byId.b, "KT00002");
});

test("two saved quotes wearing the same test number keep it on the older one", () => {
  const existing = new Map([
    ["old", { id: "old", number: "KT00001", isTest: true }],
    ["copy", { id: "copy", number: "KT00001", isTest: true }],
  ]);
  const assigned = assignQuoteNumbers([
    { id: "copy", number: "KT00001", isTest: true, savedAt: "2026-11-20T05:00:00.000Z" },
    { id: "old", number: "KT00001", isTest: true, savedAt: "2026-11-01T00:00:00.000Z" },
  ], existing, [], []);
  const byId = Object.fromEntries(assigned.quotes.map((q) => [q.id, q.number]));
  assert.equal(byId.old, "KT00001");
  assert.equal(byId.copy, "KT00002");
});

test("a new real quote listed first does not take an existing number", () => {
  const existing = new Map([
    ["a", { id: "a", number: "KM00001", isTest: false }],
  ]);
  const assigned = assignQuoteNumbers([
    { id: "b", number: "", isTest: false },
    { id: "a", number: "KM00001", isTest: false },
  ], existing, [], []);
  const byId = Object.fromEntries(assigned.quotes.map((q) => [q.id, q.number]));
  assert.equal(byId.a, "KM00001");
  assert.equal(byId.b, "KM00002");
});

test("turning a test quote back into a real order gives it a free KM number", () => {
  const existing = new Map([
    ["a", { id: "a", number: "KT00001", isTest: true }],
    ["real", { id: "real", number: "KM00001", isTest: false }],
  ]);
  const assigned = assignQuoteNumbers([
    { id: "real", number: "KM00001", isTest: false },
    { id: "a", number: "KT00001", isTest: false },
  ], existing, [], []);
  const byId = Object.fromEntries(assigned.quotes.map((q) => [q.id, q.number]));
  assert.equal(byId.real, "KM00001");
  assert.equal(byId.a, "KM00002");
});

test("saved quotes list real numbers before test numbers", () => {
  const list = [
    { id: "t", number: "KT00001", isTest: true },
    { id: "b", number: "KM00002" },
    { id: "a", number: "KM00001" },
  ];
  assert.deepEqual(quotesByNumber(list).map((q) => q.number), ["KM00001", "KM00002", "KT00001"]);
  assert.ok(quoteNumberRank({ number: "KT00001" }) > quoteNumberRank({ number: "KM00009" }));
});

test("a record with no usable number reads as zero", () => {
  assert.equal(quoteNumberOf({ number: "" }), 0);
  assert.equal(quoteNumberOf({ number: "draft" }), 0);
  assert.equal(quoteNumberOf({}), 0);
  assert.equal(quoteNumberOf(null), 0);
});

test("saved quotes list smallest number first", () => {
  const list = [
    { id: "d", number: "KM00004" },
    { id: "a", number: "KM00001" },
    { id: "c", number: "KM00003" },
    { id: "b", number: "KM00002" },
  ];
  assert.deepEqual(quotesByNumber(list).map((q) => q.number),
    ["KM00001", "KM00002", "KM00003", "KM00004"]);
});

test("ten sorts after nine, which plain text order gets wrong", () => {
  const list = [{ id: "x", number: "KM00010" }, { id: "y", number: "KM00009" }];
  assert.deepEqual(quotesByNumber(list).map((q) => q.number), ["KM00009", "KM00010"]);
});

test("a deleted gap does not disturb the order of the rest", () => {
  const list = [
    { id: "e", number: "KM00007" },
    { id: "a", number: "KM00001" },
    { id: "c", number: "KM00005" },
  ];
  assert.deepEqual(quotesByNumber(list).map((q) => q.number), ["KM00001", "KM00005", "KM00007"]);
});

test("a record with no number comes first because it cannot be placed", () => {
  const list = [{ id: "b", number: "KM00002" }, { id: "n", number: "" }];
  assert.deepEqual(quotesByNumber(list).map((q) => q.id), ["n", "b"]);
});

test("sorting returns a copy and leaves the caller's list alone", () => {
  const list = [{ id: "b", number: "KM00002" }, { id: "a", number: "KM00001" }];
  const sorted = quotesByNumber(list);
  assert.equal(list[0].id, "b");
  assert.equal(sorted[0].id, "a");
  assert.notEqual(sorted, list);
});

test("two records with the same number still have a stable order", () => {
  const list = [
    { id: "zz", number: "KM00003" },
    { id: "aa", number: "KM00003" },
  ];
  assert.deepEqual(quotesByNumber(list).map((q) => q.id), ["aa", "zz"]);
  assert.deepEqual(quotesByNumber(list.slice().reverse()).map((q) => q.id), ["aa", "zz"]);
});

test("a missing list sorts to an empty list", () => {
  assert.deepEqual(quotesByNumber(null), []);
  assert.deepEqual(quotesByNumber(undefined), []);
});

/* ---------------- the dropdown reads the list the other way ---------------- */

test("the saved-quote dropdown lists the largest number first", () => {
  const list = [
    { id: "a", number: "KM00001" },
    { id: "d", number: "KM00004" },
    { id: "b", number: "KM00002" },
    { id: "c", number: "KM00003" },
  ];
  assert.deepEqual(quotesByNumberDesc(list).map((q) => q.number),
    ["KM00004", "KM00003", "KM00002", "KM00001"]);
});

test("descending does not put test codes above real ones", () => {
  /* Reversing the ascending list would do exactly that: rank puts every KT above
     every KM, so the reversal would list KT first. Real work stays on top. */
  const list = [
    { id: "t", number: "KT00001", isTest: true },
    { id: "a", number: "KM00001" },
    { id: "b", number: "KM00002" },
  ];
  assert.deepEqual(quotesByNumberDesc(list).map((q) => q.number),
    ["KM00002", "KM00001", "KT00001"]);
});

test("ten sorts above nine when the list runs downwards too", () => {
  const list = [{ id: "x", number: "KM00009" }, { id: "y", number: "KM00010" }];
  assert.deepEqual(quotesByNumberDesc(list).map((q) => q.number), ["KM00010", "KM00009"]);
});

test("a record with no number goes last, where it cannot interrupt the run", () => {
  const list = [{ id: "n", number: "" }, { id: "b", number: "KM00002" }];
  assert.deepEqual(quotesByNumberDesc(list).map((q) => q.id), ["b", "n"]);
});

test("the descending list is a copy and leaves the caller's list alone", () => {
  const list = [{ id: "a", number: "KM00001" }, { id: "b", number: "KM00002" }];
  const sorted = quotesByNumberDesc(list);
  assert.equal(list[0].id, "a");
  assert.equal(sorted[0].id, "b");
  assert.notEqual(sorted, list);
  assert.deepEqual(quotesByNumberDesc(null), []);
});

/* ---------------- palettes read alphabetically ---------------- */

test("colours are listed by name, whatever order they were saved in", () => {
  const palette = [
    { id: "c1", name: "Yellow", hex: "#ff0" },
    { id: "c2", name: "Black", hex: "#000" },
    { id: "c3", name: "Beige", hex: "#eee" },
  ];
  assert.deepEqual(colorsByName(palette).map((c) => c.name), ["Beige", "Black", "Yellow"]);
  /* The stored list keeps its own order: sorting is a reading order, not a
     rewrite of the shop's palette. */
  assert.equal(palette[0].name, "Yellow");
});

test("case and digits read the way a person reads them", () => {
  const palette = [
    { id: "a", name: "gray 10" },
    { id: "b", name: "White" },
    { id: "c", name: "Gray 2" },
    { id: "d", name: "black" },
  ];
  /* `base` keeps lowercase "black" beside "Black" rather than after "White";
     `numeric` puts Gray 2 before Gray 10. */
  assert.deepEqual(colorsByName(palette).map((c) => c.name),
    ["black", "Gray 2", "gray 10", "White"]);
});

test("two colours with one name keep a fixed order between renders", () => {
  const palette = [{ id: "zz", name: "Grey" }, { id: "aa", name: "Grey" }];
  assert.deepEqual(colorsByName(palette).map((c) => c.id), ["aa", "zz"]);
  assert.deepEqual(colorsByName(palette.slice().reverse()).map((c) => c.id), ["aa", "zz"]);
});

test("an unset or malformed palette sorts to an empty list", () => {
  assert.deepEqual(colorsByName(null), []);
  assert.deepEqual(colorsByName(undefined), []);
});

test("products are listed by name, and a query matches that name", () => {
  const catalog = [
    { id: "b", name: "Switch Clicker" },
    { id: "a", name: "Callelily" },
    { id: "c", name: "Katinko 3g" },
  ];
  assert.deepEqual(productsByName(catalog).map((p) => p.name), ["Callelily", "Katinko 3g", "Switch Clicker"]);
  assert.deepEqual(productsByName(null), []);
  assert.equal(productNameMatches("Katinko 3g Hinge", "  KAT "), true);
  assert.equal(productNameMatches("Callelily", "kat"), false);
  assert.equal(productNameMatches("Custom item", ""), true);
  assert.equal(productNameMatches("Custom item", "   "), true);
});

/* ---------------- the saved-quote search box ---------------- */

test("a quote is found by its number, however it is typed", () => {
  const q = { number: "KM00001", buyer: "Rowena Sacristia" };
  assert.equal(quoteMatchesQuery(q, "KM00001", 1690), true);
  assert.equal(quoteMatchesQuery(q, "km1", 1690), true);
  assert.equal(quoteMatchesQuery(q, "KM-00001", 1690), true);
  assert.equal(quoteMatchesQuery(q, "km 1", 1690), true);
  assert.equal(quoteMatchesQuery(q, "KM00002", 1690), false);
});

test("a quote is found by the buyer's name, ignoring case and position", () => {
  const q = { number: "KM00002", buyer: "Gretchen Mea" };
  assert.equal(quoteMatchesQuery(q, "gretchen", 7450), true);
  assert.equal(quoteMatchesQuery(q, "MEA", 7450), true);
  assert.equal(quoteMatchesQuery(q, "rowena", 7450), false);
});

test("a quote is found by what it came to", () => {
  const q = { number: "KM00001", buyer: "Rowena" };
  assert.equal(quoteMatchesQuery(q, "1690", 1690), true);
  assert.equal(quoteMatchesQuery(q, "1,690", 1690), true);
  assert.equal(quoteMatchesQuery(q, "₱1,690.00", 1690), true);
  assert.equal(quoteMatchesQuery(q, "2685", 1690), false);
});

test("digits in a number query do not match every total", () => {
  /* The bug this guards: "km1" against a total of 1690 contains "1", so a naive
     digit match would answer every quote whose amount happens to include a 1. */
  const q = { number: "KM00003", buyer: "Paulo" };
  assert.equal(quoteMatchesQuery(q, "km1", 1690), false);
  assert.equal(quoteMatchesQuery(q, "km3", 1690), true);
});

test("an empty query shows everything, and junk matches nothing", () => {
  const q = { number: "KM00001", buyer: "Rowena" };
  assert.equal(quoteMatchesQuery(q, "", 1690), true);
  assert.equal(quoteMatchesQuery(q, "   ", 1690), true);
  assert.equal(quoteMatchesQuery(q, "zzzz", 1690), false);
  assert.equal(quoteMatchesQuery(null, "km1", 1690), false);
});

test("a quote with no buyer is still found by its number", () => {
  const q = { number: "KM00009" };
  assert.equal(quoteMatchesQuery(q, "km9", 0), true);
  assert.equal(quoteMatchesQuery(q, "no buyer", 0), false);
});

/* ---------------- the preset text library ---------------- */

test("a preset keeps its words and drops one that has none", () => {
  const list = normalizeTextPresets([
    { id: "a", text: "  Happy Birthday  " },
    { id: "b", text: "   " },
    { id: "c" },
    null,
  ]);
  assert.deepEqual(list.map((p) => p.text), ["Happy Birthday"]);
  assert.equal(list[0].id, "a");
});

test("two presets cannot share an id", () => {
  const list = normalizeTextPresets([{ id: "same", text: "One" }, { id: "same", text: "Two" }]);
  assert.notEqual(list[0].id, list[1].id);
});

test("the panel and the dropdown both read alphabetically", () => {
  const list = normalizeTextPresets([
    { id: "a", text: "Zoe" },
    { id: "b", text: "ana" },
    { id: "c", text: "Mika" },
  ]);
  /* The panel manages the list and the dropdown offers it; one order for both,
     or a phrase is in two places at once. Case and digits are handled by the
     shared comparator, so "ana" leads "Mika" and "Gray 2" leads "Gray 10". */
  assert.deepEqual(textPresetsByName(list).map((p) => p.text), ["ana", "Mika", "Zoe"]);
  assert.deepEqual(textPresetsByName([{ id: "x", text: "Gray 10" }, { id: "y", text: "Gray 2" }])
    .map((p) => p.text), ["Gray 2", "Gray 10"]);
  /* Sorting is a view: the stored list keeps the order it was saved in, so a
     page that never re-sorts cannot rewrite another device's record. */
  assert.deepEqual(list.map((p) => p.text), ["Zoe", "ana", "Mika"]);
});

test("adding a phrase already listed returns the one that is there", () => {
  const first = addTextPreset([], "Rowena");
  assert.equal(first.added, true);
  const again = addTextPreset(first.texts, " Rowena ");
  assert.equal(again.added, false);
  assert.equal(again.reason, "duplicate");
  assert.equal(again.texts.length, 1);
  assert.equal(again.preset.id, first.preset.id);
});

test("a phrase already listed is refused however it is cased or spaced", () => {
  /* The library is listed A to Z ignoring case, so "rowena" sits beside "Rowena"
     and reads as the same phrase typed twice. Storing both would put two entries
     that look alike in the dropdown. */
  const first = addTextPreset([], "Rowena");
  ["rowena", "  ROWENA  ", "Rowena\n"].forEach(function (typed) {
    const again = addTextPreset(first.texts, typed);
    assert.equal(again.added, false, "refused: " + typed);
    assert.equal(again.reason, "duplicate");
    assert.equal(again.texts.length, 1);
  });
});

test("a phrase with a run of spaces inside is refused, not squeezed", () => {
  /* Squeezing would store corrected words with no sign they were changed. The
     shop is told instead, and keeps what it typed. */
  const result = addTextPreset([], "h  e l l o");
  assert.equal(result.added, false);
  assert.equal(result.reason, "spacing");
  assert.deepEqual(result.texts, []);
  /* One space between letters is fine — it is only a run of two or more that is
     a typo. */
  const spaced = addTextPreset([], "h e l l o");
  assert.equal(spaced.added, true);
  assert.equal(spaced.texts[0].text, "h e l l o");
});

test("the ends of a phrase are trimmed before it is stored", () => {
  const result = addTextPreset([], "\n  Happy Birthday \t ");
  assert.equal(result.added, true);
  assert.equal(result.texts[0].text, "Happy Birthday");
  /* A phrase that is only space is empty, not a preset of nothing. */
  assert.equal(presetTextProblem(" \t\n "), "empty");
  assert.equal(presetTextProblem("ok"), "");
  assert.equal(presetTextProblem("a  b"), "spacing");
});

test("a rename may not take words another preset holds", () => {
  const list = normalizeTextPresets([{ id: "a", text: "Rowena" }, { id: "b", text: "Paulo" }]);
  /* The row being renamed is not its own clash: its words are already its own. */
  assert.equal(textPresetClash(list, "Rowena", "a"), null);
  assert.equal(textPresetClash(list, "rowena", "b").id, "a");
  /* Another preset's words, whatever the case. */
  assert.equal(textPresetClash(list, "PAULO", "a").id, "b");
  assert.equal(textPresetClash(list, "Someone", "a"), null);
});

test("an empty phrase is not stored as a preset", () => {
  const result = addTextPreset([], "   ");
  assert.equal(result.added, false);
  assert.equal(result.preset, null);
  assert.equal(result.reason, "empty");
  assert.deepEqual(result.texts, []);
});

test("a line's words match the preset they came from", () => {
  const list = normalizeTextPresets([{ id: "a", text: "Rowena" }]);
  assert.equal(findTextPreset(list, " Rowena\n").id, "a");
  assert.equal(findTextPreset(list, "Someone else"), null);
  assert.equal(findTextPreset(list, ""), null);
});

test("a save from a page with no texts key cannot wipe the library", () => {
  const stored = [{ id: "a", text: "Rowena" }];
  const merged = mergeTextPresets(stored, undefined);
  assert.deepEqual(merged.map((p) => p.text), ["Rowena"]);
});

test("a list this save does send wins, so Remove actually removes", () => {
  /* A union would make Remove do nothing on the next save: the stored entry
     would come straight back. That is the difference from the rate sets. */
  const stored = [{ id: "a", text: "Rowena" }, { id: "b", text: "Paulo" }];
  const merged = mergeTextPresets(stored, [{ id: "a", text: "Rowena" }]);
  assert.deepEqual(merged.map((p) => p.text), ["Rowena"]);
  /* And the empty list is how the last preset goes. */
  assert.deepEqual(mergeTextPresets(stored, []), []);
});

/* ---------------- the line quantity owns the colorway split ---------------- */

test("a way cannot take more than the line has left", () => {
  const ways = [{ id: "a", qty: 4 }, { id: "b", qty: 0 }];
  /* 10 total, 4 already on way a, so way b may take at most 6. */
  assert.equal(colorwayQtyCeiling(10, ways, "b"), 6);
});

test("a way being edited may keep what it already holds", () => {
  const ways = [{ id: "a", qty: 4 }, { id: "b", qty: 6 }];
  /* Editing b adds its own 6 back, so the ceiling is 6 — enough to keep what it
     holds, not enough to grow past what way a has already taken. */
  assert.equal(colorwayQtyCeiling(10, ways, "b"), 6);
  assert.equal(clampColorwayQty(10, ways, "b", 6), 6);
});

test("typing more than the line allows stores only what fits", () => {
  const ways = [{ id: "a", qty: 4 }, { id: "b", qty: 0 }];
  assert.equal(clampColorwayQty(10, ways, "b", 50), 6);
});

test("a quantity inside the ceiling is stored as typed", () => {
  const ways = [{ id: "a", qty: 4 }, { id: "b", qty: 0 }];
  assert.equal(clampColorwayQty(10, ways, "b", 3), 3);
});

test("a way that is already full cannot grow at all", () => {
  const ways = [{ id: "a", qty: 10 }, { id: "b", qty: 0 }];
  assert.equal(colorwayQtyCeiling(10, ways, "b"), 0);
  assert.equal(clampColorwayQty(10, ways, "b", 5), 0);
});

test("a negative or nonsense quantity becomes zero, not a negative allocation", () => {
  const ways = [{ id: "a", qty: 0 }];
  assert.equal(clampColorwayQty(10, ways, "a", -5), 0);
  assert.equal(clampColorwayQty(10, ways, "a", "abc"), 0);
});

test("the split reports an exact allocation", () => {
  const r = colorwayAllocation(10, [{ id: "a", qty: 4 }, { id: "b", qty: 6 }]);
  assert.deepEqual(r, { total: 10, allocated: 10, remaining: 0, isOver: false, isShort: false, isExact: true });
});

test("the split reports what is still unallocated", () => {
  const r = colorwayAllocation(10, [{ id: "a", qty: 4 }]);
  assert.equal(r.remaining, 6);
  assert.equal(r.isShort, true);
  assert.equal(r.isExact, false);
});

test("the split reports an over-committed line rather than hiding it", () => {
  const r = colorwayAllocation(5, [{ id: "a", qty: 4 }, { id: "b", qty: 6 }]);
  assert.equal(r.remaining, -5);
  assert.equal(r.isOver, true);
});

test("allocation notice copy matches short, exact, over, and overflow", () => {
  const short = colorwayAllocationNotice(
    { id: "l1" },
    colorwayAllocation(4, [{ id: "a", qty: 1 }, { id: "b", qty: 2 }]),
  );
  assert.equal(short.kind, "short");
  assert.equal(short.className, "colorway-alloc is-short");
  assert.equal(short.role, "status");
  assert.equal(short.text, "1 of 4 still to assign.");

  const exact = colorwayAllocationNotice(
    { id: "l1" },
    colorwayAllocation(4, [{ id: "a", qty: 1 }, { id: "b", qty: 3 }]),
  );
  assert.equal(exact.kind, "ok");
  assert.equal(exact.text, "All 4 accounted for.");

  const over = colorwayAllocationNotice(
    { id: "l1" },
    colorwayAllocation(5, [{ id: "a", qty: 4 }, { id: "b", qty: 6 }]),
  );
  assert.equal(over.kind, "over");
  assert.equal(over.role, "alert");
  assert.match(over.text, /Colorways claim 10 but the order is 5/);

  const overflow = colorwayAllocationNotice(
    { id: "l1", qtyOverflow: { wayId: "b", wanted: 50, allowed: 6, total: 10 } },
    colorwayAllocation(10, [{ id: "a", qty: 4 }, { id: "b", qty: 6 }]),
  );
  assert.equal(overflow.kind, "overflow");
  assert.match(overflow.text, /Only 6 of 10 left/);
});

test("a new way absorbs what the others left", () => {
  const ways = [{ id: "a", qty: 10 }, { id: "b", qty: 0 }];
  absorbRemainderIntoLastWay(10, ways);
  /* Way a keeps all 10, so the new way gets nothing rather than stealing. */
  assert.equal(ways[0].qty, 10);
  assert.equal(ways[1].qty, 0);
});

test("a new way takes the remainder when the earlier way left room", () => {
  const ways = [{ id: "a", qty: 4 }, { id: "b", qty: 0 }];
  absorbRemainderIntoLastWay(10, ways);
  assert.equal(ways[0].qty, 4);
  assert.equal(ways[1].qty, 6);
});

test("absorbing never invents quantity past the line total", () => {
  const ways = [{ id: "a", qty: 8 }, { id: "b", qty: 0 }];
  absorbRemainderIntoLastWay(10, ways);
  assert.equal(colorwayTotalQty(ways), 10);
  assert.ok(colorwayTotalQty(ways) <= 10);
});

test("absorbing an empty list is harmless", () => {
  assert.deepEqual(absorbRemainderIntoLastWay(10, []), []);
  assert.deepEqual(absorbRemainderIntoLastWay(10, null), []);
});


/* ---------------- what still needs attention on a quote ---------------- */

const PAIR = [{ key: "case", label: "Case" }, { key: "curve", label: "Curve" }];
const SINGLE = [{ key: "body", label: "Body" }];

const colored = (part, name, hex) => ({ part, name, hex });

test("a fully described quote has no issues", () => {
  const q = {
    deliveryDate: "2026-11-27",
    lines: [{
      name: "Case", qty: 5,
      colors: [colored("case", "Black", "#1b1b1d"), colored("curve", "Gold", "#d4af37")],
    }],
  };
  assert.deepEqual(quoteIssues(q, () => PAIR), []);
});

test("a missing colour is reported by the part a person reads", () => {
  const q = {
    deliveryDate: "2026-11-27",
    lines: [{ name: "Case", qty: 5, colors: [colored("case", "Black", "#1b1b1d")] }],
  };
  const issues = quoteIssues(q, () => PAIR);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].kind, "color");
  assert.match(issues[0].text, /Curve/);
});

test("a zero quantity is reported, and stops the rest of that line", () => {
  const q = { deliveryDate: "2026-11-27", lines: [{ name: "Case", qty: 0, colors: [] }] };
  const issues = quoteIssues(q, () => SINGLE);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].kind, "qty");
});

test("an empty quote says so rather than reporting nothing", () => {
  const issues = quoteIssues({ lines: [] }, () => PAIR);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].kind, "empty");
});

test("a split that does not add up is reported once", () => {
  const q = {
    deliveryDate: "2026-11-27",
    lines: [{
      name: "Case", qty: 10,
      colorways: [
        { id: "a", qty: 4, colors: [colored("case", "Black", "#1b1b1d"), colored("curve", "Gold", "#d4af37")] },
        { id: "b", qty: 0, colors: [colored("case", "Black", "#1b1b1d"), colored("curve", "Gold", "#d4af37")] },
      ],
    }],
  };
  const issues = quoteIssues(q, () => PAIR);
  /* The shortfall and the empty second set are both real, so both are named. */
  assert.equal(issues.length, 2);
  assert.equal(issues[0].kind, "short");
  assert.match(issues[0].text, /6 of 10/);
  assert.equal(issues[1].kind, "emptySet");
});

test("one stored set is the line's own colours, so its quantity is not reconciled", () => {
  /* A single set has no share of the order to add up: the line's Qty is the
     count and the set simply describes it. */
  const q = {
    deliveryDate: "2026-11-27",
    lines: [{
      name: "Case", qty: 10,
      colorways: [{ id: "a", qty: 4, colors: [colored("case", "B", "#111111"), colored("curve", "G", "#222222")] }],
    }],
  };
  assert.deepEqual(quoteIssues(q, () => PAIR), []);
});

test("over-committed sets are reported as claiming too much", () => {
  const q = {
    deliveryDate: "2026-11-27",
    lines: [{
      name: "Case", qty: 5,
      colorways: [
        { id: "a", qty: 4, colors: [colored("case", "B", "#111111"), colored("curve", "G", "#222222")] },
        { id: "b", qty: 6, colors: [colored("case", "B", "#111111"), colored("curve", "G", "#222222")] },
      ],
    }],
  };
  const issues = quoteIssues(q, () => PAIR);
  assert.equal(issues[0].kind, "over");
  assert.match(issues[0].text, /claim 10 of 5/);
});

test("a set that makes no pieces is reported", () => {
  const q = {
    deliveryDate: "2026-11-27",
    lines: [{
      name: "Case", qty: 7,
      colorways: [
        { id: "a", qty: 7, colors: [colored("case", "B", "#111111"), colored("curve", "G", "#222222")] },
        { id: "b", qty: 0, colors: [colored("case", "B", "#111111"), colored("curve", "G", "#222222")] },
      ],
    }],
  };
  const issues = quoteIssues(q, () => PAIR);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].kind, "emptySet");
  assert.match(issues[0].text, /set 2/);
});

test("each line is named, so a multi-line quote says which one", () => {
  const q = {
    deliveryDate: "2026-11-27",
    lines: [
      { name: "Keychain", qty: 2, colors: [colored("case", "B", "#111111"), colored("curve", "G", "#222222")] },
      { name: "Grip", qty: 3, colors: [] },
    ],
  };
  const issues = quoteIssues(q, () => PAIR);
  assert.ok(issues.some((i) => /Grip/.test(i.text)));
  assert.ok(!issues.some((i) => /Keychain/.test(i.text)));
});

test("a custom line with no product has no parts to complain about", () => {
  /* No product means no part list, so there is nothing to colour and nothing to
     report — a custom item is priced by hand. */
  const q = { deliveryDate: "2026-11-27", lines: [{ name: "Hand made", qty: 1, colors: [] }] };
  assert.deepEqual(quoteIssues(q, () => []), []);
});

test("missing parts are found by key, not by label", () => {
  /* Two parts must not be confused because they happen to share a name. */
  const parts = [{ key: "a", label: "Shell" }, { key: "b", label: "Shell" }];
  const way = { colors: [colored("a", "Black", "#111111")] };
  assert.deepEqual(missingPartLabels(way, parts), ["Shell"]);
});

test("a colour with an unreadable hex counts as missing", () => {
  const way = { colors: [{ part: "case", name: "Red", hex: "not-a-color" }] };
  /* The record exists but paints nothing, so the part is still uncoloured. */
  assert.deepEqual(missingPartLabels(way, [{ key: "case", label: "Case" }]), ["Case"]);
  /* And a part whose key does not appear at all is uncoloured too. */
  assert.deepEqual(missingPartLabels(way, SINGLE), ["Body"]);
});

/* ---------------- the colours a quote cannot be saved without ---------------- */

const GAP_FIL = "fil-gap";
const BODY_PART = [{ key: "body", label: "Body", materialId: GAP_FIL }];
const PAIR_PARTS = [
  { key: "case", label: "Case", materialId: "fil-a" },
  { key: "curve", label: "Curve", materialId: "fil-b" },
];

test("a fully coloured quote has no colour gaps", () => {
  const q = {
    lines: [{ id: "l1", name: "Case", qty: 5, colors: [colored("case", "Black", "#1b1b1d"), colored("curve", "Gold", "#d4af37")] }],
  };
  assert.deepEqual(quoteColorGaps(q, () => PAIR_PARTS), []);
});

test("a one-part line with no colour is a gap that names its line", () => {
  const q = { lines: [{ id: "l1", name: "Keychain", qty: 3, colors: [] }] };
  const gaps = quoteColorGaps(q, () => BODY_PART);
  assert.equal(gaps.length, 1);
  assert.equal(gaps[0].lineId, "l1");
  assert.equal(gaps[0].kind, "color");
  assert.match(gaps[0].text, /Keychain/);
  assert.match(gaps[0].text, /Body/);
});

test("the one uncoloured part is named, not the whole line", () => {
  const q = { lines: [{ id: "l1", name: "Case", qty: 5, colors: [colored("case", "Black", "#1b1b1d")] }] };
  const gaps = quoteColorGaps(q, () => PAIR_PARTS);
  assert.equal(gaps.length, 1);
  assert.match(gaps[0].text, /Curve/);
  assert.doesNotMatch(gaps[0].text, /Case: no color for Case/);
});

test("a colour with an unreadable hex is still a gap", () => {
  const q = { lines: [{ id: "l1", name: "Keychain", qty: 3, colors: [{ part: "body", name: "Red", hex: "nope" }] }] };
  assert.equal(quoteColorGaps(q, () => BODY_PART).length, 1);
});

test("each set that makes pieces is checked and named by its number", () => {
  const full = [colored("case", "B", "#111111"), colored("curve", "G", "#222222")];
  const q = {
    lines: [{
      id: "l1", name: "Case", qty: 10,
      colorways: [
        { id: "a", qty: 5, colors: full },
        { id: "b", qty: 5, colors: [colored("case", "B", "#111111")] },
      ],
    }],
  };
  const gaps = quoteColorGaps(q, () => PAIR_PARTS);
  assert.equal(gaps.length, 1);
  assert.equal(gaps[0].kind, "color");
  assert.match(gaps[0].text, /set 2/);
  assert.match(gaps[0].text, /Curve/);
});

test("a set that makes no pieces cannot block a save", () => {
  const full = [colored("case", "B", "#111111"), colored("curve", "G", "#222222")];
  const q = {
    lines: [{
      id: "l1", name: "Case", qty: 7,
      colorways: [
        { id: "a", qty: 7, colors: full },
        { id: "b", qty: 0, colors: [] },
      ],
    }],
  };
  assert.deepEqual(quoteColorGaps(q, () => PAIR_PARTS), []);
});

test("pieces that no colour set claims are a gap, because they have no colour", () => {
  const full = [colored("case", "B", "#111111"), colored("curve", "G", "#222222")];
  const q = {
    lines: [{
      id: "l1", name: "Case", qty: 10,
      colorways: [
        { id: "a", qty: 4, colors: full },
        { id: "b", qty: 0, colors: full },
      ],
    }],
  };
  const gaps = quoteColorGaps(q, () => PAIR_PARTS);
  assert.equal(gaps.length, 1);
  assert.equal(gaps[0].kind, "short");
  assert.match(gaps[0].text, /6 of 10/);
});

test("only colour gaps are reported, not the other things quoteIssues warns about", () => {
  /* No delivery date, a claim of too many pieces, and print text left blank are
     all real warnings. None of them is a missing colour, so none blocks a save. */
  const full = [colored("case", "B", "#111111"), colored("curve", "G", "#222222")];
  const q = {
    deliveryDate: "",
    lines: [{
      id: "l1", name: "Case", qty: 5,
      colorways: [{ id: "a", qty: 4, colors: full }, { id: "b", qty: 6, colors: full }],
    }],
  };
  assert.deepEqual(quoteColorGaps(q, () => PAIR_PARTS), []);
  assert.ok(quoteIssues(q, () => PAIR_PARTS).length > 0);
});

test("a zero-quantity line and a custom line have no colour gap", () => {
  const q = {
    lines: [
      { id: "l1", name: "Case", qty: 0, colors: [] },
      { id: "l2", name: "Hand made", qty: 1, colors: [] },
    ],
  };
  assert.deepEqual(quoteColorGaps(q, (line) => (line.id === "l1" ? BODY_PART : [])), []);
});

test("a part whose material has no colours to pick never blocks a save", () => {
  /* The picker says "No colors on this material" and offers nothing to choose.
     Blocking on it would make the quote impossible to save. */
  const q = { lines: [{ id: "l1", name: "Keychain", qty: 3, colors: [] }] };
  assert.deepEqual(quoteColorGaps(q, () => BODY_PART, (materialId) => materialId !== GAP_FIL), []);
  assert.equal(quoteColorGaps(q, () => BODY_PART, (materialId) => materialId === GAP_FIL).length, 1);
});

test("only the line with the gap is named on a multi-line quote", () => {
  const q = {
    lines: [
      { id: "l1", name: "Keychain", qty: 2, colors: [colored("body", "B", "#111111")] },
      { id: "l2", name: "Grip", qty: 3, colors: [] },
    ],
  };
  const gaps = quoteColorGaps(q, () => BODY_PART);
  assert.equal(gaps.length, 1);
  assert.equal(gaps[0].lineId, "l2");
  assert.match(gaps[0].text, /Grip/);
});

test("looking for colour gaps changes nothing on the quote", () => {
  const q = { lines: [{ id: "l1", name: "Case", qty: 5, colors: [colored("case", "Black", "#1b1b1d")] }] };
  const before = JSON.stringify(q);
  quoteColorGaps(q, () => PAIR_PARTS);
  assert.equal(JSON.stringify(q), before);
});

test("a quote with no lines has no colour gap to report", () => {
  assert.deepEqual(quoteColorGaps({ lines: [] }, () => PAIR_PARTS), []);
  assert.deepEqual(quoteColorGaps(null, () => PAIR_PARTS), []);
});

/* ---- a colour the picker cannot offer is not a colour to demand ---- */

const IN = { id: "c1", name: "Black", hex: "#111111", inStock: true };
const OUT = { id: "c2", name: "Red", hex: "#cc2222", inStock: false };

test("a spool is pickable when it lists any colour that is not out of stock", () => {
  assert.equal(filamentHasPickableColor({ colors: [IN] }), true);
  /* inStock is only ever false when the shop unticked it; absent means in stock. */
  assert.equal(filamentHasPickableColor({ colors: [{ id: "c3", name: "Grey", hex: "#808080" }] }), true);
  assert.equal(filamentHasPickableColor({ colors: [OUT, IN] }), true);
});

test("a spool whose every colour is out of stock is not pickable, and says so", () => {
  const allOut = { colors: [OUT, { ...OUT, id: "c4" }] };
  assert.equal(filamentHasPickableColor(allOut), false);
  assert.equal(filamentColorsAllOut(allOut), true);
});

test("no colours at all is not the same as every colour out of stock", () => {
  for (const fil of [null, undefined, {}, { colors: [] }, { colors: "x" }]) {
    assert.equal(filamentHasPickableColor(fil), false, JSON.stringify(fil));
    assert.equal(filamentColorsAllOut(fil), false, JSON.stringify(fil));
  }
  assert.equal(filamentColorsAllOut({ colors: [IN] }), false);
});

test("a part whose colours are all out of stock never blocks a save", () => {
  /* The page answers hasPalette from filamentHasPickableColor, so an all-out spool
     reads as "nothing to pick", the same as a spool with no palette. */
  const fils = { out: { colors: [OUT] }, ok: { colors: [IN] } };
  const hasPalette = (materialId) => filamentHasPickableColor(fils[materialId]);
  const parts = [
    { key: "a", label: "Case", materialId: "out" },
    { key: "b", label: "Flat", materialId: "ok" },
  ];
  const q = { lines: [{ id: "l1", name: "Pair", qty: 2, colors: [] }] };
  const gaps = quoteColorGaps(q, () => parts, hasPalette);
  assert.equal(gaps.length, 1, "only the part that can be picked is demanded");
  assert.match(gaps[0].text, /Flat/);
  assert.doesNotMatch(gaps[0].text, /Case/);
});

test("once every colour of a spool is back in stock the part blocks again", () => {
  const fil = { colors: [OUT] };
  const parts = [{ key: "a", label: "Case", materialId: "m" }];
  const q = { lines: [{ id: "l1", name: "Case", qty: 1, colors: [] }] };
  assert.equal(quoteColorGaps(q, () => parts, () => filamentHasPickableColor(fil)).length, 0);
  fil.colors = [{ ...OUT, inStock: true }];
  assert.equal(quoteColorGaps(q, () => parts, () => filamentHasPickableColor(fil)).length, 1);
});

/* ---------------- a refused quantity is reported, not tosed away ---------------- */

test("a refused quantity knows what was asked for and what fitted", () => {
  /* 4 already assigned, 10 asked for, 3 free: the record has to carry all
     three numbers so the panel can explain it without recomputing. */
  const ways = [{ id: "a", qty: 4 }, { id: "b", qty: 0 }];
  const allowed = clampColorwayQty(7, ways, "b", 10);
  assert.equal(allowed, 3);
  assert.ok(10 > allowed);
});

test("a value that fits leaves nothing to complain about", () => {
  const ways = [{ id: "a", qty: 4 }, { id: "b", qty: 0 }];
  const allowed = clampColorwayQty(7, ways, "b", 2);
  assert.equal(allowed, 2);
  assert.equal(2 > allowed, false);
});

test("a fully assigned order admits no further pieces", () => {
  /* This is what makes the error say "all pieces are already assigned" rather
     than offering a confusing "0 of 7". */
  const ways = [{ id: "a", qty: 7 }, { id: "b", qty: 0 }];
  assert.equal(colorwayQtyCeiling(7, ways, "b"), 0);
  assert.equal(clampColorwayQty(7, ways, "b", 50), 0);
});

test("raising the line total makes room that was previously refused", () => {
  const ways = [{ id: "a", qty: 7 }, { id: "b", qty: 0 }];
  assert.equal(clampColorwayQty(7, ways, "b", 5), 0);
  /* The same request now fits, which is why the refusal is cleared when the
     line quantity changes. */
  assert.equal(clampColorwayQty(12, ways, "b", 5), 5);
});

test("a quote with no delivery date is flagged", () => {
  const q = {
    deliveryDate: "",
    lines: [{ name: "Case", qty: 5, colors: [{ part: "case", name: "B", hex: "#111111" }, { part: "curve", name: "G", hex: "#222222" }] }],
  };
  const issues = quoteIssues(q, () => [{ key: "case", label: "Case" }, { key: "curve", label: "Curve" }]);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].kind, "delivery");
  assert.match(issues[0].text, /delivery date/i);
});

test("a quote with a delivery date is not flagged for it", () => {
  const q = {
    deliveryDate: "2026-11-27",
    lines: [{ name: "Case", qty: 5, colors: [{ part: "case", name: "B", hex: "#111111" }, { part: "curve", name: "G", hex: "#222222" }] }],
  };
  const issues = quoteIssues(q, () => [{ key: "case", label: "Case" }, { key: "curve", label: "Curve" }]);
  assert.deepEqual(issues, []);
});

test("an incomplete delivery date is treated as missing", () => {
  /* The field can hold a partial value while it is being typed, and a partial
     date cannot schedule anything. */
  const q = { deliveryDate: "2026-11", lines: [{ name: "X", qty: 1, colors: [] }] };
  const issues = quoteIssues(q, () => []);
  assert.ok(issues.some((i) => i.kind === "delivery"));
});

test("the delivery flag does not hide the colour problems", () => {
  const q = {
    deliveryDate: "",
    lines: [{ name: "Case", qty: 5, colors: [] }],
  };
  const issues = quoteIssues(q, () => [{ key: "case", label: "Case" }]);
  assert.equal(issues.length, 2);
  assert.equal(issues[0].kind, "delivery");
  assert.equal(issues[1].kind, "color");
});

test("an empty quote reports only that, not a missing date as well", () => {
  const issues = quoteIssues({ deliveryDate: "", lines: [] }, () => []);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].kind, "empty");
});

const PRINT_PARTS = [
  { key: "case", label: "Case", printPart: { name: "Case", isPrintText: false } },
  { key: "curve", label: "Curve", printPart: { name: "Curve", isPrintText: true } },
];

test("a print-text part with no words is flagged", () => {
  const q = {
    deliveryDate: "2026-11-27",
    lines: [{
      name: "Keychain", qty: 2,
      colors: [colored("case", "Black", "#111111"), colored("curve", "Gold", "#222222")],
      printTexts: [],
    }],
  };
  const issues = quoteIssues(q, () => PRINT_PARTS);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].kind, "print");
  assert.equal(issues[0].text, "Keychain: no print text for Curve.");
});

test("a print-text part that has words is not flagged", () => {
  const q = {
    deliveryDate: "2026-11-27",
    lines: [{
      name: "Keychain", qty: 2,
      colors: [colored("case", "Black", "#111111"), colored("curve", "Gold", "#222222")],
      printTexts: [{ part: "Curve", text: "KM" }],
    }],
  };
  assert.deepEqual(quoteIssues(q, () => PRINT_PARTS), []);
});

test("whitespace-only print text counts as empty", () => {
  const line = { printTexts: [{ part: "Curve", text: "  \n  " }] };
  assert.deepEqual(missingPrintTextLabels(line, PRINT_PARTS), ["Curve"]);
});

test("a part that is not printed text does not need words", () => {
  const line = { printTexts: [] };
  assert.deepEqual(missingPrintTextLabels(line, [
    { key: "case", label: "Case", printPart: { name: "Case", isPrintText: false } },
  ]), []);
});

test("an older single printText string fills the one flagged part", () => {
  const line = { printText: "Hello" };
  assert.deepEqual(missingPrintTextLabels(line, PRINT_PARTS), []);
});

test("only the empty print part is named when another already has words", () => {
  const parts = [
    { key: "curve", label: "Curve", printPart: { name: "Curve", isPrintText: true } },
    { key: "dome", label: "Dome", printPart: { name: "Dome Text", isPrintText: true } },
  ];
  const line = { printTexts: [{ part: "Curve", text: "KM" }] };
  assert.deepEqual(missingPrintTextLabels(line, parts), ["Dome Text"]);
});

test("a missing print does not hide a missing colour", () => {
  const q = {
    deliveryDate: "2026-11-27",
    lines: [{ name: "Keychain", qty: 2, colors: [], printTexts: [] }],
  };
  const issues = quoteIssues(q, () => PRINT_PARTS);
  assert.equal(issues.length, 2);
  assert.equal(issues[0].kind, "print");
  assert.equal(issues[1].kind, "color");
});
test("quoteProfitSummary drops a test quote even when handed raw quotes", () => {
  const practice = {
    id: "practice",
    number: "KT00001",
    isTest: true,
    lines: [{ qty: 1, unitPrice: 2079060 }],
  };
  const real = { id: "real", number: "KM00018", lines: [{ qty: 2, unitPrice: 100 }] };
  const raw = quoteProfitSummary([practice, real], () => null, RATES2);
  assert.equal(raw.count, 1);
  assert.equal(raw.value, 200);
  assert.equal(raw.cost, 0);
  assert.equal(quoteProfitSummary([practice], () => null, RATES2).value, 0);
});

/* ---------------- product categories ---------------- */

test("a category label is trimmed and its runs collapsed, blank stays unfiled", () => {
  assert.equal(normalizeCategory("  Planters  "), "Planters");
  assert.equal(normalizeCategory("Home   Decor"), "Home Decor");
  assert.equal(normalizeCategory(""), "");
  assert.equal(normalizeCategory(null), "");
  /* A pasted paragraph must not become a filter chip. */
  assert.equal(normalizeCategory("x".repeat(60)).length, 40);
});

test("a category id is known only to the list that holds it", () => {
  const home = newCategoryId();
  const list = [{ id: home, name: "Home" }];
  assert.equal(hasCategory(list, home), true);
  assert.equal(hasCategory(list, ` ${home} `), true, "a picked id is trimmed like every other");
  assert.equal(hasCategory(list, "cat0000dead"), false, "a ghost id is not a category");
  assert.equal(hasCategory(list, ""), false, "empty is not a category to file under");
  assert.equal(hasCategory([], home), false);
  assert.equal(hasCategory(null, home), false);
});

test("a category id is minted in one shape and nothing else is a category", () => {
  const a = newCategoryId();
  const b = newCategoryId();
  assert.match(a, /^cat[0-9a-f]{8}$/);
  assert.notEqual(a, b, "two mints must not collide on one list");
  assert.equal(isCategoryId(a), true);
  assert.equal(isCategoryId("cat123"), false);
  assert.equal(isCategoryId("c-12345678"), false, "a customer id is not a category id");
  assert.equal(isCategoryId(""), false);
});

test("the stored list drops nameless and repeated rows and keeps its order", () => {
  const a = newCategoryId();
  const b = newCategoryId();
  const list = normalizeCategories([
    { id: a, name: "  Planters  " },
    { id: b, name: "Home   Decor" },
    { id: a, name: "Planters again" },
    { id: b, name: "   " },
    { id: "nope", name: "Bad id" },
    { id: newCategoryId(), name: "x".repeat(60) },
    null,
  ]);
  assert.equal(list.length, 3, "one row per id, no nameless row, no foreign id");
  assert.deepEqual(list[0], { id: a, name: "Planters" });
  assert.deepEqual(list[1], { id: b, name: "Home Decor" });
  assert.equal(list[2].name.length, 40, "a pasted paragraph is capped like any label");
  assert.deepEqual(normalizeCategories(null), []);
});

test("one label is one category whatever its case, and the first spelling wins", () => {
  const home = newCategoryId();
  const planters = newCategoryId();
  const list = normalizeCategories([
    { id: home, name: "home" },
    { id: planters, name: "Planters" },
    { id: newCategoryId(), name: " Home " },
  ]);
  assert.deepEqual(
    list,
    [{ id: home, name: "home" }, { id: planters, name: "Planters" }],
    "the row typed first keeps its spelling; the later case variant is not a second category",
  );
  assert.deepEqual(normalizeCategories(null), []);
});

test("a case variant never makes a second chip, and the dropped row files nothing", () => {
  const first = newCategoryId();
  const second = newCategoryId();
  const chips = categoryChips(
    [{ id: first, name: "Home" }, { id: second, name: "home" }],
    [{ id: "p1", categoryId: second }, { id: "p2", categoryId: first }],
  );
  assert.deepEqual(
    chips,
    [{ id: first, name: "Home", count: 1 }],
    "one chip for the label, counting only the id the list kept",
  );
});

test("a category add refuses a name the list already holds, in any case", () => {
  const home = newCategoryId();
  const list = [{ id: home, name: "Home" }];
  assert.equal(addCategory(list, " home "), null, "one label, one chip");
  assert.equal(addCategory(list, "   "), null, "a blank name adds nothing");
  const next = addCategory(list, " Planters ");
  assert.deepEqual(next.map((c) => c.name), ["Home", "Planters"], "a new label is trimmed and appended");
  assert.equal(next[0].id, home, "the stored row keeps its id");
  assert.match(next[1].id, /^cat[0-9a-f]{8}$/, "the new row is minted in the one shape");
});

test("a rename keeps the id, so filed products stay filed", () => {
  const home = newCategoryId();
  const planters = newCategoryId();
  const list = [{ id: home, name: "Home" }, { id: planters, name: "Planters" }];
  const products = [{ id: "p1", categoryId: home }];
  assert.deepEqual(
    renameCategory(list, home, "Home Decor"),
    [{ id: home, name: "Home Decor" }, { id: planters, name: "Planters" }],
    "the id survives the label change",
  );
  assert.deepEqual(
    categoryChips(renameCategory(list, home, "Home Decor"), products),
    [{ id: home, name: "Home Decor", count: 1 }, { id: planters, name: "Planters", count: 0 }],
    "the card still counts under the new label",
  );
  assert.equal(renameCategory(list, home, "planters"), null, "a name another category holds is refused");
  assert.equal(renameCategory(list, "cat0000dead", "Anything"), null, "an unknown id renames nothing");
  assert.equal(renameCategory(list, planters, "  "), null, "a blank name renames nothing");
});

test("a rename to the label it already holds writes nothing", () => {
  const home = newCategoryId();
  const planters = newCategoryId();
  const list = [{ id: home, name: "Home" }, { id: planters, name: "Planters" }];
  /* The panel renames on blur, so a click out of the box must not cost a
     full-state write. Only a label that differs is a rename. */
  assert.equal(renameCategory(list, home, "Home"), null);
  assert.equal(renameCategory(list, home, "  Home  "), null, "a padded copy of the same label is not a rename");
  assert.deepEqual(
    renameCategory(list, home, "HOME"),
    [{ id: home, name: "HOME" }, { id: planters, name: "Planters" }],
    "re-spelling the same word in another case is still a rename the owner asked for",
  );
});

test("deleting a category unfiles its products and leaves the rest filed", () => {
  const home = newCategoryId();
  const planters = newCategoryId();
  const products = [
    { id: "p1", categoryId: home },
    { id: "p2", categoryId: planters },
    { id: "p3", categoryId: home },
    { id: "p4", categoryId: "" },
  ];
  const next = removeCategory([{ id: home, name: "Home" }, { id: planters, name: "Planters" }], home, products);
  assert.deepEqual(next.categories, [{ id: planters, name: "Planters" }]);
  assert.deepEqual(
    next.products.map((p) => p.categoryId),
    ["", planters, "", ""],
    "an id no chip can show would otherwise stay on the product",
  );
  assert.deepEqual(
    products.map((p) => p.categoryId),
    [home, planters, home, ""],
    "the array handed in is left alone: the caller assigns what it gets back",
  );
  assert.equal(removeCategory([{ id: home, name: "Home" }], planters, products), null,
    "an id the list does not hold deletes nothing");
  assert.equal(products[1].categoryId, planters, "and unfiles nothing on the way out");
});

test("a list the save sends wins, and a page that sends none keeps the stored one", () => {
  const a = newCategoryId();
  const b = newCategoryId();
  const stored = [{ id: a, name: "Planters" }, { id: b, name: "Home" }];
  assert.deepEqual(mergeCategories(stored, undefined), stored, "an older page cannot erase the list");
  assert.deepEqual(mergeCategories(stored, []), [], "removing the last category sticks");
  assert.deepEqual(
    mergeCategories(stored, [{ id: b, name: "Home Decor" }]),
    [{ id: b, name: "Home Decor" }],
    "a rename arrives as the same id, and the rest goes"
  );
});

test("chips count every product, keep empty categories, and ignore lost ids", () => {
  const a = newCategoryId();
  const b = newCategoryId();
  const ghost = newCategoryId();
  const chips = categoryChips(
    [{ id: a, name: "Planters" }, { id: b, name: "Home" }],
    [
      { id: "p1", categoryId: a },
      { id: "p2", categoryId: a },
      { id: "p3", categoryId: "" },
      { id: "p4" },
      { id: "p5", categoryId: ghost },
    ],
  );
  assert.deepEqual(chips, [
    { id: a, name: "Planters", count: 2 },
    { id: b, name: "Home", count: 0 },
  ]);
  assert.deepEqual(categoryChips(null, null), []);
});
