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
  INVENTORY_VIEWS,
  DEFAULT_INVENTORY_VIEW,
  isInventoryView,
  pathForInventory,
  inventoryViewFromPathname,
  CUSTOMER_VIEWS,
  DEFAULT_CUSTOMER_VIEW,
  isCustomerView,
  pathForCustomers,
  customersViewFromPathname,
} from "../lib/section-path.mjs";

test("SHOP_SECTIONS lists every shop tab id", () => {
  assert.deepEqual(
    [...SHOP_SECTIONS].sort(),
    ["calculator", "calendar", "customers", "inventory", "invoices", "materials", "orders", "overview", "production", "products", "quotation"].sort(),
  );
  assert.equal(DEFAULT_SECTION, "overview");
});

test("isShopSection and pathForSection", () => {
  assert.equal(isShopSection("orders"), true);
  assert.equal(isShopSection("nope"), false);
  assert.equal(pathForSection("quotation"), "/quotation");
  assert.equal(pathForSection("nope"), null);
});

test("invoices is a flat section with no child view", () => {
  assert.equal(isShopSection("invoices"), true);
  assert.equal(pathForSection("invoices"), "/invoices");
  assert.equal(sectionFromPathname("/invoices"), "invoices");
  assert.equal(sectionFromPathname("/invoices/extra"), null);
});

test("sectionFromPathname reads the first segment only", () => {
  assert.equal(sectionFromPathname("/"), null);
  assert.equal(sectionFromPathname("/orders"), "orders");
  assert.equal(sectionFromPathname("/orders/"), "orders");
  assert.equal(sectionFromPathname("/orders/extra"), null);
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
  assert.equal(sectionFromPathname("/orders/extra"), null);
});

test("calculatorKindFromPathname", () => {
  assert.equal(calculatorKindFromPathname("/calculator"), "3d");
  assert.equal(calculatorKindFromPathname("/calculator/"), "3d");
  assert.equal(calculatorKindFromPathname("/calculator/3d"), "3d");
  assert.equal(calculatorKindFromPathname("/calculator/cricut"), "cricut");
  assert.equal(calculatorKindFromPathname("/quotation"), null);
});
test("inventory views and paths", () => {
  assert.deepEqual([...INVENTORY_VIEWS], ["overview", "history"]);
  assert.equal(DEFAULT_INVENTORY_VIEW, "overview");
  assert.equal(pathForInventory("overview"), "/inventory");
  assert.equal(pathForInventory("history"), "/inventory/history");
  assert.equal(pathForInventory("nope"), null);
  assert.equal(isInventoryView("history"), true);
  assert.equal(isInventoryView("receive"), false);
  assert.equal(isInventoryView(undefined), false);
  assert.equal(pathForSection("inventory"), "/inventory");
});

test("sectionFromPathname accepts inventory views and nothing deeper", () => {
  assert.equal(sectionFromPathname("/inventory"), "inventory");
  assert.equal(sectionFromPathname("/inventory/"), "inventory");
  assert.equal(sectionFromPathname("/inventory/history"), "inventory");
  assert.equal(sectionFromPathname("/inventory/overview"), "inventory");
  assert.equal(sectionFromPathname("/inventory/nope"), null);
  assert.equal(sectionFromPathname("/inventory/history/extra"), null);
});

test("customers views and paths", () => {
  assert.deepEqual([...CUSTOMER_VIEWS], ["all", "new"]);
  assert.equal(DEFAULT_CUSTOMER_VIEW, "all");
  assert.equal(pathForCustomers("all"), "/customers");
  assert.equal(pathForCustomers("new"), "/customers/new");
  assert.equal(pathForCustomers("nope"), null);
  assert.equal(isCustomerView("new"), true);
  assert.equal(isCustomerView("add"), false);
  assert.equal(isCustomerView(undefined), false);
  assert.equal(pathForSection("customers"), "/customers");
});

test("sectionFromPathname accepts customers views and nothing deeper", () => {
  assert.equal(sectionFromPathname("/customers"), "customers");
  assert.equal(sectionFromPathname("/customers/new"), "customers");
  assert.equal(sectionFromPathname("/customers/all"), "customers");
  assert.equal(sectionFromPathname("/customers/nope"), null);
  assert.equal(sectionFromPathname("/customers/new/extra"), null);
});

test("customersViewFromPathname", () => {
  assert.equal(customersViewFromPathname("/customers"), "all");
  assert.equal(customersViewFromPathname("/customers/"), "all");
  assert.equal(customersViewFromPathname("/customers/new"), "new");
  assert.equal(customersViewFromPathname("/customers/new?x=1#y"), "new");
  assert.equal(customersViewFromPathname("/customers/nope"), null);
  assert.equal(customersViewFromPathname("/customers/new/extra"), null);
  assert.equal(customersViewFromPathname("/orders"), null);
  assert.equal(customersViewFromPathname(""), null);
});

test("inventoryViewFromPathname", () => {
  assert.equal(inventoryViewFromPathname("/inventory"), "overview");
  assert.equal(inventoryViewFromPathname("/inventory/"), "overview");
  assert.equal(inventoryViewFromPathname("/inventory/history"), "history");
  assert.equal(inventoryViewFromPathname("/inventory/history?x=1#y"), "history");
  assert.equal(inventoryViewFromPathname("/inventory/nope"), null);
  assert.equal(inventoryViewFromPathname("/inventory/history/extra"), null);
  assert.equal(inventoryViewFromPathname("/materials"), null);
  assert.equal(inventoryViewFromPathname(""), null);
});
