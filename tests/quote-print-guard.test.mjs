import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { quotePrintTextGaps } from "../lib/shop-model.mjs";

/* Print text is the colour guard's twin: a print-enabled part with nothing
   written cannot go to the printer, so Save / Update / Duplicate refuse.

   The rule is per line, not per colour set. Text is stored on the line
   (`line.printTexts`), so the only two conditions are quantity and a blank part.
   `quoteIssues` reports the same gap as a warning; this is the narrower list the
   button refuses on, and the two must not disagree about which part is blank. */

/* A line's parts as the blob builds them (`lineColorParts`): one row per part,
   with the product's own part under `printPart`. */
function part(name, isPrintText) {
  return { key: "k-" + name, label: name, materialId: "m1", printPart: { name, isPrintText } };
}

const CASE_AND_CURVE = [part("Case", true), part("Curve", true), part("Flat", false)];

function quoteWith(line) {
  return { lines: [Object.assign({ id: "l1", name: "Katinko", qty: 5 }, line)] };
}

test("a print-enabled part with no text is a gap, naming the part", () => {
  const gaps = quotePrintTextGaps(quoteWith({ printTexts: [] }), () => CASE_AND_CURVE);
  assert.equal(gaps.length, 1);
  assert.equal(gaps[0].lineId, "l1");
  assert.equal(gaps[0].kind, "print");
  assert.match(gaps[0].text, /Katinko: no print text for Case, Curve\./);
});

test("whitespace is not text, and a filled part leaves only the other", () => {
  const gaps = quotePrintTextGaps(
    quoteWith({
      printTexts: [
        { part: "Case", text: "  \n " },
        { part: "Curve", text: "KM" },
      ],
    }),
    () => CASE_AND_CURVE,
  );
  assert.equal(gaps.length, 1);
  assert.match(gaps[0].text, /no print text for Case\./);
});

test("every print-enabled part filled is no gap, and a non-print part is never asked", () => {
  const gaps = quotePrintTextGaps(
    quoteWith({
      printTexts: [
        { part: "Case", text: "A" },
        { part: "Curve", text: "B" },
      ],
    }),
    () => CASE_AND_CURVE,
  );
  assert.deepEqual(gaps, []);
});

test("a zero-quantity line makes no pieces, so it needs no text", () => {
  const gaps = quotePrintTextGaps(
    { lines: [{ id: "l1", name: "Katinko", qty: 0, printTexts: [] }] },
    () => CASE_AND_CURVE,
  );
  assert.deepEqual(gaps, []);
});

/* The gap is only useful if the line says so: a collapsed row whose part is
   blank used to print no print segment at all, so the line that blocks Save
   looked like a line with no print work. */
test("a collapsed line names the print part Save will refuse", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const fn = html.indexOf("function linePrintFoldSummary");
  assert.ok(fn >= 0);
  const body = html.slice(fn, html.indexOf("function quotationLinePrintSnap", fn));
  assert.match(body, /if \(!String\(val \|\| ""\)\.trim\(\)\) \{ blank\.push\(name\); return; \}/);
  assert.match(body, /if \(blank\.length\) words\.unshift\("Needs text · " \+ blank\.join\(" \+ "\)\);/);
  assert.doesNotMatch(body, /if \(!String\(val \|\| ""\)\.trim\(\)\) return;/, "the blank is no longer skipped");
});

test("an older single printText string fills a lone flagged part", () => {
  const gaps = quotePrintTextGaps(quoteWith({ printTexts: [], printText: "KM" }), () => [
    part("Case", true),
  ]);
  assert.deepEqual(gaps, []);
});

test("a product with no print-enabled part asks for nothing", () => {
  assert.deepEqual(
    quotePrintTextGaps(quoteWith({ printTexts: [] }), () => [part("Flat", false)]),
    [],
  );
});

test("a line with no id is still refused, without an id to open", () => {
  const gaps = quotePrintTextGaps({ lines: [{ name: "", qty: 1, printTexts: [] }] }, () => [
    part("Case", true),
  ]);
  assert.equal(gaps.length, 1);
  assert.equal(gaps[0].lineId, "");
  assert.match(gaps[0].text, /^Line 1: no print text/);
});

/* The blob is the only place the button asks; a rule that nothing calls is not a
   guard. These pins read the page's own source because the refusal lives in a
   click handler, which no unit test can reach. */
test("the Save/Update button asks for print text, and the completed copy keeps its own check", async () => {
  const blob = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(
    blob,
    /if \(!requireColors\(\)\) return;\r?\n\s*if \(!requirePrintTexts\(\)\) return;/,
    "Save and Update share one button, so the print check sits beside the colour check",
  );
  assert.match(blob, /requirePrintTexts\("This copy is not saved yet\. Add the missing print text/);
  assert.match(
    blob,
    /setQuoteLinePrintOpen\(gap\.lineId, true\)/,
    "a refusal opens the line's Print text fold",
  );
  assert.match(
    blob,
    /document\.querySelector\("\[data-line-print=/,
    "and scrolls to the first gap",
  );
});
