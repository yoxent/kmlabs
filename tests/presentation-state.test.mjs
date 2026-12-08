import test from "node:test";
import assert from "node:assert/strict";
import {
  createUi,
  materialSortMode,
  defaultMaterialSortDir,
  compareMaterials,
  filterSortProducts,
  productViewSignature,
  defaultCustSortDir,
  compareCustomers,
  compareProduction,
  nextCustomerSort,
  ORDER_STATUSES,
  PAY_STATUSES,
  DELIVERY_STATUSES,
  recordItemCount,
} from "../lib/presentation-state.mjs";

test("createUi returns the shop presentation defaults", () => {
  const ui = createUi();
  assert.equal(ui.search, "");
  assert.deepEqual(ui.open, {});
  assert.equal(ui.productSort, "az");
  assert.equal(ui.materialSearch, "");
  assert.equal(ui.materialSort, "name-asc");
  assert.equal(ui.custSearch, "");
  assert.equal(ui.custSort, "date-asc");
  assert.equal(ui.custShowCompleted, false);
  assert.equal(ui.custDpMonthKey, "");
  assert.equal(ui.custDirSearch, "");
  assert.equal(ui.custDirSort, "", "the directory opens in the grouping's name order");
  assert.equal(ui.custKey, "");
  assert.equal(ui.prodView, "waiting");
  assert.equal(ui.prodGroup, "owner");
  assert.equal(ui.prodShowCompleted, true);
  assert.equal(ui.prodSearch, "");
  assert.equal(ui.prodSort, "delivery-asc");
});

test("createUi returns a fresh open map each call", () => {
  const a = createUi();
  const b = createUi();
  a.open.x = true;
  assert.equal(b.open.x, undefined);
});

test("materialSortMode normalizes legacy az/za", () => {
  assert.equal(materialSortMode({ materialSort: "az" }), "name-asc");
  assert.equal(materialSortMode({ materialSort: "za" }), "name-desc");
  assert.equal(materialSortMode({ materialSort: "price-desc" }), "price-desc");
  assert.equal(materialSortMode({}), "name-asc");
});

test("defaultMaterialSortDir and defaultCustSortDir pick natural first clicks", () => {
  assert.equal(defaultMaterialSortDir("price"), "desc");
  assert.equal(defaultMaterialSortDir("name"), "asc");
  assert.equal(defaultCustSortDir("total"), "desc");
  assert.equal(defaultCustSortDir("buyer"), "asc");
  assert.equal(defaultCustSortDir("date"), "asc");
});

test("compareMaterials sorts by name then id", () => {
  const a = { id: "2", name: "PLA", spoolPrice: 1000, netGrams: 1000 };
  const b = { id: "1", name: "ABS", spoolPrice: 1000, netGrams: 1000 };
  assert.ok(compareMaterials(a, b, "name-asc") > 0);
  assert.ok(compareMaterials(a, b, "name-desc") < 0);
});

test("filterSortProducts filters by search and honors za", () => {
  const products = [
    { id: "a", name: "Alpha Case" },
    { id: "b", name: "Beta Lid" },
  ];
  const ui = createUi();
  ui.search = "lid";
  ui.productSort = "za";
  const out = filterSortProducts(products, ui);
  assert.deepEqual(out.map((p) => p.id), ["b"]);
});

test("the category chip narrows the list by id and reaches the signature", () => {
  const planters = "cat0000abcd";
  const home = "cat0000beef";
  const products = [
    { id: "a", name: "Alpha Case", categoryId: planters },
    { id: "b", name: "Beta Lid", categoryId: home },
    { id: "c", name: "Gamma Tray", categoryId: "" },
  ];
  const ui = createUi();
  assert.equal(ui.productCategory, "", "every product shows until a chip is picked");

  ui.productCategory = planters;
  assert.deepEqual(filterSortProducts(products, ui).map((p) => p.id), ["a"]);

  /* A stray space around an id is still the same id once it is trimmed. */
  ui.productCategory = "  " + planters + " ";
  assert.deepEqual(filterSortProducts(products, ui).map((p) => p.id), ["a"]);

  ui.productCategory = "cat0000dead";
  assert.deepEqual(filterSortProducts(products, ui).map((p) => p.id), []);

  ui.productCategory = planters;
  assert.notEqual(
    productViewSignature(ui, products, [], [], () => ""),
    productViewSignature(createUi(), products, [], [], () => ""),
    "picking a category redraws the list",
  );
  assert.notEqual(
    productViewSignature(createUi(), [products[0]], [], [], () => ""),
    productViewSignature(
      createUi(),
      [{ id: "a", name: "Alpha Case", categoryId: "" }],
      [],
      [],
      () => "",
    ),
    "refiling a product redraws it, because its name comes from the list",
  );
});

test("productViewSignature ignores typed field values (anti-flicker)", () => {
  const ui = createUi();
  ui.search = "case";
  ui.productSort = "az";
  ui.open.p1 = true;
  const products = [
    {
      id: "p1",
      name: "Case",
      printerId: "pr1",
      laborCost: 20,
      materialRequirements: [{ id: "m1" }],
      parts: [{ id: "t1" }],
      otherCosts: [{ id: "o1" }],
    },
  ];
  const filaments = [{ id: "f1", name: "PLA" }];
  const printers = [{ id: "pr1", name: "A1" }];
  function resolvePrinterId(id) {
    return id || "pr1";
  }
  const a = productViewSignature(ui, products, filaments, printers, resolvePrinterId);
  products[0].laborCost = 99;
  products[0].name = "Case"; // name IS in the signature — changing it must move the sig
  const b = productViewSignature(ui, products, filaments, printers, resolvePrinterId);
  assert.equal(a, b, "labor edits must not change the signature");

  products[0].name = "Case v2";
  const c = productViewSignature(ui, products, filaments, printers, resolvePrinterId);
  assert.notEqual(a, c, "renames must change the signature");

  ui.open.p1 = false;
  const d = productViewSignature(ui, products, filaments, printers, resolvePrinterId);
  assert.notEqual(c, d, "fold state must change the signature");
});

test("compareCustomers and compareProduction use mode strings", () => {
  const early = {
    number: "Q-1",
    buyer: "Ann",
    date: "2026-01-01",
    savedAt: "",
    deliveryDate: "2026-02-01",
    orderStatus: ORDER_STATUSES[0],
    payStatus: PAY_STATUSES[0],
    deliveryStatus: DELIVERY_STATUSES[0],
    lines: [{ qty: 1 }],
  };
  const late = {
    number: "Q-2",
    buyer: "Bob",
    date: "2026-06-01",
    savedAt: "",
    deliveryDate: "2026-03-01",
    orderStatus: ORDER_STATUSES[0],
    payStatus: PAY_STATUSES[0],
    deliveryStatus: DELIVERY_STATUSES[0],
    lines: [{ qty: 3 }, { qty: 2 }],
  };
  assert.ok(compareCustomers(early, late, "date-asc") < 0);
  assert.ok(compareCustomers(early, late, "date-desc") > 0);
  assert.ok(compareCustomers(early, late, "items-desc") > 0);
  assert.equal(recordItemCount(late), 5);

  const rowA = { quote: early, need: 10, latest: "2026-02-01" };
  const rowB = { quote: late, need: 5, latest: "2026-03-01" };
  assert.ok(compareProduction(rowA, rowB, "delivery-asc") < 0);
  assert.ok(compareProduction(rowA, rowB, "need-desc") < 0);
});

test("a draft with no number still sorts where it was recorded", () => {
  /* Same quote date, so the tie-break decides. A draft ranks 0 by number, so
     ranking on the number alone would put every unrecorded quote above the
     numbered ones on that day. `savedAt` has to come first. */
  const base = {
    buyer: "Ada", date: "2026-12-01", deliveryDate: "",
    orderStatus: ORDER_STATUSES[0], payStatus: PAY_STATUSES[0],
    deliveryStatus: DELIVERY_STATUSES[0], lines: [],
  };
  const draft = { ...base, number: "", savedAt: "2026-12-01T12:00:00.000Z" };
  const numbered = { ...base, number: "KM00005", savedAt: "2026-12-01T01:00:00.000Z" };

  assert.ok(compareCustomers(numbered, draft, "date-asc") < 0,
    "the earlier-recorded order comes first, whichever one has a number");
  assert.ok(compareCustomers(draft, numbered, "date-asc") > 0);

  /* The number is still the final tie-break when the stamps match. */
  const low = { ...base, number: "KM00001", savedAt: "2026-12-01T09:00:00.000Z" };
  const high = { ...base, number: "KM00002", savedAt: "2026-12-01T09:00:00.000Z" };
  assert.ok(compareCustomers(low, high, "date-asc") < 0);
  assert.ok(compareCustomers(high, low, "date-asc") > 0);
});

test("status list exports match the shop labels", () => {
  assert.deepEqual(ORDER_STATUSES, ["Pending", "Quote Sent"]);
  assert.deepEqual(PAY_STATUSES, ["Pending", "DP paid", "Fully Paid"]);
  assert.deepEqual(DELIVERY_STATUSES, ["Pending", "Booking", "In transit", "Delivered"]);
});
test("a pressed directory column opens on its first answer and then turns around", () => {
  assert.equal(nextCustomerSort("", "balance"), "balance-desc", "a new column opens on its answer");
  assert.equal(nextCustomerSort("balance-desc", "balance"), "balance-asc");
  assert.equal(nextCustomerSort("balance-asc", "balance"), "balance-desc");
  assert.equal(nextCustomerSort("balance-asc", "activity"), "activity-desc", "another column starts on its own answer");
  assert.equal(nextCustomerSort("activity-desc", ""), "", "no column is the grouping's name order");
});
