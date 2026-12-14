import test from "node:test";
import assert from "node:assert/strict";
import { normalizePrintTexts, migrateLegacyPrintText } from "../lib/quote-print.mjs";

test("normalizePrintTexts drops empty and trims", () => {
  assert.deepEqual(
    normalizePrintTexts([
      { part: " Curve ", text: "  Hi  " },
      { part: "X", text: "   " },
      null,
    ]),
    [{ part: "Curve", text: "Hi" }],
  );
});

test("migrateLegacyPrintText maps single flagged part", () => {
  const parts = [
    { name: "Case", isPrintText: false },
    { id: "t-curve", name: "Curve", isPrintText: true },
  ];
  assert.deepEqual(
    migrateLegacyPrintText({ printText: "Hello" }, parts),
    [{ part: "t-curve", text: "Hello" }],
  );
});

test("migrateLegacyPrintText falls back to the name when the part has no id", () => {
  assert.deepEqual(
    migrateLegacyPrintText({ printText: "Hello" }, [{ name: "Curve", isPrintText: true }]),
    [{ part: "Curve", text: "Hello" }],
  );
});

test("migrateLegacyPrintText keeps unlabeled entry when not exactly one flag", () => {
  assert.deepEqual(
    migrateLegacyPrintText({ printText: "Hello" }, [
      { name: "A", isPrintText: true },
      { name: "B", isPrintText: true },
    ]),
    [{ part: "", text: "Hello" }],
  );
});

/* Parity matrix for the print-text helpers the blob used to mirror. */
test("normalizePrintTexts parity: fee, zero fee, drop empty, trim", () => {
  assert.deepEqual(
    normalizePrintTexts([
      { part: " Case ", text: "  Hi  ", customFee: 15 },
      { part: "X", text: "   " },
      { part: "Y", text: "Ok", customFee: 0 },
      { part: "Z", text: "NoFee" },
      null,
      { part: "Bad", text: "X", customFee: -1 },
    ]),
    [
      { part: "Case", text: "Hi", customFee: 15 },
      { part: "Y", text: "Ok", customFee: 0 },
      { part: "Z", text: "NoFee" },
      { part: "Bad", text: "X" },
    ],
  );
});

test("migrateLegacyPrintText parity: empty, missing, single flag, multi flag", () => {
  assert.equal(migrateLegacyPrintText(null, []), undefined);
  assert.equal(migrateLegacyPrintText({ printText: "   " }, []), undefined);
  assert.equal(migrateLegacyPrintText({ printTexts: [] }, []), undefined);
  assert.deepEqual(
    migrateLegacyPrintText({ printText: "Hello" }, [{ id: "t1", name: "Curve", isPrintText: true }]),
    [{ part: "t1", text: "Hello" }],
  );
  assert.deepEqual(
    migrateLegacyPrintText({ printText: "Hello" }, []),
    [{ part: "", text: "Hello" }],
  );
});
