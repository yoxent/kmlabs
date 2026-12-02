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

test("applyDeliveryDate refuses a delivered order", () => {
  /* The calendar is a schedule, not a history editor. A delivered order is
     refused here; its milestone days are corrected in the status date boxes,
     which write through on change. */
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

test("the calendar guard covers an order that is only partly finished", () => {
  /* Completed is all three statuses. An order that is paid but not yet delivered
     is still on the schedule, so the calendar must keep moving it. A guard that
     refused on any single status would strand live work. */
  const q = {
    id: "q1", number: 3, date: "2026-11-01", deliveryDate: "2026-11-10",
    orderStatus: "Quote Sent", payStatus: "Fully Paid", deliveryStatus: "Booking",
    production: [],
  };
  const result = applyDeliveryDate(baseState(q), "q1", "2026-11-20");
  assert.equal(result.ok, true);
  assert.equal(q.deliveryDate, "2026-11-20");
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
