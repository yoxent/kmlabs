import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { deriveRates } from "../lib/shop-model.mjs";
import { calculatorView } from "../lib/view-calculator.mjs";

function sampleInputs(overrides) {
  return {
    wastePct: 5,
    failurePct: 5,
    kwh: 16,
    capacityHoursPerDay: 8,
    targetMarkupPct: 122,
    taxPct: 3,
    platformFeePct: 0,
    platformFixedFee: 0,
    promoPct: 0,
    wholesaleDiscountPct: 0,
    filaments: [{ id: "pla", name: "PLA", spoolPrice: 1000, netGrams: 1000, colors: [] }],
    printers: [{
      id: "pr1",
      name: "A1",
      watts: 150,
      purchasePrice: 50000,
      lifeHours: 5000,
      maintPerHour: 2,
    }],
    ...overrides,
  };
}

function sampleState(inputOverrides) {
  return { inputs: sampleInputs(inputOverrides) };
}

test("the ads card pairs a month's spend with that month's sales", () => {
  const rates = deriveRates(sampleInputs());
  const state = {
    inputs: sampleInputs(),
    adWeeks: [{ id: "w1", start: "2026-11-03", end: "2026-11-09", amount: 1000 }],
  };
  /* Ads but nothing collected that month: no percentage to state, and a 0%
     would read as "the ads cost nothing". */
  const bare = calculatorView(state, {}, { rates }).ads.months[0];
  assert.equal(bare.sales, 0);
  assert.equal(bare.shareLabel, "no sales yet");

  const sold = calculatorView(
    {
      ...state,
      quotes: [{
        id: "q1",
        lines: [{ qty: 1, unitPrice: 4000 }],
        statusDates: { payment: { "DP paid": "2026-11-10" } },
      }],
    },
    {},
    { rates },
  ).ads.months[0];
  assert.equal(sold.sales, 4000);
  assert.equal(sold.sharePct, 25);
  assert.equal(sold.shareLabel, "25.0% of sales");
});

test("view-calculator exports only calculatorView", async () => {
  const src = await readFile(new URL("../lib/view-calculator.mjs", import.meta.url), "utf8");
  const exports = [...src.matchAll(/^export (?:async )?(?:function|const|let|var|class) ([A-Za-z0-9_$]+)/gm)].map(
    (m) => m[1],
  );
  assert.deepEqual(exports, ["calculatorView"]);
});

test("module source has no DOM APIs", async () => {
  const src = await readFile(new URL("../lib/view-calculator.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(src, /\bdocument\b/);
  assert.doesNotMatch(src, /\bwindow\b/);
  assert.doesNotMatch(src, /\binnerHTML\b/);
  assert.doesNotMatch(src, /\blocalStorage\b/);
});

test("panels are machine, loss, pricing with field groups", () => {
  const rates = deriveRates(sampleInputs());
  const snap = calculatorView(sampleState(), {}, { rates });
  assert.deepEqual(snap.panels.map((p) => p.id), ["machine", "loss", "pricing"]);
  assert.ok(snap.panels[0].fields.some((f) => f.key === "kwh"));
  assert.ok(snap.panels[1].fields.some((f) => f.key === "wastePct"));
  assert.ok(snap.panels[2].fields.some((f) => f.key === "targetMarkupPct"));
  assert.equal(snap.panels[0].fields.find((f) => f.key === "kwh").value, "16");
});

test("strip labels materials count and single-printer machine rate", () => {
  const rates = deriveRates(sampleInputs());
  const snap = calculatorView(sampleState(), {}, { rates });
  assert.equal(snap.strip.materialsCount, 1);
  assert.equal(snap.strip.materialsLabel, "1");
  assert.match(snap.strip.machineLabel, /\/h$/);
  assert.doesNotMatch(snap.strip.machineLabel, /printers/);
});

test("multi-printer strip uses printer count label", () => {
  const inputs = sampleInputs({
    printers: [
      { id: "pr1", name: "A1", watts: 150, purchasePrice: 50000, lifeHours: 5000, maintPerHour: 2 },
      { id: "pr2", name: "X1", watts: 200, purchasePrice: 40000, lifeHours: 4000, maintPerHour: 1 },
    ],
  });
  const rates = deriveRates(inputs);
  const snap = calculatorView({ inputs }, {}, { rates });
  assert.equal(snap.strip.machineLabel, "2 printers");
  assert.equal(snap.panels[0].printers.length, 2);
  assert.equal(snap.panels[0].printers[0].canRemove, true);
});

test("panel and printer folds default open; false closes", () => {
  const rates = deriveRates(sampleInputs());
  const open = calculatorView(sampleState(), {}, { rates });
  assert.equal(open.panels[0].open, true);
  assert.equal(open.panels[0].printers[0].open, true);

  const closed = calculatorView(sampleState(), {}, {
    rates,
    panelFolds: { machine: false, loss: true, pricing: false },
    printerFolds: { pr1: false },
  });
  assert.equal(closed.panels[0].open, false);
  assert.equal(closed.panels[1].open, true);
  assert.equal(closed.panels[2].open, false);
  assert.equal(closed.panels[0].printers[0].open, false);
});

test("pricing warning impossible when fees + tax leave nothing", () => {
  const inputs = sampleInputs({ taxPct: 50, platformFeePct: 50 });
  const rates = deriveRates(inputs);
  const snap = calculatorView({ inputs }, {}, { rates });
  assert.equal(snap.panels[2].warning?.kind, "impossible");
  assert.match(snap.panels[2].warning.title, /No price/);
});

test("pricing warning thinTake when take is high but under 100", () => {
  const inputs = sampleInputs({ taxPct: 50, platformFeePct: 40 });
  const rates = deriveRates(inputs);
  const snap = calculatorView({ inputs }, {}, { rates });
  assert.equal(snap.panels[2].warning?.kind, "thinTake");
});

test("selectPrinterNameId only when id exists", () => {
  const rates = deriveRates(sampleInputs());
  const hit = calculatorView(sampleState(), {}, { rates, selectPrinterNameId: "pr1" });
  assert.equal(hit.selectPrinterNameId, "pr1");
  const miss = calculatorView(sampleState(), {}, { rates, selectPrinterNameId: "gone" });
  assert.equal(miss.selectPrinterNameId, "");
});

test("printer cards carry rate labels and field values", () => {
  const rates = deriveRates(sampleInputs());
  const snap = calculatorView(sampleState(), {}, { rates });
  const pr = snap.panels[0].printers[0];
  assert.equal(pr.name, "A1");
  assert.equal(pr.canRemove, false);
  assert.equal(pr.rateSuffix, "per print-hour");
  assert.match(pr.rateValueLabel, /₱/);
  assert.equal(pr.fields.find((f) => f.key === "watts").value, "150");
});
