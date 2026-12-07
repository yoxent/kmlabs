/* The one-part color picker and a line's stored color set.

   A one-part line (a product with one part that can take a color) is edited
   through the plain picker, which writes `line.colors`. A line from the public
   order form also carries one stored set (`colorways: [{ id, qty, colors }]`),
   and that set is what Production reads and what `quoteColorGaps` checks. So a
   pick that touches only `line.colors` is invisible to both.

   `setOnlyPartColor(line, partKey, color, parts)` is the planned write: the plain
   write, and for a one-part line holding exactly one stored set, the same pick
   on that set. Spec: docs/superpowers/specs/2026-12-07-one-part-color-sync-design.md.

   These tests are written before the function exists. Namespace import on
   purpose: each test fails on its own ("is not a function") instead of the whole
   file failing to load, so the red run shows which behavior each one covers. */

import test from "node:test";
import assert from "node:assert/strict";
import * as cw from "../lib/domain-colorways.mjs";
import { quoteColorGaps, missingPartLabels } from "../lib/shop-model.mjs";

const ONE = [{ key: "m1", label: "Case", materialId: "pla" }];
const TWO = [
  { key: "m1", label: "Case", materialId: "pla" },
  { key: "m2", label: "Lid", materialId: "pla" },
];
const RED = { materialId: "pla", colorId: "c1", name: "Red", hex: "#ff0000" };
const BLUE = { materialId: "pla", colorId: "c2", name: "Blue", hex: "#0000ff" };
const entry = (part, color) => ({ part, ...color });

/* What the public order form stores for a one-part product. */
function publicLine() {
  return {
    id: "l1",
    qty: 3,
    colors: [entry("m1", RED)],
    colorways: [{ id: "cw1", qty: 3, colors: [entry("m1", RED)] }],
  };
}
const gaps = (line, parts) =>
  quoteColorGaps({ lines: [line] }, () => parts, () => true);
const write = (...args) => cw.setOnlyPartColor(...args);

test("a pick on a one-part line also lands on its lone stored set", () => {
  const line = publicLine();
  assert.equal(write(line, "m1", BLUE, ONE).ok, true);
  assert.equal(line.colors[0].colorId, "c2");
  assert.equal(line.colorways.length, 1);
  assert.equal(line.colorways[0].colors[0].colorId, "c2");
  assert.equal(line.colorways[0].colors[0].hex, "#0000ff");
  /* The set keeps its id and its share: only the color moved. */
  assert.equal(line.colorways[0].id, "cw1");
  assert.equal(line.colorways[0].qty, 3);
});

test("clearing the color clears it on the set too, so the guard sees the gap", () => {
  const line = publicLine();
  assert.deepEqual(gaps(line, ONE), []);
  assert.equal(write(line, "m1", null, ONE).ok, true);
  assert.equal(line.colors.length, 0);
  assert.deepEqual(missingPartLabels(line.colorways[0], ONE), ["Case"]);
  const found = gaps(line, ONE);
  assert.equal(found.length, 1);
  assert.equal(found[0].kind, "color");
});

test("a lone set with no color is cleared by a pick, so a save is not blocked for ever", () => {
  const line = { id: "l1", qty: 2, colors: [], colorways: [{ id: "cw1", qty: 2, colors: [] }] };
  assert.equal(gaps(line, ONE).length, 1, "the set has no color, so the guard asks");
  assert.equal(write(line, "m1", RED, ONE).ok, true);
  assert.deepEqual(gaps(line, ONE), [], "the pick reached the set the guard reads");
});

test("the line and its set never share one object", () => {
  const line = publicLine();
  write(line, "m1", BLUE, ONE);
  line.colors[0].hex = "#000001";
  assert.equal(line.colorways[0].colors[0].hex, "#0000ff");
});

test("with no stored set it is the plain write and makes none", () => {
  const line = { id: "l1", qty: 1, colors: [] };
  assert.equal(write(line, "m1", RED, ONE).ok, true);
  assert.equal(line.colors[0].colorId, "c1");
  assert.equal("colorways" in line, false);
});

test("a stored set on a line with several parts is left alone", () => {
  const line = {
    id: "l1",
    qty: 2,
    colors: [],
    colorways: [{ id: "cw1", qty: 2, colors: [entry("m1", RED), entry("m2", RED)] }],
  };
  assert.equal(write(line, "m1", BLUE, TWO).ok, true);
  assert.equal(line.colors[0].colorId, "c2");
  assert.equal(line.colorways[0].colors[0].colorId, "c1", "a set is edited through its own picker");
});

test("two stored sets on a one-part line are left alone (known limit)", () => {
  const line = publicLine();
  line.colorways.push({ id: "cw2", qty: 1, colors: [entry("m1", BLUE)] });
  line.colorways[0].qty = 2;
  write(line, "m1", RED, ONE);
  assert.equal(line.colorways[0].colors[0].colorId, "c1");
  assert.equal(line.colorways[1].colors[0].colorId, "c2", "which set a pick means is not knowable");
});

test("an entry for a part the product no longer has is kept", () => {
  const line = publicLine();
  line.colorways[0].colors.push(entry("gone", RED));
  write(line, "m1", BLUE, ONE);
  assert.equal(line.colorways[0].colors.length, 2);
  assert.equal(line.colorways[0].colors.find((c) => c.part === "gone").colorId, "c1", "left as it was");
  assert.equal(line.colorways[0].colors.find((c) => c.part === "m1").colorId, "c2", "the pick landed");
});

test("it refuses a line or part that is missing, as the plain write does", () => {
  assert.equal(write(null, "m1", RED, ONE).ok, false);
  assert.equal(write(publicLine(), "", RED, ONE).ok, false);
});
