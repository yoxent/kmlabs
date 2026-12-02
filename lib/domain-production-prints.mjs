import {
  productionSetKey,
  upsertProductionSetSchedule,
  clearProductionSetSchedule,
  normalizeProductionEntries,
  normalizeStatusDates,
  applyStatusProgression,
  productionStatusOf,
} from "./shop-model.mjs";
import { findQuote } from "./domain-schedule.mjs";

export function normalizeCompletedPrints(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = {};
  const out = [];
  raw.forEach(function (key) {
    if (typeof key !== "string" || !key || seen[key]) return;
    seen[key] = true;
    out.push(key);
  });
  return out;
}

function stampQuoteStatus(q, track, status, today) {
  if (!q) return;
  q.statusDates = applyStatusProgression(q.statusDates, track, status, today);
}

/* Tick every print key on the quote. Returns true when the list changed. */
export function completeAllPrints(q, allKeys) {
  const keys = (allKeys || []).filter(Boolean);
  if (!keys.length) return false;
  const before = normalizeCompletedPrints(q && q.completedPrints);
  if (before.length === keys.length && keys.every(function (k) {
    return before.indexOf(k) >= 0;
  })) {
    return false;
  }
  q.completedPrints = keys.slice();
  return true;
}

/* One checked print starts the order. Every print finishes it. Unchecking a
   finished order puts it back to Started. */
export function applyPrintCompletion(q, allKeys, today) {
  if (!q) return;
  const keys = (allKeys || []).filter(Boolean);
  const done = {};
  normalizeCompletedPrints(q.completedPrints).forEach(function (k) {
    done[k] = true;
  });
  const all = keys.length > 0 && keys.every(function (k) {
    return done[k];
  });
  const any = keys.some(function (k) {
    return done[k];
  });
  const status = productionStatusOf(q);
  if (all) q.productionStatus = "Done";
  else if (status === "Done") q.productionStatus = "Started";
  else if (any && status === "Pending") q.productionStatus = "Started";
  if (q.productionStatus !== status) {
    stampQuoteStatus(q, "production", q.productionStatus, today);
  }
}

function mirrorCurrent(state, q) {
  if (!state || !state.current || !q) return;
  if (state.current.id !== q.id || state.current === q) return;
  state.current.completedPrints = normalizeCompletedPrints(q.completedPrints).slice();
  state.current.productionStatus = q.productionStatus;
  state.current.statusDates = normalizeStatusDates(q.statusDates);
  state.current.production = normalizeProductionEntries(q.production);
}

/* Mutates completed prints, production status, and colour-set schedule for each
   owner. Caller commits and renders. */
export function applyProductionPrints(state, opts) {
  const checked = !!(opts && opts.checked);
  const today = opts && opts.today;
  const owners = (opts && opts.owners) || [];
  let touched = 0;

  owners.forEach(function (owner) {
    if (!owner || !owner.quoteId) return;
    const q = findQuote(state, owner.quoteId);
    if (!q) return;

    const list = (owner.keys || []).filter(Boolean);
    if (!list.length) return;

    const allKeys = Array.isArray(owner.allKeys) ? owner.allKeys.filter(Boolean) : null;
    let mine = list;
    if (allKeys) {
      mine = list.filter(function (key) {
        return allKeys.indexOf(key) >= 0;
      });
      if (!mine.length) mine = list.slice();
    }

    const setKey = productionSetKey(mine);
    const setMins = owner.minutes == null ? 0 : owner.minutes;
    const next = normalizeCompletedPrints(q.completedPrints);
    mine.forEach(function (key) {
      const at = next.indexOf(key);
      if (checked && at < 0) next.push(key);
      if (!checked && at >= 0) next.splice(at, 1);
    });
    q.completedPrints = next;
    applyPrintCompletion(q, allKeys || list, today);
    if (checked) {
      upsertProductionSetSchedule(q, setKey, today, setMins, false);
    } else {
      clearProductionSetSchedule(q, setKey);
    }
    mirrorCurrent(state, q);
    touched += 1;
  });

  return { ok: touched > 0, touched: touched };
}
