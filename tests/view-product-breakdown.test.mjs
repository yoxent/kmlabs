import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { breakdownRowsFor, productDisplayTotals } from "../lib/view-product-breakdown.mjs";

function totals(overrides) {
  return {
    material: 100,
    electricity: 10,
    machineCost: 20,
    labor: 30,
    design: 0,
    hardware: 0,
    finishing: 0,
    packaging: 0,
    other: 0,
    otherLines: [],
    failure: 5,
    batchMaterial: 200,
    batchElectricity: 20,
    batchMachineCost: 40,
    batchLabor: 60,
    batchFailure: 10,
    ...overrides,
  };
}

test("module exports the two breakdown helpers and nothing else", async () => {
  const src = await readFile(new URL("../lib/view-product-breakdown.mjs", import.meta.url), "utf8");
  const exports = [...src.matchAll(/^export (?:async )?(?:function|const|let|var|class) ([A-Za-z0-9_$]+)/gm)]
    .map((m) => m[1])
    .sort();
  assert.deepEqual(exports, ["breakdownRowsFor", "productDisplayTotals"]);
});

test("module reads no DOM, storage, or fetch", async () => {
  const src = await readFile(new URL("../lib/view-product-breakdown.mjs", import.meta.url), "utf8");
  const code = src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/"[^"]*"/g, '""')
    .replace(/'[^']*'/g, "''");
  assert.doesNotMatch(code, /\bdocument\b/);
  assert.doesNotMatch(code, /\bwindow\b/);
  assert.doesNotMatch(code, /\blocalStorage\b/);
  assert.doesNotMatch(code, /\bfetch\s*\(/);
});

test("rows keep the base four, then only the extras that are set, then failure", () => {
  assert.deepEqual(breakdownRowsFor(totals()), [
    ["Material", 100],
    ["Electricity", 10],
    ["Machine cost", 20],
    ["Labor", 30],
    ["Failure allowance", 5],
  ]);
  const full = breakdownRowsFor(
    totals({ design: 1, hardware: 2, finishing: 3, packaging: 4, other: 6 }),
  );
  assert.deepEqual(full.slice(4), [
    ["Design / setup", 1],
    ["Hardware / inserts", 2],
    ["Finishing / consumables", 3],
    ["Packaging", 4],
    ["Other", 6],
    ["Failure allowance", 5],
  ]);
});

test("named other lines replace the single Other row and skip blank amounts", () => {
  const rows = breakdownRowsFor(
    totals({
      other: 99,
      otherLines: [
        { name: "  Insert  ", amount: 7 },
        { name: "Skipped", amount: 0 },
        { name: "", amount: 3 },
      ],
    }),
  );
  assert.deepEqual(rows.slice(-3), [
    ["Insert", 7],
    ["Other", 3],
    ["Failure allowance", 5],
  ]);
  assert.equal(rows.some((r) => r[1] === 99), false);
});

test("a loss batch shows batch figures and no extra cost rows", () => {
  const rows = breakdownRowsFor(
    totals({ totalLoss: true, design: 9, other: 4, otherLines: [{ name: "x", amount: 2 }] }),
  );
  assert.deepEqual(rows, [
    ["Material", 200],
    ["Electricity", 20],
    ["Machine cost", 40],
    ["Labor", 60],
    ["Failure allowance", 10],
  ]);
});

test("display totals round each line so the lines add up to the printed total", () => {
  const display = productDisplayTotals(totals({ material: 1.004, electricity: 1.004 }));
  assert.deepEqual(display.lines, [1, 1, 20, 30, 5]);
  assert.equal(display.total, 57);
  assert.deepEqual(display.rows[0], ["Material", 1.004]);
  assert.equal(display.rows.length, display.lines.length);
});
