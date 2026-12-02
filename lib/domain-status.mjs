import {
  applyStatusProgression,
  overrideStatusDate,
  normalizeProductionStatus,
  normalizeStatusDates,
  STATUS_DATE_STEPS,
  isIsoDate,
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

export function setQuoteTrackStatus(q, track, status, today) {
  if (!q || typeof q !== "object") return { ok: false, reason: "missing-quote" };
  const field = TRACK_FIELDS[track];
  if (!field) return { ok: false, reason: "missing-track" };
  if (track === "production") {
    q.productionStatus = normalizeProductionStatus(status);
  } else {
    q[field] = status;
  }
  return stampQuoteStatus(q, track, q[field], today);
}