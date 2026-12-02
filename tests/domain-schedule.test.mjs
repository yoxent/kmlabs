import test from "node:test";
import assert from "node:assert/strict";
import { applyDeliveryDate } from "../lib/domain-schedule.mjs";

function baseState(quote) {
  return {
    quotes: [quote],
    current: null,
    inputs: { productionSoonDays: 5 },
  };
}

test("applyDeliveryDate refuses a completed order", () => {
  const q = {
    id: "q1",
    number: 12,
    date: "2026-11-01",
    deliveryDate: "2026-11-10",
    orderStatus: "Quote Sent",
    payStatus: "Fully Paid",
    deliveryStatus: "Delivered",
    production: [],
  };
  const state = baseState(q);
  const result = applyDeliveryDate(state, "q1", "2026-11-20");
  assert.equal(result.ok, false);
  assert.equal(result.reason, "completed");
  assert.equal(q.deliveryDate, "2026-11-10");
});

test("applyDeliveryDate mutates the quote and the open draft", () => {
  const q = {
    id: "q1",
    number: 3,
    date: "2026-11-01",
    deliveryDate: "2026-11-10",
    orderStatus: "Pending",
    payStatus: "Pending",
    deliveryStatus: "Pending",
    production: [],
  };
  const state = baseState(q);
  state.current = { id: "q1", deliveryDate: "2026-11-10" };
  const result = applyDeliveryDate(state, "q1", "2026-11-20");
  assert.equal(result.ok, true);
  assert.equal(q.deliveryDate, "2026-11-20");
  assert.equal(state.current.deliveryDate, "2026-11-20");
  assert.equal(result.stale, 0);
});

test("applyDeliveryDate refuses a date before production", () => {
  const q = {
    id: "q1",
    number: 3,
    date: "2026-11-01",
    deliveryDate: "2026-11-20",
    orderStatus: "Pending",
    payStatus: "Pending",
    deliveryStatus: "Pending",
    production: [{ id: "p1", date: "2026-11-15", minutes: 60 }],
  };
  const state = baseState(q);
  const result = applyDeliveryDate(state, "q1", "2026-11-10");
  assert.equal(result.ok, false);
  assert.equal(result.reason, "before-production");
  assert.equal(q.deliveryDate, "2026-11-20");
});
