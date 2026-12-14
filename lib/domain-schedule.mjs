import {
  isIsoDate,
  deliveryDateRefusal,
  productionDateAllowed,
  quoteIsCompleted,
} from "./shop-model.mjs";

export function findQuote(state, id) {
  const quotes = (state && state.quotes) || [];
  for (let i = 0; i < quotes.length; i++) {
    if (quotes[i] && quotes[i].id === id) return quotes[i];
  }
  return null;
}

/* Mutates the quote (and open draft when it is the same id). Caller commits
   and renders. Reasons match the client's toast branches.

   A completed order is refused: the calendar is a schedule, and a delivered
   order is history rather than something still to place. Correcting a delivered
   order's milestone days is the status date boxes' job, not this one. */
export function applyDeliveryDate(state, quoteId, value) {
  const q = findQuote(state, quoteId);
  if (!q) return { ok: false, reason: "missing" };
  if (!isIsoDate(value)) return { ok: false, reason: "bad-date" };
  if (q.deliveryDate === value) return { ok: false, reason: "unchanged" };
  if (quoteIsCompleted(q)) {
    return { ok: false, reason: "completed", number: q.number };
  }
  const productionDates = (q.production || []).map(function (e) {
    return e && e.date;
  });
  const refusal = deliveryDateRefusal(value, q.date, productionDates);
  if (refusal) {
    return {
      ok: false,
      reason: refusal,
      quoteDate: q.date,
      productionDates: productionDates,
    };
  }
  q.deliveryDate = value;
  if (state.current && state.current.id === q.id) {
    state.current.deliveryDate = value;
  }
  const soon =
    state.inputs && state.inputs.productionSoonDays !== undefined
      ? state.inputs.productionSoonDays
      : undefined;
  const stale = (q.production || []).filter(function (e) {
    return (
      e &&
      isIsoDate(e.date) &&
      !productionDateAllowed(e.date, q.deliveryDate, soon, q.date)
    );
  }).length;
  return { ok: true, quote: q, stale: stale };
}
