import {
  productionSetKey,
  upsertProductionSetSchedule,
  clearProductionSetSchedule,
  normalizeProductionEntries,
  normalizeStatusDates,
  productionStatusOf,
  quoteIsCompleted,
  DEFAULT_WARN_GRAMS,
} from "./shop-model.mjs";
import { findQuote } from "./domain-schedule.mjs";
import { stampQuoteStatus } from "./domain-status.mjs";
import { piecesForKeys, consumeMovements, reverseMovements, activeSkipped } from "./domain-inventory.mjs";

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

/* What a save may store as ticked. A Production tick is written with the consume
   that takes its weight, and only an untick writes the reverse that gives it back;
   so a tick comes off the record only when the write also carries that reverse.
   `reversed` is the print keys of the reverses in this write (unsentReverseKeys).
   Without the rule, a page whose copy predates another device's tick replaces the
   record without it while the consume stays on the ledger: the piece reads unticked
   and its weight is off the shelf, with nothing on the record to explain it. */
export function keepUnreversedTicks(storedPrints, localPrints, reversed) {
  const local = normalizeCompletedPrints(localPrints);
  const kept = normalizeCompletedPrints(storedPrints).filter(function (key) {
    return local.indexOf(key) < 0 && !(reversed && reversed[key] === true);
  });
  if (!kept.length) return localPrints;
  return local.concat(kept);
}

/* A read-only audit of the ledger against the record, for the paths no save gate
   covers: an old blob, a save path added later. It re-derives the pairing from the
   stored shapes rather than calling the tick's builders, so a bug in those cannot hide
   itself here. Nothing is mutated.

   Two rules, both decidable from the stored shapes and both a defect every time:

   - `consumedWithoutTick`: a net consume (consumes minus reverses) for a key a quote
     does not tick. That is weight off the shelf with nothing on the record to explain
     it, and the stored shapes cannot produce it legitimately — a consume exists only
     because a tick or `Done` wrote it, an untick writes the reverse that nets it back
     to zero, a test quote writes none, and a completed order is refused.
   - `reversedWithoutConsume`: a net reverse (reverses minus consumes) for any key. A
     reverse is written only against an active consume (`reverseMovements`' own guard),
     so weight given back that was never taken cannot come from the writers: it is a
     hand edit or a migration, and the shop's stock now reads higher than its history
     says.

   A quote the state no longer holds has no record to compare against and is skipped
   by both rules (movements stay when an order is deleted).

   - `tickedWithoutConsume`: a tick that carries its own time (`printsAt`, written by
     the stock writer when the key was ticked, deleted when it was unticked) with no
     net consume. That is the mirror of the first rule, and it is decidable only
     because of the stamp: a tick that never took weight is a piece finished while
     its grams stayed on the shelf. A skipped key is the one exception — a piece the
     paper cannot deduct is recorded as a skip on purpose (G2) — and it is decidable
     from the same active rule the Overview uses.

   A tick with no stamp predates the stamp (or is a test quote's practice tick, which
   writes no weight by design); those are counted in `unstamped` rather than flagged,
   because a silent tick with no time to compare is not evidence of anything. */
export function ledgerDisagreements(quotes, inventory) {
  const inv = inventory && typeof inventory === "object" ? inventory : {};
  const moves = Array.isArray(inv.movements) ? inv.movements : [];
  const skipped = Array.isArray(inv.skipped) ? inv.skipped : [];
  const activeSkips = {};
  activeSkipped(skipped).forEach(function (row) { activeSkips[row.base] = true; });

  const net = {};
  moves.forEach(function (m) {
    if (!m || !m.quoteId || !m.printKey) return;
    if (m.kind !== "consume" && m.kind !== "reverse") return;
    const byKey = net[m.quoteId] || (net[m.quoteId] = {});
    byKey[m.printKey] = (byKey[m.printKey] || 0) + (m.kind === "consume" ? 1 : -1);
  });

  const out = { consumedWithoutTick: [], reversedWithoutConsume: [], tickedWithoutConsume: [], unstamped: 0 };
  (Array.isArray(quotes) ? quotes : []).forEach(function (q) {
    if (!q || !q.id) return;
    const byKey = net[q.id] || {};
    const number = q.number || "";
    const prints = normalizeCompletedPrints(q.completedPrints);
    const stamps = normalizePrintStamps(q.printsAt, prints);
    prints.forEach(function (key) {
      if ((byKey[key] || 0) > 0) return;
      const at = stamps[key];
      if (!at) { out.unstamped += 1; return; }
      if (activeSkips[q.id + ":" + key] === true) return;
      out.tickedWithoutConsume.push({ quoteId: q.id, printKey: key, number: number, at: at });
    });
    Object.keys(byKey).forEach(function (key) {
      if (byKey[key] > 0) {
        if (prints.indexOf(key) >= 0) return;
        out.consumedWithoutTick.push({ quoteId: q.id, printKey: key, number: number });
        return;
      }
      if (byKey[key] < 0) {
        out.reversedWithoutConsume.push({ quoteId: q.id, printKey: key, number: number });
      }
    });
  });
  return out;
}

/* The tick's own time, one entry per completed print key: `printsAt[key]` is the
   ISO string the stock writer stamped when that key was ticked, and the writer
   deletes it when the key is unticked, so a stamp never names a piece the record
   no longer claims. Absent in every blob written before this existed. */
export function normalizePrintStamps(raw, prints) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  const keys = Array.isArray(prints) ? prints : normalizeCompletedPrints(prints);
  keys.forEach(function (key) {
    if (!key) return;
    const at = raw[key];
    if (typeof at === "string" && at) out[key] = at;
  });
  return out;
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

/* Stock for a change in ticked pieces: weight comes off the shelf for newly
   ticked keys and goes back for newly unticked ones, appended to
   `state.inventory` by the same call that changed `completedPrints`, so the
   caller's one commit() carries both.

   `stock` is what the page knows and this module cannot:
     piecesOf(line)  -> pieces with `key`, `partKey`, `colorId`, `qty` (view-production's
                        stockPiecesForLine)
     productOf(line) -> the catalog product, or null when it is deleted
     filaments       -> the spool library
     labelOf(q), role, at
   Without `stock` nothing is written (a caller with no inventory context, such as
   a test of the tick alone, behaves as before).

   Rules (spec 2026-12-06-inventory-design.md, decisions 7 and 8):
   - a completed order is refused by the callers before they mutate anything;
   - a test quote (`isTest`) writes no new consume or skip, but an untick still
     reverses what is already active, so stock cannot stay stranded;
   - consume and reverse are idempotent on the active state (domain-inventory). */
export function applyStockChange(state, q, change, stock) {
  const ticked = (change && change.ticked) || [];
  const unticked = (change && change.unticked) || [];
  const out = { movements: 0, skipped: 0 };
  if (!stock || !state || !q || (!ticked.length && !unticked.length)) return out;

  if (!state.inventory || typeof state.inventory !== "object") {
    state.inventory = { warnGrams: DEFAULT_WARN_GRAMS, movements: [], skipped: [] };
  }
  if (!Array.isArray(state.inventory.movements)) state.inventory.movements = [];
  if (!Array.isArray(state.inventory.skipped)) state.inventory.skipped = [];
  const inv = state.inventory;
  const base = {
    quoteId: q.id,
    label: typeof stock.labelOf === "function" ? stock.labelOf(q) : "",
    role: stock.role,
    at: stock.at,
  };
  function append(result) {
    result.movements.forEach(function (m) { inv.movements.push(m); });
    result.skipped.forEach(function (s) { inv.skipped.push(s); });
    out.movements += result.movements.length;
    out.skipped += result.skipped.length;
  }

  if (unticked.length) append(reverseMovements(inv, Object.assign({ keys: unticked }, base)));

  if (ticked.length && q.isTest !== true) {
    const items = [];
    const unmatched = [];
    const claimed = new Set();
    (q.lines || []).forEach(function (line) {
      const pieces = stock.piecesOf(line);
      const mine = ticked.filter(function (key) {
        return !claimed.has(key) && pieces.some(function (p) { return p.key === key && Number(p.qty) > 0; });
      });
      if (!mine.length) return;
      const found = piecesForKeys(pieces, mine, stock.productOf(line), stock.filaments);
      found.items.forEach(function (item) { items.push(item); });
      found.unmatched.forEach(function (entry) { unmatched.push(entry); });
      mine.forEach(function (key) { claimed.add(key); });
    });
    ticked.forEach(function (key) {
      if (!claimed.has(key)) unmatched.push({ key: key, reason: "no piece" });
    });
    append(consumeMovements(inv, Object.assign({ items: items, unmatched: unmatched }, base)));
  }

  /* The tick's own time is what makes a silent tick decidable later, so it is
     written here, by the one path every stock write goes through. A test quote's
     practice ticks write no weight by design and so take no stamp; a stamp only
     lives while its key is ticked. */
  if (!q.printsAt || typeof q.printsAt !== "object") q.printsAt = {};
  unticked.forEach(function (key) { if (key) delete q.printsAt[key]; });
  if (q.isTest !== true) {
    const at = base.at || new Date().toISOString();
    ticked.forEach(function (key) { if (key) q.printsAt[key] = at; });
  }
  return out;
}

/* `Done` ticks every remaining print. Only the keys that were not already ticked
   take weight, so Done after three manual ticks deducts the rest once. A
   completed order is refused with nothing changed. */
export function completeAllPrintsWithStock(state, q, allKeys, stock) {
  if (!q || quoteIsCompleted(q)) return { ok: false, changed: false, ticked: [] };
  const before = normalizeCompletedPrints(q.completedPrints);
  const changed = completeAllPrints(q, allKeys);
  const ticked = changed
    ? (allKeys || []).filter(function (key) { return key && before.indexOf(key) < 0; })
    : [];
  applyStockChange(state, q, { ticked: ticked, unticked: [] }, stock);
  return { ok: true, changed: changed, ticked: ticked };
}

/* The Quotation save: the draft's ticks against the stored record's, both ways.
   `stored` is the record as it was before this save (null for a brand-new quote,
   which has nothing ticked yet); `saved` is the snapshot being written. */
export function applyStockForSave(state, stored, saved, stock) {
  if (!saved) return { movements: 0, skipped: 0 };
  const before = normalizeCompletedPrints(stored && stored.completedPrints);
  const after = normalizeCompletedPrints(saved.completedPrints);
  const ticked = after.filter(function (key) { return before.indexOf(key) < 0; });
  const unticked = before.filter(function (key) { return after.indexOf(key) < 0; });
  return applyStockChange(state, saved, { ticked: ticked, unticked: unticked }, stock);
}

/* Mutates completed prints, production status, and colour-set schedule for each
   owner. A completed order is skipped untouched. Caller commits and renders.
   `opts.stock` (see applyStockChange) also moves inventory in the same call. */
export function applyProductionPrints(state, opts) {
  const checked = !!(opts && opts.checked);
  const today = opts && opts.today;
  const owners = (opts && opts.owners) || [];
  const stock = opts && opts.stock;
  let touched = 0;

  owners.forEach(function (owner) {
    if (!owner || !owner.quoteId) return;
    const q = findQuote(state, owner.quoteId);
    if (!q) return;
    if (quoteIsCompleted(q)) return;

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
    const ticked = [];
    const unticked = [];
    mine.forEach(function (key) {
      const at = next.indexOf(key);
      if (checked && at < 0) { next.push(key); ticked.push(key); }
      if (!checked && at >= 0) { next.splice(at, 1); unticked.push(key); }
    });
    q.completedPrints = next;
    applyStockChange(state, q, { ticked: ticked, unticked: unticked }, stock);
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
