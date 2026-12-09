import test from "node:test";
import assert from "node:assert/strict";
import {
  productionMinutesByMonth,
  printEnergyKwh,
  printEnergyByMonth,
  printerDrawWatts,
} from "../lib/shop-model.mjs";

test("printEnergyKwh is hours times draw in kW", () => {
  assert.equal(printEnergyKwh(60, 150), 0.15);
  assert.equal(printEnergyKwh(1690, 150), 4.225);
  assert.equal(printEnergyKwh(0, 600), 0);
  assert.equal(printEnergyKwh(60, 0), 0);
});

test("productionMinutesByMonth sums real quotes and skips tests", () => {
  const by = productionMinutesByMonth([
    {
      id: "q1",
      number: "KM00001",
      production: [
        { date: "2026-11-19", minutes: 650 },
        { date: "2026-11-20", minutes: 1040 },
        { date: "2026-12-01", minutes: 30 },
      ],
    },
    {
      id: "q2",
      isTest: true,
      number: "KT00001",
      production: [{ date: "2026-11-19", minutes: 9999 }],
    },
    {
      id: "q3",
      number: "KT00002",
      production: [{ date: "2026-11-19", minutes: 100 }],
    },
  ]);
  assert.equal(by["2026-11"], 1690);
  assert.equal(by["2026-12"], 30);
  assert.equal(by["2026-11"] + (by["2026-10"] || 0), 1690);
});

test("printEnergyByMonth uses the sole printer draw and newest month first", () => {
  const rows = printEnergyByMonth(
    [
      {
        id: "q1",
        number: "KM1",
        production: [
          { date: "2026-11-19", minutes: 60 },
          { date: "2026-10-01", minutes: 120 },
        ],
      },
    ],
    [{ id: "p1", name: "P1S", watts: 150, avgWatts: "" }],
  );
  assert.deepEqual(
    rows.map(function (r) {
      return { month: r.month, minutes: r.minutes, kwh: r.kwh, drawWatts: r.drawWatts };
    }),
    [
      { month: "2026-11", minutes: 60, kwh: 0.15, drawWatts: 150 },
      { month: "2026-10", minutes: 120, kwh: 0.3, drawWatts: 150 },
    ],
  );
  assert.equal(printerDrawWatts({ watts: 150, avgWatts: 180 }), 180);
});

test("several printers: first listed draw until a production row names a printer", () => {
  const rows = printEnergyByMonth(
    [{ id: "q1", number: "KM1", production: [{ date: "2026-11-01", minutes: 60 }] }],
    [
      { id: "a", watts: 100 },
      { id: "b", watts: 400, avgWatts: 200 },
    ],
  );
  assert.equal(rows[0].drawWatts, 100);
  assert.equal(rows[0].kwh, 0.1);
});

test("no printers or no production yields an empty list", () => {
  assert.deepEqual(printEnergyByMonth([{ production: [{ date: "2026-11-01", minutes: 10 }] }], []), []);
  assert.deepEqual(printEnergyByMonth([], [{ watts: 150 }]), []);
});
