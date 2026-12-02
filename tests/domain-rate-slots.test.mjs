import test from "node:test";
import assert from "node:assert/strict";
import {
  rateSlotFingerprint,
  isRateSlotDirty,
  restoreWorkingCopyFromSlot,
  applyOpenSlotFigures,
} from "../lib/domain-rate-slots.mjs";

test("isRateSlotDirty is false without a draft", () => {
  const state = { rateDraft: null, inputs: { plaSpoolPrice: 800 }, products: [] };
  const slot = { id: "s1", inputs: { plaSpoolPrice: 800 }, products: [] };
  const figures = {
    inputs: { plaSpoolPrice: 900 },
    products: [],
  };
  assert.equal(isRateSlotDirty(state, slot, figures), false);
});

test("isRateSlotDirty compares working figures to the stored slot", () => {
  const state = { rateDraft: { slotId: "s1" } };
  const slot = {
    id: "s1",
    inputs: { laborRate: 20, electricityRate: 10 },
    products: [],
  };
  const dirty = {
    inputs: { laborRate: 25, electricityRate: 10 },
    products: [],
  };
  const clean = {
    inputs: { laborRate: 20, electricityRate: 10 },
    products: [],
  };
  assert.equal(isRateSlotDirty(state, slot, dirty), true);
  assert.equal(isRateSlotDirty(state, slot, clean), false);
});

test("restoreWorkingCopyFromSlot puts stored figures on state", () => {
  const state = {
    inputs: { laborRate: 99 },
    products: [{ id: "p1", name: "A", otherCosts: [{ id: "o1", label: "x", amount: 1 }] }],
  };
  const slot = {
    id: "s1",
    inputs: { laborRate: 20, electricityRate: 12 },
    products: [{ id: "p1", otherCosts: [] }],
  };
  assert.equal(restoreWorkingCopyFromSlot(state, slot), true);
  assert.equal(state.inputs.laborRate, 20);
  assert.equal(state.products[0].otherCosts.length, 0);
});

test("applyOpenSlotFigures clears the draft and loads the slot", () => {
  const state = {
    rateDraft: { slotId: "old" },
    inputs: { laborRate: 1 },
    products: [{ id: "p1", name: "A", otherCosts: [{ id: "o1", label: "x", amount: 5 }] }],
    rateSets: [],
  };
  const slot = {
    id: "s2",
    inputs: { laborRate: 30 },
    products: [{ id: "p1", otherCosts: [] }],
  };
  const next = applyOpenSlotFigures(state, slot);
  assert.equal(state.rateDraft, null);
  assert.equal(state.inputs.laborRate, 30);
  assert.equal(next.id, "s2");
});

test("rateSlotFingerprint is stable for the same figures", () => {
  const a = rateSlotFingerprint({
    inputs: { laborRate: 20 },
    products: [{ id: "p1", otherCosts: [] }],
  });
  const b = rateSlotFingerprint({
    inputs: { laborRate: 20 },
    products: [{ id: "p1", otherCosts: [] }],
  });
  assert.equal(a, b);
});
