import test from "node:test";
import assert from "node:assert/strict";
import {
  stampQuoteStatus,
  overrideQuoteStatusDate,
  setQuoteTrackStatus,
} from "../lib/domain-status.mjs";
import { statusDateFor } from "../lib/shop-model.mjs";

test("stampQuoteStatus refuses missing quote", () => {
  assert.equal(
    stampQuoteStatus(null, "order", "Quote Sent", "2026-12-02").reason,
    "missing-quote",
  );
});

test("stampQuoteStatus fills progression for a track", () => {
  const q = { id: "q1", statusDates: {} };
  const result = stampQuoteStatus(q, "payment", "Fully Paid", "2026-12-02");
  assert.equal(result.ok, true);
  assert.equal(statusDateFor(q, "payment", "DP paid"), "2026-12-02");
  assert.equal(statusDateFor(q, "payment", "Fully Paid"), "2026-12-02");
});

test("stampQuoteStatus keeps an existing milestone day", () => {
  const q = {
    id: "q1",
    statusDates: { payment: { "DP paid": "2026-11-01" } },
  };
  stampQuoteStatus(q, "payment", "Fully Paid", "2026-12-02");
  assert.equal(statusDateFor(q, "payment", "DP paid"), "2026-11-01");
  assert.equal(statusDateFor(q, "payment", "Fully Paid"), "2026-12-02");
});

test("setQuoteTrackStatus sets order/payment/delivery fields and stamps", () => {
  const q = {
    id: "q1",
    orderStatus: "Pending",
    payStatus: "Pending",
    deliveryStatus: "Pending",
    statusDates: {},
  };
  assert.equal(setQuoteTrackStatus(q, "order", "Quote Sent", "2026-12-02").ok, true);
  assert.equal(q.orderStatus, "Quote Sent");
  assert.equal(statusDateFor(q, "order", "Quote Sent"), "2026-12-02");

  assert.equal(setQuoteTrackStatus(q, "payment", "DP paid", "2026-12-02").ok, true);
  assert.equal(q.payStatus, "DP paid");

  assert.equal(setQuoteTrackStatus(q, "delivery", "In transit", "2026-12-02").ok, true);
  assert.equal(q.deliveryStatus, "In transit");
});

test("setQuoteTrackStatus normalizes production status then stamps", () => {
  const q = { id: "q1", productionStatus: "Pending", statusDates: {} };
  assert.equal(setQuoteTrackStatus(q, "production", "bogus", "2026-12-02").ok, true);
  assert.equal(q.productionStatus, "Pending");
  assert.equal(setQuoteTrackStatus(q, "production", "Started", "2026-12-02").ok, true);
  assert.equal(q.productionStatus, "Started");
  assert.equal(statusDateFor(q, "production", "Started"), "2026-12-02");
});

test("setQuoteTrackStatus refuses unknown track", () => {
  const q = { id: "q1", statusDates: {} };
  assert.equal(setQuoteTrackStatus(q, "nope", "x", "2026-12-02").reason, "missing-track");
});

test("overrideQuoteStatusDate writes a calendar day", () => {
  const q = {
    id: "q1",
    payStatus: "DP paid",
    statusDates: { payment: { "DP paid": "2026-11-01" } },
  };
  const result = overrideQuoteStatusDate(q, "payment", "DP paid", "2026-12-15");
  assert.equal(result.ok, true);
  assert.equal(statusDateFor(q, "payment", "DP paid"), "2026-12-15");
});

test("overrideQuoteStatusDate refuses bad day or missing quote", () => {
  const q = { id: "q1", statusDates: {} };
  assert.equal(
    overrideQuoteStatusDate(null, "payment", "DP paid", "2026-12-15").reason,
    "missing-quote",
  );
  assert.equal(overrideQuoteStatusDate(q, "payment", "DP paid", "not-a-day").ok, false);
  assert.equal(overrideQuoteStatusDate(q, "payment", "DP paid", "not-a-day").reason, "invalid");
});