/* Weight on hand per spool color, kept as a ledger of signed integer-gram
   movements. Nothing here stores a balance: on hand is always the sum of a pair's
   movements, so two devices that each append a movement never overwrite each
   other's arithmetic.

   Pure and flat: no DOM, no state object, no clock (the caller passes `at`).
   Merge/normalize and the default threshold live in shop-model.mjs (Task 2), not
   here, because the server imports them from there.

   Shapes, as the spec writes them (docs/superpowers/specs/2026-12-06-inventory-design.md):
     movement  { id, materialId, colorId, materialName, colorName, hex, deltaGrams,
                 kind: "receive"|"adjust"|"consume"|"reverse",
                 quoteId?, printKey?, label?, role, at }
     skipped   strings "skip:{quoteId}:{printKey}:{n}" | "unskip:{quoteId}:{printKey}:{n}"
     piece     { key, qty, partKey, materialId, colorId, hex } where `key` is the
               production print key the caller already computed. */

import {
  DEFAULT_WARN_GRAMS,
  materialRequirementsFor,
  measurementBasis,
  productionPieceShare,
} from "./shop-model.mjs";

const SEP = "\u001f";

function list(value) {
  return Array.isArray(value) ? value : [];
}

function movementsOf(inventory) {
  return list(inventory && inventory.movements).filter(function (m) {
    return !!m && typeof m === "object";
  });
}

function pairKey(materialId, colorId) {
  return String(materialId || "") + SEP + String(colorId || "");
}

function isCount(value, min) {
  return typeof value === "number" && Number.isInteger(value) && value >= min;
}

/* A fresh id for a Receive or Adjust. Consume/reverse ids are deterministic and
   never come from here. */
export function newMovementId() {
  let hex = "";
  while (hex.length < 12) hex += Math.floor(Math.random() * 16).toString(16);
  return "mv-" + hex;
}

export function onHandGrams(movements, materialId, colorId) {
  let total = 0;
  list(movements).forEach(function (m) {
    if (!m || m.materialId !== materialId || m.colorId !== colorId) return;
    if (typeof m.deltaGrams === "number" && Number.isFinite(m.deltaGrams)) total += m.deltaGrams;
  });
  return total;
}

/* Out at or below zero, Low up to and including the threshold, otherwise In
   stock. The caller supplies the threshold (the shop-wide default is a
   shop-model constant). */
export function inventoryStatus(grams, warnGrams) {
  const g = Number(grams);
  const warn = Number(warnGrams);
  if (!(g > 0)) return { label: "Out", tone: "off" };
  if (Number.isFinite(warn) && g <= warn) return { label: "Low", tone: "mid" };
  return { label: "In stock", tone: "on" };
}

function sameHex(a, b) {
  return !!a && !!b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
}

/* The library color a piece or movement points at, or null.
   Order: the color's id inside that spool, then the same spool's color with the
   same hex (older quotes carry no id). A library color with no id cannot be
   tracked, so it never matches. */
export function matchLibraryColor(filaments, ref) {
  const materialId = ref && ref.materialId;
  if (!materialId) return null;
  const spool = list(filaments).find(function (f) { return f && f.id === materialId; });
  if (!spool) return null;
  const colors = list(spool.colors).filter(function (c) { return !!c && !!c.id; });
  let found = null;
  if (ref.colorId) found = colors.find(function (c) { return c.id === ref.colorId; }) || null;
  if (!found && ref.hex) found = colors.find(function (c) { return sameHex(c.hex, ref.hex); }) || null;
  if (!found) return null;
  return {
    materialId: spool.id,
    colorId: found.id,
    materialName: String(spool.name || ""),
    colorName: String(found.name || ""),
    hex: String(found.hex || ""),
  };
}

function trackedPairs(movements) {
  const tracked = new Set();
  movements.forEach(function (m) {
    if (m.kind === "receive" || m.kind === "adjust") tracked.add(pairKey(m.materialId, m.colorId));
  });
  return tracked;
}

/* The rows Overview shows: only pairs that have a receive or an adjust. A spool
   color nobody has counted is not a row (it would read Out on day one).
   Names and hex follow the live library; when the spool or color has since been
   removed they come from the newest movement for the pair and `removedColor` is
   set. */
/* What the pieces behind these print keys would take beyond what the shelf holds.
   For a warning only: the tick still happens and still deducts (a tick records
   work already done, G2/G3), so a shortfall never becomes a movement or a batch
   rule. One row per colour, so a caller can name it and show both figures. A key
   whose colour is not tracked at all is not a shortfall — it is a skip, and
   `piecesForKeys` already reports it there. */
export function stockShortfalls(pieces, keys, product, filaments, inventory) {
  const found = piecesForKeys(pieces, keys, product, filaments);
  const meta = {};
  const need = {};
  found.items.forEach(function (item) {
    const pair = pairKey(item.materialId, item.colorId);
    meta[pair] = {
      materialId: item.materialId,
      colorId: item.colorId,
      materialName: item.materialName,
      colorName: item.colorName,
    };
    need[pair] = (need[pair] || 0) + (Number(item.grams) || 0);
  });
  const moves = movementsOf(inventory);
  /* A colour the shop has never counted cannot be short: the piece is skipped
     (G2) and the not-deducted count is where that news belongs. */
  const tracked = trackedPairs(moves);
  const out = [];
  Object.keys(need).forEach(function (pair) {
    if (!tracked.has(pair)) return;
    const it = meta[pair];
    const onHand = onHandGrams(moves, it.materialId, it.colorId);
    if (need[pair] <= onHand) return;
    out.push({
      materialName: it.materialName,
      colorName: it.colorName,
      needGrams: need[pair],
      onHandGrams: onHand,
    });
  });
  return out;
}

/* What a draft's lines would take from each tracked colour, read before Save.
   The shop promises a date, so this is a warning and never a block: a short
   shelf is a shop problem, and a hidden order is worse.

   The figure is the figure a tick would deduct, because both sides come from the
   same pieces: `ctx.piecesOf` is Production's `stockPiecesForLine` and grams per
   colour are `piecesForKeys`'. A colour nobody counted is not a warning — it is
   G2's skip, and Inventory's not-deducted count is where that news belongs.

   Rows name the colour with the three figures, worst first (Out before Low, then
   the larger need), and `text` is one line for the editor: the worst row, with
   the rest folded into "+N more" rather than a second banner.
   ctx: { piecesOf, productOf, filaments, inventory, warnGrams } */
export function stockPreflight(lines, ctx) {
  const piecesOf = ctx && typeof ctx.piecesOf === "function" ? ctx.piecesOf : function () { return []; };
  const productOf = ctx && typeof ctx.productOf === "function" ? ctx.productOf : function () { return null; };
  const filaments = list(ctx && ctx.filaments);
  const moves = movementsOf(ctx && ctx.inventory);
  const tracked = trackedPairs(moves);
  const need = {};
  const order = [];
  list(lines).forEach(function (line) {
    const pieces = list(piecesOf(line));
    const keys = [];
    const seen = new Set();
    pieces.forEach(function (piece) {
      if (!piece || typeof piece.key !== "string" || !(Number(piece.qty) > 0)) return;
      if (seen.has(piece.key)) return;
      seen.add(piece.key);
      keys.push(piece.key);
    });
    piecesForKeys(pieces, keys, productOf(line), filaments).items.forEach(function (item) {
      const pair = pairKey(item.materialId, item.colorId);
      if (!tracked.has(pair)) return;
      if (!need[pair]) {
        need[pair] = {
          materialId: item.materialId,
          colorId: item.colorId,
          materialName: item.materialName,
          colorName: item.colorName,
          grams: 0,
        };
        order.push(pair);
      }
      need[pair].grams += Number(item.grams) || 0;
    });
  });
  const warn = Number(ctx && ctx.warnGrams);
  const rows = order.map(function (pair) {
    const it = need[pair];
    const onHand = onHandGrams(moves, it.materialId, it.colorId);
    const after = onHand - it.grams;
    const status = inventoryStatus(after, Number.isFinite(warn) && warn >= 1 ? warn : 0);
    return {
      materialName: it.materialName,
      colorName: it.colorName,
      needGrams: it.grams,
      onHandGrams: onHand,
      afterGrams: after,
      label: status.label,
    };
  }).filter(function (row) {
    return row.label !== "In stock";
  });
  rows.sort(function (a, b) {
    if (a.label !== b.label) return a.label === "Out" ? -1 : 1;
    if (b.needGrams !== a.needGrams) return b.needGrams - a.needGrams;
    return String(a.colorName).localeCompare(String(b.colorName));
  });
  const first = rows[0];
  const text = !first ? "" : (function () {
    const name = first.colorName || first.materialName || "A colour";
    const verb = first.label === "Out" ? "would run out" : "would go Low";
    return name + " " + verb + " — needs " + first.needGrams + " g and " +
      first.onHandGrams + " g is on hand." +
      (rows.length > 1 ? " +" + (rows.length - 1) + " more" : "");
  })();
  return { rows: rows, text: text };
}

export function trackedInventoryRows(inventory, filaments, warnGrams) {
  const moves = movementsOf(inventory);
  const tracked = trackedPairs(moves);
  const newest = {};
  const order = [];
  moves.forEach(function (m) {
    const key = pairKey(m.materialId, m.colorId);
    if (tracked.has(key) && !newest[key]) order.push(key);
    newest[key] = m;
  });
  return order.map(function (key) {
    const last = newest[key];
    const spool = list(filaments).find(function (f) { return f && f.id === last.materialId; });
    const color = spool
      ? list(spool.colors).find(function (c) { return c && c.id === last.colorId; })
      : null;
    const live = !!(spool && color);
    const grams = onHandGrams(moves, last.materialId, last.colorId);
    const status = inventoryStatus(grams, warnGrams);
    return {
      materialId: last.materialId,
      colorId: last.colorId,
      materialName: live ? String(spool.name || "") : String(last.materialName || ""),
      colorName: live ? String(color.name || "") : String(last.colorName || ""),
      hex: live ? String(color.hex || "") : String(last.hex || ""),
      onHandGrams: grams,
      removedColor: !live,
      status: status.label,
      tone: status.tone,
    };
  });
}

/* The shop's low-weight limit, resolved once. A malformed stored value falls back
   to the shop default, never to "no limit": Inventory and the Overview's Stock
   card must read the same number. */
export function warnGramsOf(state) {
  var n = state && state.inventory && state.inventory.warnGrams;
  return typeof n === "number" && isFinite(n) && Math.floor(n) === n && n >= 1
    ? n
    : DEFAULT_WARN_GRAMS;
}

/* How many tracked colours sit in each state. The Inventory tiles and the
   Overview's Stock card read this one count, so the two screens cannot disagree
   about how much is low. */
export function stockTally(inventory, filaments, warnGrams) {
  var rows = trackedInventoryRows(inventory, filaments, warnGrams);
  var out = { tracked: rows.length, in: 0, low: 0, out: 0 };
  rows.forEach(function (row) {
    if (row.status === "In stock") out.in += 1;
    else if (row.status === "Low") out.low += 1;
    else out.out += 1;
  });
  return out;
}

/* Grams for the pieces behind the print keys that were just ticked.

   A piece's part joins the product's material requirement by id (`partKey`).
   Per piece: grams x qty. Per batch: the slicer total is divided by the pieces
   that came out (`productionPieceShare`, the divisor Production already uses for
   minutes) before multiplying by qty. Every piece sharing a key is summed
   unrounded, then the key is rounded once; a key that rounds to 0 g is listed
   under `zero` and produces nothing.

   Returns { items, unmatched, zero }. `items` carry the library color the grams
   come off; `unmatched` are keys that cannot be deducted (no piece, no product,
   no requirement for a part, no color or one the library no longer holds). */
export function piecesForKeys(pieces, keys, product, filaments) {
  const items = [];
  const unmatched = [];
  const zero = [];
  const seen = new Set();
  const all = list(pieces);
  const reqs = product ? materialRequirementsFor(product) : [];
  const share = product ? productionPieceShare(product) : 0;
  list(keys).forEach(function (key) {
    if (typeof key !== "string" || seen.has(key)) return;
    seen.add(key);
    if (!product) { unmatched.push({ key: key, reason: "no product" }); return; }
    const group = all.filter(function (p) {
      return !!p && p.key === key && Number(p.qty) > 0;
    });
    if (!group.length) { unmatched.push({ key: key, reason: "no piece" }); return; }
    let sum = 0;
    let missing = false;
    group.forEach(function (piece) {
      const req = reqs.find(function (r) { return !!r && !!piece.partKey && r.id === piece.partKey; });
      if (!req) { missing = true; return; }
      const grams = Math.max(0, Number(req.grams) || 0);
      const perPiece = measurementBasis(req) === "per_batch" && share > 0 ? grams / share : grams;
      sum += perPiece * Number(piece.qty);
    });
    if (missing) { unmatched.push({ key: key, reason: "no requirement" }); return; }
    const first = group[0];
    const reqOfFirst = reqs.find(function (r) { return !!r && r.id === first.partKey; });
    const color = matchLibraryColor(filaments, {
      materialId: first.materialId || (reqOfFirst && reqOfFirst.materialId) || "",
      colorId: first.colorId,
      hex: first.hex,
    });
    if (!color) { unmatched.push({ key: key, reason: "no color" }); return; }
    const grams = Math.round(sum);
    if (grams <= 0) { zero.push(key); return; }
    items.push({
      key: key,
      materialId: color.materialId,
      colorId: color.colorId,
      materialName: color.materialName,
      colorName: color.colorName,
      hex: color.hex,
      grams: grams,
    });
  });
  return { items: items, unmatched: unmatched, zero: zero };
}

/* "skip:{quoteId}:{printKey}:{n}" -> count of entries for this quote and key.
   The remainder after the prefix must be digits only, so a key that merely
   starts the same way (text containing ":") cannot be counted as this one. */
function skipEntries(skipped, verb, quoteId, key) {
  const prefix = verb + ":" + quoteId + ":" + key + ":";
  return list(skipped).filter(function (s) {
    return typeof s === "string" && s.indexOf(prefix) === 0 && /^\d+$/.test(s.slice(prefix.length));
  }).length;
}

function moveCount(moves, kind, quoteId, key) {
  return moves.filter(function (m) {
    return m.kind === kind && m.quoteId === quoteId && m.printKey === key;
  });
}

/* New movements and skip entries for ticked pieces. Idempotent on the active
   state: a key that already has an unreversed consume (or an unreversed skip) is
   left alone, so a stale tab that erased a tick cannot make the next tick take the
   grams twice. A key with no tracked color becomes a skip, never a guess.
   ctx: { quoteId, label, role, at, items, unmatched } (items/unmatched are what
   piecesForKeys returned). */
export function consumeMovements(inventory, ctx) {
  const moves = movementsOf(inventory);
  const skipped = list(inventory && inventory.skipped);
  const tracked = trackedPairs(moves);
  const quoteId = ctx.quoteId;
  const out = { movements: [], skipped: [] };
  const done = new Set();

  function skipFor(key) {
    const skips = skipEntries(skipped, "skip", quoteId, key);
    const unskips = skipEntries(skipped, "unskip", quoteId, key);
    if (skips > unskips) return;
    out.skipped.push("skip:" + quoteId + ":" + key + ":" + skips);
  }

  list(ctx.items).forEach(function (item) {
    if (!item || done.has(item.key)) return;
    done.add(item.key);
    const consumes = moveCount(moves, "consume", quoteId, item.key).length;
    const reverses = moveCount(moves, "reverse", quoteId, item.key).length;
    if (consumes > reverses) return;
    if (!tracked.has(pairKey(item.materialId, item.colorId))) { skipFor(item.key); return; }
    if (skipEntries(skipped, "skip", quoteId, item.key) > skipEntries(skipped, "unskip", quoteId, item.key)) return;
    out.movements.push({
      id: "consume:" + quoteId + ":" + item.key + ":" + consumes,
      materialId: item.materialId,
      colorId: item.colorId,
      materialName: item.materialName,
      colorName: item.colorName,
      hex: item.hex,
      deltaGrams: -item.grams,
      kind: "consume",
      quoteId: quoteId,
      printKey: item.key,
      label: ctx.label || "",
      role: ctx.role,
      at: ctx.at,
    });
  });
  list(ctx.unmatched).forEach(function (entry) {
    const key = entry && entry.key;
    if (typeof key !== "string" || done.has(key)) return;
    done.add(key);
    const consumes = moveCount(moves, "consume", quoteId, key).length;
    const reverses = moveCount(moves, "reverse", quoteId, key).length;
    if (consumes > reverses) return;
    skipFor(key);
  });
  return out;
}

/* The mirror of consumeMovements for unticked keys: give back exactly what the
   active consume took (its stored grams, whatever the product says now), or clear
   an active skip. Nothing is written for a key that has neither, so unticking
   work done before Inventory existed cannot invent stock.
   ctx: { quoteId, label, role, at, keys } */
export function reverseMovements(inventory, ctx) {
  const moves = movementsOf(inventory);
  const skipped = list(inventory && inventory.skipped);
  const quoteId = ctx.quoteId;
  const out = { movements: [], skipped: [] };
  const done = new Set();
  list(ctx.keys).forEach(function (key) {
    if (typeof key !== "string" || done.has(key)) return;
    done.add(key);
    const consumes = moveCount(moves, "consume", quoteId, key);
    const reverses = moveCount(moves, "reverse", quoteId, key).length;
    if (consumes.length > reverses) {
      const slot = consumes.length - 1;
      const active = consumes.find(function (m) {
        return m.id === "consume:" + quoteId + ":" + key + ":" + slot;
      }) || consumes[slot];
      out.movements.push({
        id: "reverse:" + quoteId + ":" + key + ":" + slot,
        materialId: active.materialId,
        colorId: active.colorId,
        materialName: active.materialName,
        colorName: active.colorName,
        hex: active.hex,
        deltaGrams: -active.deltaGrams,
        kind: "reverse",
        quoteId: quoteId,
        printKey: key,
        label: ctx.label || "",
        role: ctx.role,
        at: ctx.at,
      });
      return;
    }
    const skips = skipEntries(skipped, "skip", quoteId, key);
    const unskips = skipEntries(skipped, "unskip", quoteId, key);
    if (skips > unskips) out.skipped.push("unskip:" + quoteId + ":" + key + ":" + (skips - 1));
  });
  return out;
}

/* Receive: the grams of a new spool put on the shelf. Only a color the library
   holds can be received (Inventory never creates library colors). Null when the
   grams are not a whole number of at least 1 or the color is not in the library.
   args: { materialId, colorId, grams, filaments, role, at, id? } */
export function receiveMovement(args) {
  if (!isCount(args.grams, 1)) return null;
  const color = matchLibraryColor(args.filaments, { materialId: args.materialId, colorId: args.colorId });
  if (!color || color.colorId !== args.colorId) return null;
  return {
    id: args.id || newMovementId(),
    materialId: color.materialId,
    colorId: color.colorId,
    materialName: color.materialName,
    colorName: color.colorName,
    hex: color.hex,
    deltaGrams: args.grams,
    kind: "receive",
    role: args.role,
    at: args.at,
  };
}

/* Adjust (count): the absolute weight on the scale, recorded as the signed
   difference from what the ledger says. A zero difference is still recorded: it
   is the confirmation that the shelf was counted. Null when the target is not a
   whole number of at least 0, or the pair is neither in the library nor already
   in the ledger.
   args: { inventory, materialId, colorId, nextGrams, filaments, role, at, id? } */
export function adjustMovement(args) {
  if (!isCount(args.nextGrams, 0)) return null;
  const moves = movementsOf(args.inventory);
  const color = matchLibraryColor(args.filaments, { materialId: args.materialId, colorId: args.colorId });
  const live = color && color.colorId === args.colorId ? color : null;
  let known = null;
  moves.forEach(function (m) {
    if (m.materialId === args.materialId && m.colorId === args.colorId) known = m;
  });
  const source = live || known;
  if (!source) return null;
  return {
    id: args.id || newMovementId(),
    materialId: args.materialId,
    colorId: args.colorId,
    materialName: String(source.materialName || ""),
    colorName: String(source.colorName || ""),
    hex: String(source.hex || ""),
    deltaGrams: args.nextGrams - onHandGrams(moves, args.materialId, args.colorId),
    kind: "adjust",
    role: args.role,
    at: args.at,
  };
}

/* A count typed as a sum: whole numbers joined by + and -, "500-25" is 475 and
   "1+1+1-2" is 1. Evaluated left to right. There is no sign in front, no
   multiplication, division, decimal point or bracket, so a result is always a
   whole number; it can still be negative, which the caller refuses (a count is
   0 or more). A single term past a billion grams is refused so the arithmetic
   stays exact. Returns the number, or null for anything that is not that. */
export function evaluateGramsSum(raw) {
  const text = String(raw == null ? "" : raw).trim();
  if (!/^\d+(\s*[+-]\s*\d+)*$/.test(text)) return null;
  const terms = text.replace(/\s+/g, "").match(/[+-]?\d+/g) || [];
  let total = 0;
  for (let i = 0; i < terms.length; i++) {
    const n = Number(terms[i]);
    if (!Number.isFinite(n) || Math.abs(n) > 1000000000) return null;
    total += n;
  }
  return total;
}

/* Clear every active skip for this quote and print key without touching Production
   or the shelf. Same unskip slot rule as reverseMovements, repeated until the net
   is zero so one Inventory Dismiss clears a row with count > 1.
   ctx: { quoteId, printKey } */
export function dismissSkipped(inventory, ctx) {
  const skipped = list(inventory && inventory.skipped);
  const quoteId = ctx && ctx.quoteId;
  const key = ctx && ctx.printKey;
  const out = { movements: [], skipped: [] };
  if (typeof quoteId !== "string" || !quoteId || typeof key !== "string" || !key) return out;
  const skips = skipEntries(skipped, "skip", quoteId, key);
  const unskips = skipEntries(skipped, "unskip", quoteId, key);
  let pending = 0;
  while (skips > unskips + pending) {
    out.skipped.push("unskip:" + quoteId + ":" + key + ":" + (skips - 1 - pending));
    pending += 1;
  }
  return out;
}

/* Turn an active skip into a real consume once the colour is tracked. Writes the
   consume and the matching unskip(s) together so the not-deducted row clears and
   the shelf drops. Refuses when there is no active skip, the colour is untracked,
   grams are missing/non-positive, or an unreversed consume already covers the key
   (consumeMovements already no-ops on an active skip — this is the deliberate
   path past that guard).
   ctx: { quoteId, label, role, at, item } where item is a piecesForKeys row. */
export function deductSkipped(inventory, ctx) {
  const moves = movementsOf(inventory);
  const skipped = list(inventory && inventory.skipped);
  const tracked = trackedPairs(moves);
  const quoteId = ctx && ctx.quoteId;
  const item = ctx && ctx.item;
  const out = { movements: [], skipped: [] };
  if (typeof quoteId !== "string" || !quoteId) return out;
  if (!item || typeof item.key !== "string" || !item.key) return out;
  const key = item.key;
  const skips = skipEntries(skipped, "skip", quoteId, key);
  const unskips = skipEntries(skipped, "unskip", quoteId, key);
  if (skips <= unskips) return out;
  const grams = Number(item.grams);
  if (!Number.isFinite(grams) || grams <= 0 || !Number.isInteger(grams)) return out;
  if (!tracked.has(pairKey(item.materialId, item.colorId))) return out;
  const consumes = moveCount(moves, "consume", quoteId, key).length;
  const reverses = moveCount(moves, "reverse", quoteId, key).length;
  if (consumes > reverses) return out;
  out.movements.push({
    id: "consume:" + quoteId + ":" + key + ":" + consumes,
    materialId: item.materialId,
    colorId: item.colorId,
    materialName: item.materialName,
    colorName: item.colorName,
    hex: item.hex,
    deltaGrams: -grams,
    kind: "consume",
    quoteId: quoteId,
    printKey: key,
    label: (ctx && ctx.label) || "",
    role: ctx.role,
    at: ctx.at,
  });
  let pending = 0;
  while (skips > unskips + pending) {
    out.skipped.push("unskip:" + quoteId + ":" + key + ":" + (skips - 1 - pending));
    pending += 1;
  }
  return out;
}

/* The ticked pieces that could not be deducted and are still ticked: for each
   quote and key, skips minus unskips, never below zero. An entry carries nothing
   but the two ids and a number, so `base` is "{quoteId}:{printKey}" as written —
   the reader that shows it names the order and the piece.
   `count` is above 1 only for a ledger that skipped one key twice (the tick guard
   refuses that, so it means a hand-edited or pre-guard row). */
export function activeSkipped(skipped) {
  const net = {};
  const order = [];
  list(skipped).forEach(function (s) {
    const m = typeof s === "string" ? /^(skip|unskip):(.*):(\d+)$/.exec(s) : null;
    if (!m) return;
    const base = m[2];
    if (!(base in net)) {
      net[base] = 0;
      order.push(base);
    }
    net[base] += m[1] === "skip" ? 1 : -1;
  });
  return order
    .filter(function (base) { return net[base] > 0; })
    .map(function (base) { return { id: base, base: base, count: net[base] }; });
}

/* How many ticked pieces the Overview counts, from the same rows it lists. */
export function activeSkippedCount(skipped) {
  return activeSkipped(skipped).reduce(function (sum, row) { return sum + row.count; }, 0);
}
