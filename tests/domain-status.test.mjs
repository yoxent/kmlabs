import test from "node:test";
import assert from "node:assert/strict";
import {
  stampQuoteStatus,
  overrideQuoteStatusDate,
  setQuoteTrackStatus,
  applyPayStatusShortcut,
  syncPayStatusFromPayments,
  appendQuotePayment,
} from "../lib/domain-status.mjs";
import {
  statusDateFor,
  quotePaymentsTotal,
  quotePaymentSummary,
} from "../lib/shop-model.mjs";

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
    lines: [{ qty: 1, unitPrice: 100 }],
    statusDates: {},
  };
  assert.equal(setQuoteTrackStatus(q, "order", "Quote Sent", "2026-12-02").ok, true);
  assert.equal(q.orderStatus, "Quote Sent");
  assert.equal(statusDateFor(q, "order", "Quote Sent"), "2026-12-02");

  assert.equal(setQuoteTrackStatus(q, "payment", "DP paid", "2026-12-02").ok, true);
  assert.equal(q.payStatus, "DP paid");
  assert.equal(quotePaymentsTotal(q), 50);
  assert.equal(statusDateFor(q, "payment", "DP paid"), "2026-12-02");

  assert.equal(setQuoteTrackStatus(q, "delivery", "In transit", "2026-12-02").ok, true);
  assert.equal(q.deliveryStatus, "In transit");
});

test("payment shortcut: DP paid then Fully Paid append shortfalls; Pending does not clear", () => {
  const q = {
    id: "q1",
    lines: [{ qty: 1, unitPrice: 100 }],
    packing: 20,
    downPaymentDue: 40,
    payStatus: "Pending",
    statusDates: {},
  };
  assert.equal(applyPayStatusShortcut(q, "DP paid", "2026-12-01").ok, true);
  assert.equal(q.payStatus, "DP paid");
  assert.equal(quotePaymentsTotal(q), 40);

  appendQuotePayment(q, 15, "2026-12-03");
  syncPayStatusFromPayments(q, "2026-12-03");
  assert.equal(q.payStatus, "DP paid");
  assert.equal(quotePaymentSummary(q).balance, 65);

  assert.equal(applyPayStatusShortcut(q, "Fully Paid", "2026-12-04").ok, true);
  assert.equal(q.payStatus, "Fully Paid");
  assert.equal(quotePaymentsTotal(q), 120);
  assert.equal(quotePaymentSummary(q).balance, 0);

  const before = q.payments.length;
  assert.equal(applyPayStatusShortcut(q, "Pending", "2026-12-05").ok, true);
  assert.equal(q.payments.length, before);
  assert.equal(q.payStatus, "Fully Paid");
});

/* A closed order is closed by its stored word. Its ledger may be short — the
   shop took a balance after delivery, or chose Fully Paid over a short ledger —
   so a payment edit must grow the rows and leave the word alone. Deriving there
   lowered a delivered order to DP paid and reopened it. */
test("a payment edit cannot lower a completed order's paid word", () => {
  const q = {
    id: "q1",
    buyer: "Ada",
    orderStatus: "Quote Sent",
    payStatus: "Fully Paid",
    deliveryStatus: "Delivered",
    lines: [{ qty: 1, unitPrice: 100 }],
    payments: [{ id: "p1", amount: 50, date: "2026-12-01" }],
    statusDates: {},
  };
  appendQuotePayment(q, 25, "2026-12-05");
  const res = syncPayStatusFromPayments(q, "2026-12-05");
  assert.equal(res.ok, true);
  assert.equal(res.payStatus, "Fully Paid");
  assert.equal(q.payStatus, "Fully Paid", "the closed word stands over a short ledger");
  assert.equal(q.payments.length, 2, "and the row still went in");
  assert.ok(!statusDateFor(q, "payment", "DP paid"), "no lower milestone was stamped");

  /* The same ledger on an open order still drives the word. */
  const open = { ...q, orderStatus: "Pending", deliveryStatus: "Pending", statusDates: {} };
  syncPayStatusFromPayments(open, "2026-12-05");
  assert.equal(open.payStatus, "DP paid", "an open order follows its ledger");
});

test("payment shortcut Fully Paid with no prior DP is one full payment", () => {
  const q = {
    id: "q1",
    lines: [{ qty: 2, unitPrice: 50 }],
    payStatus: "Pending",
    statusDates: {},
  };
  assert.equal(setQuoteTrackStatus(q, "payment", "Fully Paid", "2026-12-02").ok, true);
  assert.equal(q.payStatus, "Fully Paid");
  assert.equal(quotePaymentsTotal(q), 100);
  assert.equal(statusDateFor(q, "payment", "DP paid"), "2026-12-02");
  assert.equal(statusDateFor(q, "payment", "Fully Paid"), "2026-12-02");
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

/* The dropdown and the track wrapper are the other two ways the shop moves the
   word, and both end in `syncPayStatusFromPayments`: a closed record keeps its
   word through them. A wrapper that grew its own write would be caught here. */
test("the payment shortcut cannot lower a closed record's word", () => {
  const closed = () => ({
    id: "q1",
    buyer: "Ada",
    orderStatus: "Quote Sent",
    payStatus: "Fully Paid",
    deliveryStatus: "Delivered",
    lines: [{ qty: 1, unitPrice: 100 }],
    payments: [{ id: "p1", amount: 50, date: "2026-12-01" }],
    statusDates: {},
  });
  for (const want of ["DP paid", "Fully Paid", "Pending"]) {
    const q = closed();
    const res = applyPayStatusShortcut(q, want, "2026-12-05");
    assert.equal(res.ok, true, "the press is answered for " + want);
    assert.equal(q.payStatus, "Fully Paid", "the shortcut kept the closed word for " + want);
  }
  const viaTrack = closed();
  setQuoteTrackStatus(viaTrack, "payment", "DP paid", "2026-12-05");
  assert.equal(viaTrack.payStatus, "Fully Paid", "setQuoteTrackStatus keeps it too");

  /* The same press still moves an open record, so the pin is the closed word and
     not a shortcut that never writes. */
  const open = {
    ...closed(),
    orderStatus: "Pending",
    deliveryStatus: "Pending",
    payStatus: "Pending",
  };
  applyPayStatusShortcut(open, "DP paid", "2026-12-05");
  assert.equal(open.payStatus, "DP paid", "an open record follows the press");
});
