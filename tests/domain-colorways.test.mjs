import test from "node:test";
import assert from "node:assert/strict";
import {
  COLORWAY_DRAFT_ID,
  addColorway,
  removeColorway,
  setColorwayQty,
  setColorwayColor,
  setLineColor,
  trimColorwaysToLineQty,
  colorwaySetsFor,
  findColorwayColor,
  lineColorways,
} from "../lib/domain-colorways.mjs";

const PARTS = [
  { key: "case", label: "Case", materialId: "m1" },
  { key: "lid", label: "Lid", materialId: "m1" },
];

function line(extras) {
  return Object.assign({ id: "l1", qty: 10, colors: [], colorways: [] }, extras || {});
}

test("addColorway from empty/colorsCleared makes one set with remainder absorbed", () => {
  const l = line({ colorsCleared: true, colorways: undefined });
  const result = addColorway(l, PARTS, { newWayId: "cw1" });
  assert.equal(result.ok, true);
  assert.equal("colorsCleared" in l, false);
  assert.equal(l.colorways.length, 1);
  assert.equal(l.colorways[0].id, "cw1");
  assert.equal(l.colorways[0].qty, 10);
});

test("addColorway with existing ways seeds colours and uses new id", () => {
  const l = line({
    colorways: [
      {
        id: "cw0",
        qty: 4,
        colors: [
          { part: "case", materialId: "m1", colorId: "c1", name: "Black", hex: "#000" },
          { part: "lid", materialId: "m1", colorId: "c1", name: "Black", hex: "#000" },
        ],
      },
    ],
  });
  const result = addColorway(l, PARTS, { newWayId: "cw1" });
  assert.equal(result.ok, true);
  assert.equal(l.colorways.length, 2);
  assert.equal(l.colorways[1].id, "cw1");
  assert.equal(l.colorways[1].colors[0].hex, "#000");
  assert.equal(l.colorways[0].qty, 4);
  assert.equal(l.colorways[1].qty, 6);
});

test("removeColorway with 2+ collapses survivor onto line.colors", () => {
  const l = line({
    colorways: [
      {
        id: "cw0",
        qty: 4,
        colors: [
          { part: "case", materialId: "m1", colorId: "c1", name: "Black", hex: "#000" },
          { part: "lid", materialId: "m1", colorId: "c2", name: "Red", hex: "#f00" },
        ],
      },
      {
        id: "cw1",
        qty: 6,
        colors: [
          { part: "case", materialId: "m1", colorId: "c3", name: "White", hex: "#fff" },
          { part: "lid", materialId: "m1", colorId: "c3", name: "White", hex: "#fff" },
        ],
      },
    ],
  });
  const result = removeColorway(l, "cw1", PARTS, { newWayId: "cwx" });
  assert.equal(result.ok, true);
  assert.equal("colorways" in l, false);
  assert.equal(l.colors.length, 2);
  assert.equal(l.colors[0].hex, "#000");
});

test("removeColorway last set clears colours and sets colorsCleared", () => {
  const l = line({
    colorways: [
      {
        id: "cw0",
        qty: 10,
        colors: [{ part: "case", materialId: "m1", colorId: "c1", name: "Black", hex: "#000" }],
      },
    ],
  });
  const result = removeColorway(l, "cw0", PARTS, { newWayId: "cwx" });
  assert.equal(result.ok, true);
  assert.equal(l.colorsCleared, true);
  assert.deepEqual(l.colors, []);
  assert.equal("colorways" in l, false);
});

test("setColorwayQty over ceiling clamps and records qtyOverflow", () => {
  const l = line({
    qty: 10,
    colorways: [
      { id: "cw0", qty: 4, colors: [] },
      { id: "cw1", qty: 6, colors: [] },
    ],
  });
  const result = setColorwayQty(l, "cw1", 50, PARTS);
  assert.equal(result.ok, true);
  assert.equal(result.allowed, 6);
  assert.equal(l.colorways[1].qty, 6);
  assert.equal(l.qtyOverflow.wanted, 50);
  assert.equal(l.qtyOverflow.allowed, 6);
});

test("setColorwayQty within ceiling clears qtyOverflow", () => {
  const l = line({
    qty: 10,
    qtyOverflow: { wayId: "cw1", wanted: 50, allowed: 6, total: 10 },
    colorways: [
      { id: "cw0", qty: 4, colors: [] },
      { id: "cw1", qty: 6, colors: [] },
    ],
  });
  const result = setColorwayQty(l, "cw1", 5, PARTS);
  assert.equal(result.ok, true);
  assert.equal(l.colorways[1].qty, 5);
  assert.equal("qtyOverflow" in l, false);
});

test("trimColorwaysToLineQty drains from last way first", () => {
  const l = line({
    qty: 5,
    colorways: [
      { id: "cw0", qty: 4, colors: [] },
      { id: "cw1", qty: 6, colors: [] },
    ],
  });
  trimColorwaysToLineQty(l);
  assert.equal(l.colorways[0].qty, 4);
  assert.equal(l.colorways[1].qty, 1);
});

test("setColorwayColor materializes draft then writes part colour", () => {
  const l = line({ colorways: undefined, colors: [] });
  const color = {
    materialId: "m1",
    colorId: "c1",
    name: "Black",
    hex: "#000",
  };
  const result = setColorwayColor(l, COLORWAY_DRAFT_ID, "case", color, PARTS, {
    newWayId: "cw1",
  });
  assert.equal(result.ok, true);
  assert.equal(l.colorways[0].id, "cw1");
  const written = findColorwayColor(l.colorways[0], "case");
  assert.ok(written);
  assert.equal(written.hex, "#000");
});

test("setLineColor writes or clears a plain line colour", () => {
  const l = line();
  assert.equal(
    setLineColor(l, "case", {
      materialId: "m1",
      colorId: "c1",
      name: "Black",
      hex: "#000",
    }).ok,
    true,
  );
  assert.equal(l.colors[0].hex, "#000");
  assert.equal(setLineColor(l, "case", null).ok, true);
  assert.equal(l.colors.length, 0);
});

test("addColorway refuses fewer than two parts", () => {
  const l = line();
  assert.equal(addColorway(l, [{ key: "case", materialId: "m1" }], { newWayId: "cw1" }).ok, false);
});

test("lineColorways returns empty array when missing", () => {
  assert.deepEqual(lineColorways({}), []);
});
