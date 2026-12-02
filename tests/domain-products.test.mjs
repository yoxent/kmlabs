import test from "node:test";
import assert from "node:assert/strict";
import {
  productNameKey,
  copyProductName,
  duplicateProductIds,
  findCatalogProduct,
  addProduct,
  insertDuplicate,
  removeProduct,
} from "../lib/domain-products.mjs";

test("productNameKey trims and lowercases", () => {
  assert.equal(productNameKey("  Case  "), "case");
  assert.equal(productNameKey(null), "");
});

test("copyProductName adds _copy until free; empty stem uses Untitled product", () => {
  const products = [{ id: "a", name: "Case" }, { id: "b", name: "Case_copy" }];
  assert.equal(copyProductName(products, "Case"), "Case_copy_copy");
  assert.equal(copyProductName([], ""), "Untitled product_copy");
  assert.equal(copyProductName([], "  "), "Untitled product_copy");
});

test("duplicateProductIds flags every id sharing a name key", () => {
  const products = [
    { id: "a", name: "Case" },
    { id: "b", name: " case " },
    { id: "c", name: "Lid" },
  ];
  const ids = duplicateProductIds(products);
  assert.equal(ids.a, true);
  assert.equal(ids.b, true);
  assert.equal(ids.c, undefined);
});

test("findCatalogProduct looks up by id", () => {
  const products = [{ id: "p1", name: "A" }];
  assert.equal(findCatalogProduct(products, "p1").name, "A");
  assert.equal(findCatalogProduct(products, "nope"), null);
  assert.equal(findCatalogProduct(null, "p1"), null);
});

test("addProduct unshifts and refuses missing id", () => {
  const products = [{ id: "old", name: "Old" }];
  const product = { id: "new", name: "_New product" };
  const result = addProduct(products, product);
  assert.equal(result.ok, true);
  assert.equal(products[0], product);
  assert.equal(products.length, 2);
  assert.equal(addProduct(products, { name: "x" }).reason, "missing-product");
  assert.equal(addProduct(null, product).ok, false);
});

test("insertDuplicate splices after source; missing source fails", () => {
  const products = [
    { id: "a", name: "A" },
    { id: "b", name: "B" },
  ];
  const copy = { id: "a2", name: "A_copy" };
  const result = insertDuplicate(products, "a", copy);
  assert.equal(result.ok, true);
  assert.deepEqual(
    products.map(function (p) {
      return p.id;
    }),
    ["a", "a2", "b"],
  );
  assert.equal(insertDuplicate(products, "missing", { id: "x" }).reason, "missing");
  assert.equal(insertDuplicate(products, "a", { name: "no-id" }).reason, "missing-product");
});

test("removeProduct splices in place and returns deletedId", () => {
  const products = [
    { id: "a", name: "A" },
    { id: "b", name: "B" },
    { id: "c", name: "C" },
  ];
  const same = products;
  const result = removeProduct(products, "b");
  assert.equal(result.ok, true);
  assert.equal(result.deletedId, "b");
  assert.equal(products, same);
  assert.deepEqual(
    products.map(function (p) {
      return p.id;
    }),
    ["a", "c"],
  );
  assert.equal(removeProduct(products, "nope").reason, "missing");
});