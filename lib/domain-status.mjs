import {
  applyStatusProgression,
  overrideStatusDate,
  normalizeProductionStatus,
  normalizeStatusDates,
  STATUS_DATE_STEPS,
  isIsoDate,
  quoteUsesPaymentLedger,
  normalizeQuotePayments,
  compactQuotePayments,
  quoteDownPaymentDue,
  quoteGrandTotal,
  quotePaymentsTotal,
  derivePayStatusFromPayments,
  quoteIsCompleted,
  storedPayStatus,
} from "./shop-model.mjs";

const TRACK_FIELDS = {
  order: "orderStatus",
  payment: "payStatus",
  delivery: "deliveryStatus",
  production: "productionStatus",
};

export function stampQuoteStatus(q, track, status, today) {
  if (!q || typeof q !== "object") return { ok: false, reason: "missing-quote" };
  q.statusDates = applyStatusProgression(q.statusDates, track, status, today);
  return { ok: true };
}

function statusDateSnapshot(q) {
  return JSON.stringify(normalizeStatusDates(q && q.statusDates));
}

export function overrideQuoteStatusDate(q, track, status, day) {
  if (!q || typeof q !== "object") return { ok: false, reason: "missing-quote" };
  const steps = STATUS_DATE_STEPS[track] || [];
  const iso = String(day || "").trim();
  if (!steps.length || !isIsoDate(iso)) {
    return { ok: false, reason: "invalid" };
  }
  const before = statusDateSnapshot(q);
  q.statusDates = overrideStatusDate(q.statusDates, track, status, iso);
  if (statusDateSnapshot(q) === before) return { ok: false, reason: "invalid" };
  return { ok: true };
}

export function ensureQuotePaymentLedger(q) {
  if (!q || typeof q !== "object") return;
  if (!quoteUsesPaymentLedger(q)) q.payments = [];
  else q.payments = normalizeQuotePayments(q.payments);
}

export function appendQuotePayment(q, amount, date) {
  if (!q || typeof q !== "object") return null;
  const cents = Math.round(Math.max(0, Number(amount) || 0) * 100);
  if (cents <= 0) return null;
  ensureQuotePaymentLedger(q);
  const day = String(date || "").trim();
  const row = {
    id: "pay" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    amount: cents / 100,
    date: isIsoDate(day) ? day : "",
  };
  q.payments = compactQuotePayments(q.payments).concat([row]);
  return row;
}

export function syncPayStatusFromPayments(q, today) {
  if (!q || typeof q !== "object") return { ok: false, reason: "missing-quote" };
  /* Two records keep their word: one with no ledger to derive from, and a closed
     one, which keeps the word it was closed with, short ledger or not — the pick
     stood over that ledger, and deriving here would lower a delivered, locked
     order to DP paid and reopen it. The rows still go in; only the word stays
     where it was. */
  if (!quoteUsesPaymentLedger(q) || quoteIsCompleted(q)) {
    return { ok: true, payStatus: storedPayStatus(q) };
  }
  /* Derive from normalized amounts without rewriting `payments`, so a zero
     draft row the editor is still filling is not stripped mid-keystroke. */
  const next = derivePayStatusFromPayments(q);
  q.payStatus = next;
  const day = String(today || "").trim();
  if (isIsoDate(day) && next !== "Pending") {
    stampQuoteStatus(q, "payment", next, day);
  }
  return { ok: true, payStatus: next };
}

/* Status dropdown as mirror + shortcut: append shortfall then re-derive.
   Pending never deletes rows — the select snaps back to the derived value. */
export function applyPayStatusShortcut(q, status, today) {
  if (!q || typeof q !== "object") return { ok: false, reason: "missing-quote" };
  const want = status === "Paid" ? "Fully Paid" : status;
  const day = String(today || "").trim();
  const payDay = isIsoDate(day) ? day : "";

  if (want === "DP paid" || want === "Fully Paid") {
    ensureQuotePaymentLedger(q);
    const paidCents = Math.round(quotePaymentsTotal(q) * 100);
    let targetCents = 0;
    if (want === "DP paid") {
      targetCents = Math.round(quoteDownPaymentDue(q) * 100);
    } else {
      targetCents = Math.round(quoteGrandTotal(q) * 100);
    }
    const shortfall = Math.max(0, targetCents - paidCents);
    if (shortfall > 0) appendQuotePayment(q, shortfall / 100, payDay);
  } else if (want === "Pending") {
    /* no list mutation */
  } else {
    return { ok: false, reason: "invalid-status" };
  }

  return syncPayStatusFromPayments(q, payDay);
}

export function setQuoteTrackStatus(q, track, status, today) {
  if (!q || typeof q !== "object") return { ok: false, reason: "missing-quote" };
  const field = TRACK_FIELDS[track];
  if (!field) return { ok: false, reason: "missing-track" };
  if (track === "payment") {
    return applyPayStatusShortcut(q, status, today);
  }
  if (track === "production") {
    q.productionStatus = normalizeProductionStatus(status);
  } else {
    q[field] = status;
  }
  return stampQuoteStatus(q, track, q[field], today);
}
