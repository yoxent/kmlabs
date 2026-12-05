import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createUi } from "../lib/presentation-state.mjs";
import { materialsView } from "../lib/view-materials.mjs";

function pla(overrides) {
  return {
    id: "pla",
    name: "PLA",
    spoolPrice: 1000,
    netGrams: 1000,
    colors: [],
    ...overrides,
  };
}

test("view-materials exports only materialsView", async () => {
  const src = await readFile(new URL("../lib/view-materials.mjs", import.meta.url), "utf8");
  const exports = [...src.matchAll(/^export (?:async )?(?:function|const|let|var|class) ([A-Za-z0-9_$]+)/gm)].map(
    (m) => m[1],
  );
  assert.deepEqual(exports, ["materialsView"]);
});

test("module source has no DOM APIs", async () => {
  const src = await readFile(new URL("../lib/view-materials.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(src, /\bdocument\b/);
  assert.doesNotMatch(src, /\bwindow\b/);
  assert.doesNotMatch(src, /\binnerHTML\b/);
});

test("missing library falls back to PLA and cannot be removed", () => {
  const snap = materialsView({ inputs: {} }, createUi(), {});
  assert.equal(snap.rows.length, 1);
  assert.equal(snap.rows[0].id, "pla");
  assert.equal(snap.rows[0].name, "PLA");
  assert.equal(snap.rows[0].netKg, "1");
  assert.equal(snap.rows[0].rateLabel, "₱1.00");
  assert.equal(snap.canRemove, false);
  assert.equal(snap.empty, null);
  assert.equal(snap.sortKey, "name");
  assert.equal(snap.sortDir, "asc");
});

test("search hides non-matching names", () => {
  const ui = createUi();
  ui.materialSearch = "petg";
  const snap = materialsView(
    { inputs: { filaments: [pla(), pla({ id: "petg", name: "PETG", spoolPrice: 1200 })] } },
    ui,
    {},
  );
  assert.equal(snap.rows.length, 1);
  assert.equal(snap.rows[0].id, "petg");
  assert.equal(snap.canRemove, true);
});

test("search miss is an empty descriptor", () => {
  const ui = createUi();
  ui.materialSearch = "nylon";
  const snap = materialsView({ inputs: { filaments: [pla()] } }, ui, {});
  assert.equal(snap.rows.length, 0);
  assert.equal(snap.empty?.kind, "no-match");
});

test("the row being renamed stays visible when the draft no longer matches search", () => {
  const ui = createUi();
  ui.materialSearch = "pla";
  const snap = materialsView(
    { inputs: { filaments: [pla({ name: "ZZZ" })] } },
    ui,
    { editingId: "pla" },
  );
  assert.equal(snap.rows.length, 1);
  assert.equal(snap.rows[0].id, "pla");
});

test("price sort uses the stored mode", () => {
  const ui = createUi();
  ui.materialSort = "price-desc";
  const snap = materialsView(
    {
      inputs: {
        filaments: [
          pla({ id: "cheap", name: "Cheap", spoolPrice: 100 }),
          pla({ id: "dear", name: "Dear", spoolPrice: 900 }),
        ],
      },
    },
    ui,
    {},
  );
  assert.equal(snap.sortKey, "price");
  assert.equal(snap.sortDir, "desc");
  assert.deepEqual(snap.rows.map((r) => r.id), ["dear", "cheap"]);
});

test("open palette lists colors by name and marks stock in the tip", () => {
  const snap = materialsView(
    {
      inputs: {
        filaments: [
          pla({
            colors: [
              { id: "c10", name: "Gray 10", hex: "#aaaaaa", inStock: true },
              { id: "c2", name: "Gray 2", hex: "#222222", inStock: false },
            ],
          }),
        ],
      },
    },
    createUi(),
    { openIds: { pla: true } },
  );
  assert.equal(snap.rows[0].open, true);
  assert.deepEqual(snap.rows[0].colors.map((c) => c.name), ["Gray 2", "Gray 10"]);
  assert.equal(snap.rows[0].colors[0].inStock, false);
  assert.match(snap.rows[0].colors[0].tip, /Out of stock/);
  assert.equal(snap.rows[0].netKg, "1");
});

test("750 g spool shows as 0.75 kg and selectNameId only when that row is visible", () => {
  const shown = materialsView(
    { inputs: { filaments: [pla({ netGrams: 750 })] } },
    createUi(),
    { selectNameId: "pla" },
  );
  assert.equal(shown.rows[0].netKg, "0.75");
  assert.equal(shown.selectNameId, "pla");
  const ui = createUi();
  ui.materialSearch = "nope";
  const hidden = materialsView(
    { inputs: { filaments: [pla()] } },
    ui,
    { selectNameId: "pla" },
  );
  assert.equal(hidden.selectNameId, "");
});
