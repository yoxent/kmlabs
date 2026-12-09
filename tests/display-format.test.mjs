import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  cents,
  displayedLines,
  gramsLoose,
  hoursShort,
  moneyOrDash,
  quoteGrams,
  quoteMinutes,
  tightUnits,
} from "../lib/display-format.mjs";

test("module exports the ten moved formatters and nothing else", async () => {
  const src = await readFile(new URL("../lib/display-format.mjs", import.meta.url), "utf8");
  const exports = [...src.matchAll(/^export (?:async )?(?:function|const|let|var|class) ([A-Za-z0-9_$]+)/gm)]
    .map((m) => m[1])
    .sort();
  assert.deepEqual(exports, [
    "cents",
    "displayedLines",
    "gramsLoose",
    "hoursShort",
    "moneyOrDash",
    "quoteGrams",
    "quoteMinutes",
    "tightUnits",
  ]);
});

test("module reads no DOM, storage, state, or fetch", async () => {
  const src = await readFile(new URL("../lib/display-format.mjs", import.meta.url), "utf8");
  const code = src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/"[^"]*"/g, '""')
    .replace(/'[^']*'/g, "''");
  assert.doesNotMatch(code, /\bdocument\b/);
  assert.doesNotMatch(code, /\bwindow\b/);
  assert.doesNotMatch(code, /\bstate\b/);
  assert.doesNotMatch(code, /\blocalStorage\b/);
  assert.doesNotMatch(code, /\bfetch\s*\(/);
});

test("moneyOrDash shows a dash for anything not finite", () => {
  assert.equal(moneyOrDash(12.5), "₱12.50");
  assert.equal(moneyOrDash("7"), "₱7.00");
  assert.equal(moneyOrDash(0), "₱0.00");
  assert.equal(moneyOrDash("abc"), "—");
  assert.equal(moneyOrDash(NaN), "—");
  assert.equal(moneyOrDash(Infinity), "—");
  assert.equal(moneyOrDash(null), "₱0.00");
});

test("cents rounds to two places", () => {
  assert.equal(cents(1.234), 1.23);
  assert.equal(cents(2.345), 2.35);
  assert.equal(cents("3.999"), 4);
  assert.equal(cents(null), 0);
  assert.equal(cents("abc"), 0);
});

test("displayedLines sums the rounded lines, not the raw values", () => {
  /* 1.005 × 100 is 100.49999… in binary, so the stored behaviour rounds it to
     1; 1.006 rounds up. This is the pre-move behaviour, not a new choice. */
  assert.deepEqual(displayedLines([1.005, 1.006]).lines, [1, 1.01]);
  const shown = displayedLines([1.006, 1.006, 1.006]);
  assert.deepEqual(shown.lines, [1.01, 1.01, 1.01]);
  /* 1.01 × 3 = 3.03: the printed total equals the printed column. */
  assert.equal(shown.sum, 3.03);
  assert.deepEqual(displayedLines([0.1, 0.2]), { lines: [0.1, 0.2], sum: 0.3 });
  assert.deepEqual(displayedLines([]), { lines: [], sum: 0 });
});

test("gramsLoose keeps a space and two decimals only when not whole", () => {
  assert.equal(gramsLoose(21), "21 g");
  assert.equal(gramsLoose(21.456), "21.46 g");
  assert.equal(gramsLoose(0), "0 g");
  assert.equal(gramsLoose("bad"), "0.00 g");
});

test("quoteGrams drops the space and quoteMinutes drops it for minutes only", () => {
  assert.equal(quoteGrams(21), "21g");
  assert.equal(quoteGrams(21.5), "21.50g");
  assert.equal(quoteMinutes(45), "45min");
  assert.equal(quoteMinutes(90), "1 h 30 min");
  assert.equal(quoteMinutes(60), "1 h");
  assert.equal(quoteMinutes(24 * 60), "1 d");
});

test("tightUnits tightens grams and minutes but not an hour or day part", () => {
  assert.equal(tightUnits("PLA 21 g · 88 min"), "PLA 21g · 88min");
  assert.equal(tightUnits("1,200 g"), "1,200g");
  assert.equal(tightUnits("2 h 30 min"), "2 h 30 min");
  assert.equal(tightUnits("1 d 5 h"), "1 d 5 h");
  assert.equal(tightUnits(""), "");
  assert.equal(tightUnits(null), "");
});

test("hoursShort shows a decimal only when the hours are not whole", () => {
  assert.equal(hoursShort(0), "0");
  assert.equal(hoursShort(30), "0.5");
  assert.equal(hoursShort(45), "0.8");
  assert.equal(hoursShort(60), "1");
  assert.equal(hoursShort(90), "1.5");
  assert.equal(hoursShort(null), "0");
});
