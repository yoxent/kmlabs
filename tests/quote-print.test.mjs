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
    { name: "Curve", isPrintText: true },
  ];
  assert.deepEqual(
    migrateLegacyPrintText({ printText: "Hello" }, parts),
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
