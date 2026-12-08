/* Electricity is computed from what a printer actually draws, not from its
   nameplate, and the kWh it burns is a quantity the shop can read beside the
   pesos. These pin the rule, the arithmetic, and the rate-set shape that has to
   carry the measurement or a saved slot would drop it. */

import test from "node:test";
import assert from "node:assert/strict";

import {
  deriveRates,
  pieceCost,
  printerDrawWatts,
  printerHourlySplit,
  printerRates,
  rateSetFingerprint,
  rateSetInputs,
} from "../lib/shop-model.mjs";

const printer = (extra = {}) => ({
  id: "prn-a",
  name: "A",
  watts: 600,
  purchasePrice: 20000,
  lifeHours: 4000,
  maintPerHour: 5,
  ...extra,
});

const product = (extra = {}) => ({
  id: "p1",
  name: "Test",
  printerId: "prn-a",
  batchQuantity: 2,
  successfulQuantity: 2,
  parts: [{ id: "t1", name: "Body", minutes: 30, materialId: "fil1", durationBasis: "per_unit" }],
  materialRequirements: [{ id: "m1", grams: 20, materialId: "fil1", measurementBasis: "per_unit" }],
  ...extra,
});

test("an unmeasured printer draws its nameplate, and a measured one wins", () => {
  assert.equal(printerDrawWatts(printer()), 600);
  assert.equal(printerDrawWatts(printer({ avgWatts: "" })), 600);
  /* 0 is not a measurement: no printer on this shop draws nothing. */
  assert.equal(printerDrawWatts(printer({ avgWatts: 0 })), 600);
  assert.equal(printerDrawWatts(printer({ avgWatts: 180 })), 180);
});

test("energy per hour is the draw; the tariff only prices it", () => {
  const split = printerHourlySplit(printer({ avgWatts: 180 }), 12);
  assert.equal(split.kwhPerHour, 0.18);
  assert.equal(split.electricityPerHour, 2.16);
  /* The nameplate is still what a rate set records; it just does not price. */
  const nameplate = printerHourlySplit(printer(), 12);
  assert.equal(nameplate.kwhPerHour, 0.6);
  /* 0.6 × 12 lands a float step off in binary; the shop reads pesos, not floats. */
  assert.ok(Math.abs(nameplate.electricityPerHour - 7.2) < 1e-9);
  /* A different tariff moves the pesos and leaves the energy alone. */
  const dearer = printerHourlySplit(printer({ avgWatts: 180 }), 18);
  assert.equal(dearer.kwhPerHour, split.kwhPerHour);
  assert.ok(Math.abs(dearer.electricityPerHour - 3.24) < 1e-9);
});

test("a piece's cost carries its kWh: the batch's and the piece's share", () => {
  const rates = deriveRates({
    kwh: 12,
    filaments: [{ id: "fil1", name: "PLA", spoolPrice: 500, netGrams: 1000 }],
    printers: [printer({ avgWatts: 180 })],
  });
  const t = pieceCost(product(), rates);
  /* Two pieces at 30 minutes: one hour of printing at 180 W. */
  assert.equal(t.batchKwh, 0.18);
  assert.equal(t.kwh, 0.09);
  assert.equal(t.batchElectricity, 2.16);
  assert.equal(t.electricity, 1.08);
  /* The two are the same fact: energy × tariff. */
  assert.equal(t.batchElectricity, Number((t.batchKwh * 12).toFixed(10)));
});

test("a piece with no print time has no energy to show", () => {
  const rates = deriveRates({
    kwh: 12,
    filaments: [{ id: "fil1", name: "PLA", spoolPrice: 500, netGrams: 1000 }],
    printers: [printer({ avgWatts: 180 })],
  });
  const t = pieceCost(product({ parts: [] }), rates);
  assert.equal(t.batchKwh, 0);
  assert.equal(t.kwh, 0);
});

test("the rate set keeps the measurement, so saved slots do not drop it", () => {
  const withDraw = rateSetInputs({ kwh: 12, printers: [printer({ avgWatts: 180 })] });
  const without = rateSetInputs({ kwh: 12, printers: [printer()] });
  assert.equal(withDraw.printers[0].avgWatts, 180);
  assert.equal(without.printers[0].avgWatts, "");
  assert.notEqual(rateSetFingerprint({ printers: [printer({ avgWatts: 180 })] }),
    rateSetFingerprint({ printers: [printer({ avgWatts: 200 })] }));
  /* An unmeasured printer fingerprints the same as one whose blank was stored. */
  assert.equal(rateSetFingerprint({ printers: [printer()] }),
    rateSetFingerprint({ printers: [printer({ avgWatts: "" })] }));
});

test("the live rates tell the board what each printer draws", () => {
  const rates = printerRates({ kwh: 12, printers: [printer({ avgWatts: 180 })] });
  assert.equal(rates[0].drawWatts, 180);
  assert.equal(rates[0].avgWatts, 180);
  assert.equal(rates[0].electricityPerHour, 2.16);
});
