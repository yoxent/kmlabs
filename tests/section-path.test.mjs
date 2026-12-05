import test from "node:test";
import assert from "node:assert/strict";
import {
  SHOP_SECTIONS,
  DEFAULT_SECTION,
  isShopSection,
  pathForSection,
  sectionFromPathname,
  CALCULATOR_KINDS,
  DEFAULT_CALCULATOR_KIND,
  pathForCalculator,
  calculatorKindFromPathname,
  isCalculatorKind,
} from "../lib/section-path.mjs";

test("SHOP_SECTIONS lists every shop tab id", () => {
  assert.deepEqual(
    [...SHOP_SECTIONS].sort(),
    ["calculator", "calendar", "customers", "materials", "production", "products", "quotation"].sort(),
  );
  assert.equal(DEFAULT_SECTION, "products");
});

test("isShopSection and pathForSection", () => {
  assert.equal(isShopSection("customers"), true);
  assert.equal(isShopSection("nope"), false);
  assert.equal(pathForSection("quotation"), "/quotation");
  assert.equal(pathForSection("nope"), null);
});

test("sectionFromPathname reads the first segment only", () => {
  assert.equal(sectionFromPathname("/"), null);
  assert.equal(sectionFromPathname("/customers"), "customers");
  assert.equal(sectionFromPathname("/customers/"), "customers");
  assert.equal(sectionFromPathname("/customers/extra"), null);
  assert.equal(sectionFromPathname("/api/state"), null);
  assert.equal(sectionFromPathname(""), null);
});

test("calculator kinds and paths", () => {
  assert.deepEqual([...CALCULATOR_KINDS], ["3d", "cricut", "laser"]);
  assert.equal(DEFAULT_CALCULATOR_KIND, "3d");
  assert.equal(pathForCalculator("3d"), "/calculator");
  assert.equal(pathForCalculator("cricut"), "/calculator/cricut");
  assert.equal(pathForCalculator("laser"), "/calculator/laser");
  assert.equal(pathForCalculator("nope"), null);
  assert.equal(isCalculatorKind("cricut"), true);
});

test("sectionFromPathname accepts calculator kinds", () => {
  assert.equal(sectionFromPathname("/calculator"), "calculator");
  assert.equal(sectionFromPathname("/calculator/cricut"), "calculator");
  assert.equal(sectionFromPathname("/calculator/laser"), "calculator");
  assert.equal(sectionFromPathname("/calculator/3d"), "calculator");
  assert.equal(sectionFromPathname("/calculator/nope"), null);
  assert.equal(sectionFromPathname("/customers/extra"), null);
});

test("calculatorKindFromPathname", () => {
  assert.equal(calculatorKindFromPathname("/calculator"), "3d");
  assert.equal(calculatorKindFromPathname("/calculator/"), "3d");
  assert.equal(calculatorKindFromPathname("/calculator/3d"), "3d");
  assert.equal(calculatorKindFromPathname("/calculator/cricut"), "cricut");
  assert.equal(calculatorKindFromPathname("/quotation"), null);
});