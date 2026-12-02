import test from "node:test";
import assert from "node:assert/strict";
import {
  SHOP_SECTIONS,
  DEFAULT_SECTION,
  isShopSection,
  pathForSection,
  sectionFromPathname,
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