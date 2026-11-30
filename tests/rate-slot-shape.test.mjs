import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

/* `normalizeState` rebuilds every saved rate set from a fixed list of keys, so a
   field missing from that list is dropped on the very next load and never stored
   again. This happened during implementation: the product half was silently lost
   on reload, and every slot read back with no products.

   The same class of mistake the quote cost snapshot spec records for
   `normalizeQuoteLine`. Nothing else catches it, because the model tests pass the
   objects around in memory and never go through this rebuild.

   These are source checks rather than behaviour tests: the client script has no
   module boundary to import, and the failure is "a key is not in a list". */

const html = await readFile("webapp/index.html", "utf8");

/* The block that maps a stored rate set into the loaded shape. */
function rateSetNormalizer() {
  const start = html.indexOf("var rateSets = (Array.isArray(raw.rateSets)");
  assert.ok(start > 0, "the rate-set normalizer is still in normalizeState");
  return html.slice(start, start + 900);
}

test("a loaded rate set keeps its product half", () => {
  const block = rateSetNormalizer();
  assert.match(block, /products:\s*Array\.isArray\(s\.products\)/, "normalizeState must round-trip products");
});

test("a loaded rate set keeps its id, name and date", () => {
  const block = rateSetNormalizer();
  for (const key of ["id:", "name:", "at:", "inputs:"]) {
    assert.ok(block.includes(key), `normalizeState must keep ${key.slice(0, -1)}`);
  }
});

/* Rate sets are the only saved shape rebuilt from a fixed list today. If another
   one is added, this test is the reminder to list every key it stores. */
test("the rate-set normalizer names every key a slot stores", () => {
  const block = rateSetNormalizer();
  const declared = [
    "id:", "name:", "at:", "inputs:", "products:",
  ];
  for (const key of declared) {
    assert.ok(block.includes(key), `a slot stores ${key.slice(0, -1)}, so it must survive a load`);
  }
});
