import test from "node:test";
import assert from "node:assert/strict";
import { buildPublicCatalog } from "../lib/public-catalog.mjs";

const filament = {
  id: "pla",
  name: "PLA",
  colors: [
    { id: "c1", name: "Red", hex: "#ff0000", inStock: true },
    { id: "c2", name: "Blue", hex: "#0000ff", inStock: false },
  ],
};

test("catalog only includes showInOrderForm products", () => {
  const cat = buildPublicCatalog({
    inputs: { filaments: [filament], targetMarkupPct: 66.66666666666666 },
    products: [
      {
        id: "p1",
        name: "Hidden",
        showInOrderForm: false,
        parts: [{ id: "t1", name: "A", materialId: "pla", isPrintText: false }],
      },
      {
        id: "p2",
        name: "Shown",
        showInOrderForm: true,
        parts: [{ id: "t2", name: "Curve", materialId: "pla", isPrintText: true }],
      },
    ],
  });
  assert.equal(cat.products.length, 1);
  assert.equal(cat.products[0].id, "p2");
  assert.equal(cat.products[0].parts[0].isPrintText, true);
  assert.deepEqual(
    cat.products[0].parts[0].colors.map((c) => c.id),
    ["c1"],
  );
  assert.equal(cat.products[0].parts[0].colors[0].hex, "#ff0000");
});
