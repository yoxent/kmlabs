/* Local copies of production search / remaining-minutes / board helpers mirror
   webapp/index.html until exported from shop-model — keep aligned. */
import { minutes } from "./dom.mjs";
import { hoursShort } from "./display-format.mjs";
import { statusTone } from "./status-tone.mjs";
import {
  addDaysIso,
  alignLineColorParts,
  colorwayColorText,
  DEFAULT_SOON_DAYS,
  DEFAULT_WARN_GRAMS,
  daysBetweenIso,
  filamentsFromInputs,
  isIsoDate,
  liveColorRecord,
  lastProductionDate,
  latestStartFor,
  latestStartTone,
  lineProductionMinutes,
  materialRequirementsFor,
  normalizeProductionEntries,
  num,
  nonNeg,
  productionDateAllowed,
  productionEntryForSet,
  productionIsOpen,
  productionPieceShare,
  productionSetKey,
  productionStatusOf,
  PRODUCTION_STATUSES,
  quoteHasSchedule,
  quoteIsCompleted,
  quoteScheduledMinutes,
  migrateQuoteNumber,
  scaledAssemblyTime,
  scaledPrintTime,
  scheduleMinutesByDate,
} from "./shop-model.mjs";
import { normalizeCompletedPrints } from "./domain-production-prints.mjs";
import { inventoryStatus, trackedInventoryRows } from "./domain-inventory.mjs";
import {
  colorwaySetsFor,
  findColorwayColor,
  lineColorFor,
} from "./domain-colorways.mjs";
import { compareProduction } from "./presentation-state.mjs";

/* The sentence the board shows for a shut schedule. One rule, so one copy: the
   status and print controls carry their own shorter words. */
var CLOSED_SCHEDULE_WORDS = "Completed order \u2014 the schedule stays as issued";

function capacityMinutes(inputs) {
  var hours = Math.max(0.5, num(inputs && inputs.capacityHoursPerDay, 8));
  return Math.round(hours * 60);
}

/* Waiting and Scheduled are the two narrow views; anything else is All, which is
   also the default. Before, Waiting was the fallback. */
function normalizeProdView(ui) {
  var view = ui && ui.prodView;
  return view === "waiting" || view === "scheduled" ? view : "all";
}

function linePrintShown(line) {
  if (!line) return "";
  var list = Array.isArray(line.printTexts) ? line.printTexts : [];
  if (list.length) {
    return list.map(function (row) {
      return row && String(row.text || "").trim();
    }).filter(Boolean).join(" / ");
  }
  return typeof line.printText === "string" ? line.printText.trim() : "";
}

function makeFindFilament(state, opts) {
  if (opts && typeof opts.findFilament === "function") return opts.findFilament;
  var list = filamentsFromInputs((state && state.inputs) || {});
  return function (id) {
    if (!id) return null;
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === id) return list[i];
    }
    return null;
  };
}

function defaultLineColorParts(line, findProduct) {
  var p = line && line.productId && findProduct ? findProduct(line.productId) : null;
  if (!p) return [];
  var reqs = Array.isArray(p.materialRequirements) ? p.materialRequirements : materialRequirementsFor(p);
  var parts = Array.isArray(p.parts) ? p.parts : [];
  var out = [];
  var count = Math.max(reqs.length, parts.length);
  for (var i = 0; i < count; i++) {
    var req = reqs[i] || null;
    var part = parts[i] || null;
    var materialId = (req && req.materialId) || (part && part.materialId) || "";
    if (!materialId) continue;
    var label = (req && req.label) || (part && part.name) || ("Part " + (out.length + 1));
    out.push({
      key: (req && req.id) || (part && part.id) || ("p" + i),
      label: String(label),
      materialId: materialId,
      printPart: part || null,
    });
  }
  alignLineColorParts(line, out);
  return out;
}

function lineTextOnPart(parts, text) {
  var marked = {};
  if (!text) return marked;
  var named = false;
  (parts || []).forEach(function (part) {
    if (/text/i.test(String(part && part.label || ""))) {
      marked[part.key] = true;
      named = true;
    }
  });
  if (!named) (parts || []).forEach(function (part) { marked[part.key] = true; });
  return marked;
}

function lineMaterialShares(line, findProduct, findFilament) {
  var qty = Math.max(1, Math.round(num(line && line.qty, 1)));
  var product = line && line.productId && findProduct ? findProduct(line.productId) : null;
  var timed = lineProductionMinutes(line, product);
  if (!product || !Array.isArray(product.parts) || !product.parts.length) {
    var remembered = Array.isArray(line && line.materialIds) ? line.materialIds.filter(Boolean) : [];
    if (!remembered.length) {
      return [{ id: "", name: "Unlisted material", qty: qty, minutes: timed.minutes }];
    }
    var each = timed.minutes / remembered.length;
    return remembered.map(function (id) {
      var fil = findFilament ? findFilament(id) : null;
      var name = fil && String(fil.name || "").trim() ? String(fil.name).trim() : "Removed material";
      return { id: id, name: name, qty: qty, minutes: each };
    });
  }
  var share = productionPieceShare(product);
  var byId = {};
  product.parts.forEach(function (part) {
    var id = part && typeof part.materialId === "string" && part.materialId ? part.materialId : "";
    var fil = id && findFilament ? findFilament(id) : null;
    var name = fil && String(fil.name || "").trim()
      ? String(fil.name).trim()
      : (id ? "Removed material" : "Unlisted material");
    var key = id || "unlisted";
    var mins = (scaledPrintTime(part, share) + scaledAssemblyTime(part, share)) * qty;
    if (!byId[key]) byId[key] = { id: id, name: name, qty: qty, minutes: 0 };
    byId[key].minutes += mins;
  });
  return Object.keys(byId).map(function (key) { return byId[key]; });
}

function lineColorPieces(line, lineColorPartsFn, findProduct, findFilament) {
  var parts = lineColorPartsFn(line);
  var text = linePrintShown(line);
  var onPart = lineTextOnPart(parts, text);
  var lineQty = Math.max(1, Math.round(num(line && line.qty, 1)));
  var lineId = line && typeof line.id === "string" ? line.id : "";
  function one(part, qty, chosen, wayId) {
    var hex = chosen && chosen.hex ? chosen.hex : "";
    return {
      qty: qty,
      text: onPart[part.key] ? text : "",
      part: part.label || "",
      materialId: part.materialId || "",
      hex: hex,
      name: hex ? (chosen.name || hex) : "",
      printPart: part.printPart || null,
      lineId: lineId,
      wayId: wayId || "",
      /* Inventory reads these two. Neither is part of piecePrintKey, so stored
         completedPrints keys are unchanged. */
      partKey: part.key || "",
      colorId: chosen && typeof chosen.colorId === "string" ? chosen.colorId : "",
    };
  }
  var lone = colorwaySetsFor(line, parts).sets;
  var oneSet = lone.length === 1;
  var ways = lone.filter(function (way) {
    return (oneSet ? lineQty : Math.max(0, Math.round(num(way && way.qty, 0)))) > 0;
  });
  if (ways.length && parts.length) {
    var fromWays = [];
    ways.forEach(function (way) {
      var qty = oneSet ? lineQty : Math.max(0, Math.round(num(way.qty, 0)));
      var wayId = way && typeof way.id === "string" ? way.id : "";
      parts.forEach(function (part) {
        fromWays.push(one(part, qty, findColorwayColor(way, part.key), wayId));
      });
    });
    return fromWays;
  }
  if (parts.length) {
    return parts.map(function (part) {
      return one(part, lineQty, lineColorFor(line, part.key), "");
    });
  }
  return lineMaterialShares(line, findProduct, findFilament).map(function (share) {
    return {
      qty: lineQty,
      text: text,
      part: "",
      materialId: share.id || "",
      hex: "",
      name: "",
      printPart: null,
      lineId: lineId,
      wayId: "",
    };
  });
}

function piecePrintKey(piece) {
  var colorName = piece && piece.hex ? (piece.name || piece.hex) : "";
  return [
    piece && piece.lineId || "",
    piece && piece.wayId || "",
    piece && piece.part || "",
    piece && piece.hex || "",
    colorName,
    piece && piece.materialId || "unlisted",
    piece && piece.text || "",
  ].join("\u001f");
}

/* The pieces Inventory deducts for: the same pieces the Production board ticks,
   each with the print key it ticks under (`key`), the product part it prints
   (`partKey`) and the library color it was picked as (`colorId`). One builder
   serves the board and the stock write, so a ticked key can always find its
   pieces here. The blob's own `lineColorPieces` (the Done and Save paths) must
   give the same keys; tests/inventory-builder-parity.test.mjs pins that. */
export function stockPiecesForLine(line, lineColorPartsFn, findProduct, findFilament) {
  return lineColorPieces(line, lineColorPartsFn, findProduct, findFilament).map(function (piece) {
    return Object.assign({}, piece, { key: piecePrintKey(piece) });
  });
}

function linePrintKeys(line, lineColorPartsFn, findProduct, findFilament) {
  var seen = {};
  var keys = [];
  lineColorPieces(line, lineColorPartsFn, findProduct, findFilament).forEach(function (piece) {
    if (!piece.qty) return;
    var key = piecePrintKey(piece);
    if (seen[key]) return;
    seen[key] = true;
    keys.push(key);
  });
  return keys;
}

function quoteHasPrint(q, key) {
  return !!key && normalizeCompletedPrints(q && q.completedPrints).indexOf(key) >= 0;
}

function partRunMinutes(line, piece, findProduct) {
  var printPart = piece && piece.printPart;
  if (!printPart) return 0;
  var product = line && line.productId && findProduct ? findProduct(line.productId) : null;
  var share = product ? productionPieceShare(product) : 0;
  return (scaledPrintTime(printPart, share) + scaledAssemblyTime(printPart, share)) * piece.qty;
}

function lineRemainingMinutes(q, line, fullMinutes, lineColorPartsFn, findProduct, findFilament) {
  var full = nonNeg(fullMinutes);
  var keys = linePrintKeys(line, lineColorPartsFn, findProduct, findFilament);
  if (!keys.length) return full;
  var doneCount = 0;
  keys.forEach(function (key) {
    if (quoteHasPrint(q, key)) doneCount += 1;
  });
  if (doneCount === 0) return full;
  if (doneCount === keys.length) return 0;
  var open = 0;
  var all = 0;
  lineColorPieces(line, lineColorPartsFn, findProduct, findFilament).forEach(function (piece) {
    if (!piece || !piece.qty) return;
    var m = partRunMinutes(line, piece, findProduct);
    all += m;
    if (!quoteHasPrint(q, piecePrintKey(piece))) open += m;
  });
  if (all > 0) return open;
  return full * (keys.length - doneCount) / keys.length;
}

function productionOrders(state) {
  return (state.quotes || []).filter(function (q) {
    return q && q.deliveryStatus !== "Delivered" && productionIsOpen(q);
  });
}

function productionBoardSource(state, ui) {
  if (ui.prodShowCompleted === false) return productionOrders(state);
  return (state.quotes || []).filter(Boolean);
}

function productionNeed(q, findProduct, lineColorPartsFn, findFilament) {
  var total = 0;
  var estimated = false;
  (q.lines || []).forEach(function (line) {
    var product = line && line.productId && findProduct ? findProduct(line.productId) : null;
    var part = lineProductionMinutes(line, product);
    var remaining = lineRemainingMinutes(q, line, part.minutes, lineColorPartsFn, findProduct, findFilament);
    total += remaining;
    if (part.estimated && remaining > 0) estimated = true;
  });
  return { minutes: total, estimated: estimated };
}

function productionRow(q, load, cap, inputs, today, findProduct, lineColorPartsFn, findFilament) {
  var need = productionNeed(q, findProduct, lineColorPartsFn, findFilament);
  var last = q.deliveryDate ? lastProductionDate(q.deliveryDate, inputs.productionSoonDays) : "";
  var latest = need.minutes > 0
    ? latestStartFor(need.minutes, q.deliveryDate, load || {}, cap, today, last)
    : "";
  return { quote: q, need: need.minutes, estimated: need.estimated, latest: latest };
}

function productionSearchHit(q, term, lineColorPartsFn, findProduct, findFilament) {
  if (String(q.buyer || "").toLowerCase().indexOf(term) >= 0) return true;
  if (String(q.number || "").toLowerCase().indexOf(term) >= 0) return true;
  if (migrateQuoteNumber(q.number).toLowerCase().indexOf(term) >= 0) return true;
  var lines = q.lines || [];
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    if (String(line && line.name || "").toLowerCase().indexOf(term) >= 0) return true;
    if (linePrintShown(line).toLowerCase().indexOf(term) >= 0) return true;
    var pieces = lineColorPieces(line, lineColorPartsFn, findProduct, findFilament);
    for (var p = 0; p < pieces.length; p++) {
      if (String(pieces[p].part || "").toLowerCase().indexOf(term) >= 0) return true;
      if (String(pieces[p].name || "").toLowerCase().indexOf(term) >= 0) return true;
    }
    var shares = lineMaterialShares(line, findProduct, findFilament);
    for (var j = 0; j < shares.length; j++) {
      if (String(shares[j].name || "").toLowerCase().indexOf(term) >= 0) return true;
    }
  }
  return false;
}

function productionVisible(state, ui, opts, view) {
  var term = String(ui.prodSearch || "").trim().toLowerCase();
  var orders = productionOrders(state);
  var load = scheduleMinutesByDate(orders);
  var cap = capacityMinutes(state.inputs || {});
  var today = opts.todayISO || todayFallback();
  var findProduct = opts.findProduct || function () { return null; };
  var findFilament = makeFindFilament(state, opts);
  var lineColorPartsFn = typeof opts.lineColorParts === "function"
    ? opts.lineColorParts
    : function (line) { return defaultLineColorParts(line, findProduct); };
  var rows = productionBoardSource(state, ui).map(function (q) {
    return productionRow(q, load, cap, state.inputs || {}, today, findProduct, lineColorPartsFn, findFilament);
  }).filter(function (row) {
    var scheduled = quoteHasSchedule(row.quote);
    if (view === "waiting" && scheduled) return false;
    if (view === "scheduled" && !scheduled) return false;
    if (!term) return true;
    return productionSearchHit(row.quote, term, lineColorPartsFn, findProduct, findFilament);
  });
  rows.sort(function (a, b) { return compareProduction(a, b, ui.prodSort || "delivery-asc"); });
  return rows;
}

function todayFallback() {
  var d = new Date();
  var m = String(d.getMonth() + 1).padStart(2, "0");
  var day = String(d.getDate()).padStart(2, "0");
  return d.getFullYear() + "-" + m + "-" + day;
}

/* Waiting, scheduled and the next seven days' booked load. Exported so the
   Overview's Production card reads the same figures the board shows. */
export function productionMetrics(state, opts) {
  var all = productionOrders(state);
  var scheduled = all.filter(quoteHasSchedule).length;
  var waiting = all.length - scheduled;
  var cap = capacityMinutes(state.inputs || {});
  var load = scheduleMinutesByDate(all);
  var today = opts.todayISO || todayFallback();
  var total = 0;
  for (var d = 0; d < 7; d++) {
    var day = addDaysIso(today, d);
    total += nonNeg(load[day]);
  }
  var capacity = cap * 7;
  return {
    waiting: waiting,
    scheduled: scheduled,
    loadLabel: hoursShort(total) + "h of " + hoursShort(capacity) + "h",
    loadOk: !(total > capacity),
  };
}

function parseProdSort(ui) {
  var mode = ui.prodSort || "delivery-asc";
  var cut = mode.lastIndexOf("-");
  return {
    sortKey: cut < 0 ? "delivery" : mode.slice(0, cut),
    sortDir: cut < 0 ? "asc" : mode.slice(cut + 1),
  };
}

function buildToolbar(state, ui, view) {
  var sort = parseProdSort(ui);
  var group = ui.prodGroup === "material" || ui.prodGroup === "color" ? ui.prodGroup : "owner";
  var soonRaw = state.inputs && state.inputs.productionSoonDays;
  var soonVal = Number(soonRaw);
  var soonDays = isFinite(soonVal)
    ? Math.min(60, Math.max(0, Math.round(soonVal)))
    : DEFAULT_SOON_DAYS;
  return {
    group: group,
    view: view,
    showCompleted: ui.prodShowCompleted !== false,
    soonDays: soonDays,
    search: String(ui.prodSearch || ""),
    sortKey: sort.sortKey,
    sortDir: sort.sortDir === "desc" ? "desc" : "asc",
  };
}

function buildEmpty(allOrders, rows, view) {
  if (rows.length > 0) return null;
  if (!allOrders.length) return { kind: "none" };
  if (view === "waiting") return { kind: "all-scheduled" };
  return { kind: "no-match" };
}

function formatQuoteDate(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  if (!m) return String(iso || "");
  var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return d.getDate() + " " + months[d.getMonth()] + " " + d.getFullYear();
}

function calendarPayRank(q) {
  var pay = String(q && q.payStatus || "");
  if (pay === "Paid" || pay === "Fully Paid") return 2;
  if (pay === "DP paid") return 1;
  return 0;
}

function calendarPayTone(q) {
  var rank = calendarPayRank(q);
  return rank >= 2 ? "k-paid" : (rank === 1 ? "k-dp" : "k-due");
}

function calendarPayLabel(q) {
  var rank = calendarPayRank(q);
  return rank >= 2 ? "Fully Paid" : (rank === 1 ? "DP paid" : "Pending");
}

function productionBoardFinished(q) {
  return !q || q.deliveryStatus === "Delivered" || !productionIsOpen(q);
}

function productionSplitRows(rows) {
  var open = [];
  var done = [];
  (rows || []).forEach(function (row) {
    if (productionBoardFinished(row && row.quote)) done.push(row);
    else open.push(row);
  });
  return { open: open, done: done };
}

function foldOpen(folds, bucket, key) {
  var map = folds && folds[bucket];
  return !(map && map[key]);
}

function soonDaysOf(inputs) {
  var soonRaw = inputs && inputs.productionSoonDays;
  var soonVal = Number(soonRaw);
  return isFinite(soonVal)
    ? Math.min(60, Math.max(0, Math.round(soonVal)))
    : DEFAULT_SOON_DAYS;
}

function quoteColorLines(line, lineColorPartsFn, findFilament) {
  var parts = lineColorPartsFn(line);
  var sets = colorwaySetsFor(line, parts).sets;
  if (sets.length) {
    var lineQty = Math.max(0, Math.round(num(line && line.qty, 0)));
    return sets.map(function (w) {
      var qty = sets.length === 1 ? lineQty : Math.max(0, Math.round(num(w.qty, 0)));
      if (!qty) return "";
      var text = colorwayColorText(w, parts, findFilament);
      if (!text) return "";
      return text + " ×" + qty;
    }).filter(Boolean);
  }
  var list = Array.isArray(line && line.colors) ? line.colors : [];
  if (!list.length) return [];
  var valid = {};
  parts.forEach(function (p) { valid[p.key] = true; });
  var names = list
    .filter(function (c) { return !c.part || valid[c.part]; })
    .map(function (c) { return liveColorRecord(findFilament, c); })
    .map(function (c) { return String(c.name || c.hex || "").trim(); })
    .filter(Boolean);
  return names.length ? [names.join(", ")] : [];
}

function quoteColorText(line, lineColorPartsFn, findFilament) {
  return quoteColorLines(line, lineColorPartsFn, findFilament).join("\n");
}

function colorwayVisible(way, qtyOverride) {
  var qty = qtyOverride == null
    ? Math.max(0, Math.round(num(way && way.qty, 0)))
    : Math.max(0, Math.round(num(qtyOverride, 0)));
  return qty > 0;
}

function partPrintDone(q, line, part, chosen, way, ctx) {
  if (!q) return false;
  var hex = chosen && chosen.hex ? chosen.hex : "";
  var label = part && part.label || "";
  var wayId = way && typeof way.id === "string" ? way.id : "";
  var pieces = lineColorPieces(line, ctx.lineColorPartsFn, ctx.findProduct, ctx.findFilament).filter(function (p) {
    if (!p || !p.qty) return false;
    if ((p.part || "") !== label || (p.hex || "") !== hex) return false;
    if (wayId) return (p.wayId || "") === wayId;
    return true;
  });
  return pieces.length > 0 && pieces.every(function (p) {
    return quoteHasPrint(q, piecePrintKey(p));
  });
}

function linePrintsDone(q, line, ctx) {
  if (!q) return false;
  var keys = linePrintKeys(line, ctx.lineColorPartsFn, ctx.findProduct, ctx.findFilament);
  return keys.length > 0 && keys.every(function (key) { return quoteHasPrint(q, key); });
}

function lineTextDone(q, line, ctx) {
  if (!q) return false;
  var pieces = lineColorPieces(line, ctx.lineColorPartsFn, ctx.findProduct, ctx.findFilament).filter(function (p) {
    return p.qty && p.text;
  });
  return pieces.length > 0 && pieces.every(function (p) {
    return quoteHasPrint(q, piecePrintKey(p));
  });
}

function colorSetPrintKeys(line, way, color, ctx) {
  var seen = {};
  var keys = [];
  function add(piece) {
    if (!piece || !piece.qty) return;
    var key = piecePrintKey(piece);
    if (seen[key]) return;
    seen[key] = true;
    keys.push(key);
  }
  if (way) {
    var parts = ctx.lineColorPartsFn(line);
    var text = linePrintShown(line);
    var onPart = lineTextOnPart(parts, text);
    var loneSets = colorwaySetsFor(line, parts).sets;
    var qty = loneSets.length === 1
      ? Math.max(0, Math.round(num(line && line.qty, 0)))
      : Math.max(0, Math.round(num(way && way.qty, 0)));
    var lineId = line && typeof line.id === "string" ? line.id : "";
    var wayId = way && typeof way.id === "string" ? way.id : "";
    parts.forEach(function (part) {
      var chosen = findColorwayColor(way, part.key);
      var hex = chosen && chosen.hex ? chosen.hex : "";
      add({
        qty: qty,
        text: onPart[part.key] ? text : "",
        part: part.label || "",
        materialId: part.materialId || "",
        hex: hex,
        name: hex ? (chosen.name || hex) : "",
        lineId: lineId,
        wayId: wayId,
      });
    });
    return keys;
  }
  if (color && color.hex) {
    lineColorPieces(line, ctx.lineColorPartsFn, ctx.findProduct, ctx.findFilament).forEach(function (piece) {
      if ((piece.hex || "") === color.hex) add(piece);
    });
  }
  return keys;
}

function productionColorEntries(q, line, ctx) {
  var parts = ctx.lineColorPartsFn(line);
  var all = colorwaySetsFor(line, parts).sets;
  var oneSet = all.length === 1;
  var lineQty = Math.max(0, Math.round(num(line && line.qty, 0)));
  var ways = all.filter(function (way) {
    return colorwayVisible(way, oneSet ? lineQty : null);
  });
  if (ways.length) {
    return ways.map(function (way) {
      var bits = [];
      var named = 0;
      var namedDone = 0;
      parts.forEach(function (part) {
        /* The live name and hex are for display only; the tick and the print key
           still read the stored record. */
        var stored = findColorwayColor(way, part.key);
        var chosen = liveColorRecord(ctx.findFilament, stored);
        var hex = chosen && chosen.hex ? chosen.hex : "";
        var done = partPrintDone(q, line, part, stored, way, ctx);
        if (!hex) return;
        named += 1;
        if (done) namedDone += 1;
        bits.push({
          hex: hex,
          name: chosen.name || hex,
          partLabel: part.label || "",
          done: done,
        });
      });
      var qty = oneSet ? lineQty : Math.max(0, Math.round(num(way && way.qty, 0)));
      var printKeys = colorSetPrintKeys(line, way, null, ctx);
      var done = printKeys.length > 0
        ? printKeys.every(function (key) { return quoteHasPrint(q, key); })
        : (named > 0 && namedDone === named);
      return { bits: bits, qty: qty, done: done, printKeys: printKeys };
    });
  }
  var valid = {};
  var labelByKey = {};
  parts.forEach(function (part) {
    valid[part.key] = true;
    labelByKey[part.key] = part.label || "";
  });
  return (Array.isArray(line.colors) ? line.colors : []).filter(function (color) {
    return color && color.hex && (!color.part || valid[color.part]);
  }).map(function (color) {
    var shown = liveColorRecord(ctx.findFilament, color);
    var printKeys = colorSetPrintKeys(line, null, color, ctx);
    var done = printKeys.length > 0 && printKeys.every(function (key) {
      return quoteHasPrint(q, key);
    });
    var partLabel = color.part && labelByKey[color.part]
      ? labelByKey[color.part]
      : (parts.length === 1 ? (parts[0].label || "") : "");
    return {
      bits: [{ hex: shown.hex, name: shown.name || "", partLabel: partLabel, done: done }],
      qty: Math.max(1, Math.round(num(line && line.qty, 1))),
      done: done,
      printKeys: printKeys,
    };
  });
}

function buildStatus(q, scope) {
  return {
    kind: "status",
    quoteId: q.id,
    /* A completed order is closed (the server re-imposes it), so its status and
       print boxes are painted disabled rather than accepting a click that
       would be undone. */
    disabled: quoteIsCompleted(q),
    value: productionStatusOf(q),
    options: PRODUCTION_STATUSES.slice(),
    scope: scope || "owner",
  };
}

function buildSetDate(q, printKeys, ctx) {
  if (!q || !printKeys || !printKeys.length) return null;
  var setKey = productionSetKey(printKeys);
  var entry = productionEntryForSet(q, setKey);
  var day = entry && isIsoDate(entry.date) ? entry.date : "";
  var latest = q.deliveryDate ? lastProductionDate(q.deliveryDate, ctx.soonDays) : "";
  var stale = !!(day && q.deliveryDate && !productionDateAllowed(day, q.deliveryDate, ctx.soonDays, q.date));
  /* A completed order is closed, for every role, so its schedule stays as it was
     painted there: the box is shut like the status control. The handler refuses
     the write as well, because a disabled control is not the rule. */
  var closed = quoteIsCompleted(q);
  var why = closed
    ? CLOSED_SCHEDULE_WORDS
    : (!q.deliveryDate ? "Set a delivery date first" : "");
  return {
    kind: "set-date",
    quoteId: q.id,
    printKeys: printKeys.slice(),
    value: day,
    min: q.date || "",
    max: latest || "",
    stale: stale,
    disabled: !q.deliveryDate || closed,
    /* One reason at a time, and the words follow it. An open order with a
       delivery date has nothing to explain, so the box carries no title. */
    title: why,
  };
}

function buildCheck(printKeys, ownerIds, checked, partial, label, disabled) {
  return {
    kind: "check",
    printKeys: (printKeys || []).slice(),
    ownerIds: (ownerIds || []).slice(),
    checked: !!checked,
    partial: !!partial,
    label: label || "",
    disabled: !!disabled,
  };
}

function buildColorsNode(q, line, ctx) {
  if (!quoteColorText(line, ctx.lineColorPartsFn, ctx.findFilament)) return null;
  var entries = productionColorEntries(q, line, ctx);
  if (!entries.length) return null;
  var key = String(q && q.id || "") + ":" + String(line && (line.id || line.name) || "");
  return {
    kind: "colors",
    key: key,
    open: foldOpen(ctx.folds, "colors", key),
    children: entries.map(function (entry) {
      var check = null;
      var setDate = null;
      if (entry.printKeys && entry.printKeys.length) {
        check = buildCheck(entry.printKeys, [q.id], entry.done, false, "Mark color set complete", quoteIsCompleted(q));
        setDate = buildSetDate(q, entry.printKeys, ctx);
      }
      return {
        kind: "color-set",
        done: !!entry.done,
        qty: entry.qty,
        bits: entry.bits || [],
        children: [check, setDate].filter(Boolean),
      };
    }),
  };
}

function buildItemNodes(q, lines, ctx) {
  var list = lines || [];
  if (!list.length) {
    return [{ kind: "empty-items", text: "No items yet — quote this order first" }];
  }
  var anyEstimates = false;
  var nodes = list.map(function (line) {
    var product = line && line.productId ? ctx.findProduct(line.productId) : null;
    var part = lineProductionMinutes(line, product);
    if (part.estimated && part.minutes > 0) anyEstimates = true;
    var colors = buildColorsNode(q, line, ctx);
    return {
      kind: "item",
      name: line.name || "Item",
      qty: Math.max(1, Math.round(num(line.qty, 1))),
      minutesLabel: minutes(part.minutes),
      finished: linePrintsDone(q, line, ctx),
      printText: linePrintShown(line),
      printDone: lineTextDone(q, line, ctx),
      children: colors ? [colors] : [],
    };
  });
  if (anyEstimates) {
    nodes.push({
      kind: "hint",
      text: "Some times come from the saved quote text because the product is gone.",
    });
  }
  return nodes;
}

function buildGroupedLineNodes(q, lines, ctx) {
  var groups = [];
  var byText = {};
  (lines || []).forEach(function (line) {
    var text = linePrintShown(line);
    var key = text || "\u0000" + String(line && line.id || groups.length);
    if (!byText[key]) {
      byText[key] = { text: text, lines: [] };
      groups.push(byText[key]);
    }
    byText[key].lines.push(line);
  });
  return groups.map(function (group) {
    var children = group.lines.map(function (line) {
      return buildColorsNode(q, line, ctx);
    }).filter(Boolean);
    var printDone = !!group.text && group.lines.every(function (line) {
      return lineTextDone(q, line, ctx);
    });
    if (!group.text && !children.length) return null;
    return {
      kind: "line-group",
      printText: group.text || "",
      printDone: printDone,
      children: children,
    };
  }).filter(Boolean);
}

function buildDates(q, ctx) {
  var entries = normalizeProductionEntries(q && q.production);
  var allocated = quoteScheduledMinutes(q);
  var need = productionNeed(q, ctx.findProduct, ctx.lineColorPartsFn, ctx.findFilament).minutes;
  var legacy = entries.filter(function (e) { return e && !e.setKey && isIsoDate(e.date); });
  /* A completed order's schedule is shut for every role, so its old order-level
     row is drawn shut too: the day, the minutes and the remove button. The words
     are the colour-set box's, because it is the same rule. */
  var closed = quoteIsCompleted(q);
  var closedWhy = closed ? CLOSED_SCHEDULE_WORDS : "";
  var hints = [];
  if (!q.deliveryDate) {
    hints.push("Set a delivery date first.");
  } else if (!quoteHasSchedule(q)) {
    hints.push("Not scheduled");
    hints.push("Pick a date on each colour set, or tick a set to stamp today.");
  }
  if (legacy.length) {
    hints.push("Old order-level dates. Clear them after colour sets have their own days.");
  }
  var meter = null;
  if (need > 0) {
    meter = {
      over: allocated > need,
      text: allocated > need
        ? "Over by " + minutes(allocated - need)
        : "Booked " + minutes(allocated) + " of " + minutes(need),
    };
  }
  return {
    hints: hints,
    meter: meter,
    children: legacy.map(function (e) {
      return {
        kind: "legacy-date",
        quoteId: q.id,
        entryId: e.id,
        value: e.date,
        minutes: nonNeg(e.minutes),
        minutesLabel: minutes(nonNeg(e.minutes)),
        disabled: closed,
        title: closedWhy,
      };
    }),
  };
}

function buildLatest(row, ctx) {
  var q = row.quote;
  if (!q.deliveryDate) return { text: "No delivery date" };
  if (row.need <= 0) return { text: "—" };
  if (!row.latest) {
    return {
      text: "Can't finish in time",
      tone: "late",
      tip: "No day before the delivery date has room for this job.",
    };
  }
  var daysLeft = daysBetweenIso(ctx.today, row.latest);
  var tone = latestStartTone(daysLeft, ctx.soonDays);
  if (tone === "today") {
    return {
      text: "Today at the latest",
      tone: "today",
      tip: "Today is the last day to begin and still deliver on time.",
    };
  }
  if (tone === "soon") {
    return {
      text: formatQuoteDate(row.latest),
      tone: "soon",
      tip: "Within " + String(ctx.soonDays) + " day"
        + (Number(ctx.soonDays) === 1 ? "" : "s") + " of the latest start.",
    };
  }
  return { text: formatQuoteDate(row.latest) };
}

function buildOwnerCard(row, ctx) {
  var q = row.quote;
  var dates = buildDates(q, ctx);
  var children = buildItemNodes(q, q.lines, ctx).concat(dates.children);
  return {
    kind: "card",
    quoteId: q.id,
    open: foldOpen(ctx.folds, "card", q.id),
    buyer: q.buyer || "Unnamed customer",
    numberLabel: migrateQuoteNumber(q.number),
    payTone: calendarPayTone(q),
    payLabel: calendarPayLabel(q),
    payStatusTone: statusTone(q.payStatus),
    finished: productionBoardFinished(q),
    deliveryLabel: q.deliveryDate ? formatQuoteDate(q.deliveryDate) : "Not set",
    needLabel: row.need > 0 ? minutes(row.need) : "—",
    latest: buildLatest(row, ctx),
    status: buildStatus(q, "owner"),
    dateHints: dates.hints,
    meter: dates.meter,
    children: children,
  };
}

function buildOwnerNodes(rows, ctx) {
  var ordered = rows.slice().sort(function (a, b) {
    var byPay = calendarPayRank(b.quote) - calendarPayRank(a.quote);
    if (byPay) return byPay;
    return compareProduction(a, b, ctx.ui.prodSort || "delivery-asc");
  });
  return ordered.map(function (row) { return buildOwnerCard(row, ctx); });
}

function buildMaterialNodes(rows, ctx) {
  var groups = {};
  rows.forEach(function (row) {
    var q = row.quote;
    var lines = q.lines || [];
    if (!lines.length) {
      var gid = "unlisted";
      if (!groups[gid]) groups[gid] = { id: "", name: "Unlisted material", qty: 0, minutes: 0, products: {} };
      var empty = groups[gid];
      if (!empty.products.none) empty.products.none = { id: "", name: "No items yet", qty: 0, minutes: 0, owners: {} };
      if (!empty.products.none.owners[q.id]) {
        empty.products.none.owners[q.id] = { quote: q, row: row, qty: 0, minutes: 0, lines: [] };
      }
      return;
    }
    lines.forEach(function (line) {
      lineMaterialShares(line, ctx.findProduct, ctx.findFilament).forEach(function (share) {
        var mid = share.id || "unlisted";
        if (!groups[mid]) groups[mid] = { id: share.id || "", name: share.name, qty: 0, minutes: 0, products: {} };
        var group = groups[mid];
        group.qty += share.qty;
        group.minutes += share.minutes;
        var pname = String(line.name || "Item").trim() || "Item";
        var linked = line.productId ? ctx.findProduct(line.productId) : null;
        if (linked && linked.name) pname = String(linked.name).trim() || pname;
        var pid = line.productId || ("line:" + (line.id || pname));
        if (!group.products[pid]) group.products[pid] = { id: line.productId || "", name: pname, qty: 0, minutes: 0, owners: {} };
        var product = group.products[pid];
        product.qty += share.qty;
        product.minutes += share.minutes;
        if (!product.owners[q.id]) {
          product.owners[q.id] = { quote: q, row: row, qty: 0, minutes: 0, lines: [] };
        }
        var held = product.owners[q.id];
        held.qty += share.qty;
        held.minutes += share.minutes;
        if (!held.lines.some(function (existing) { return existing.id === line.id; })) held.lines.push(line);
      });
    });
  });
  var list = Object.keys(groups).map(function (key) { return groups[key]; });
  list.sort(function (a, b) {
    if (a.name === "Unlisted material") return 1;
    if (b.name === "Unlisted material") return -1;
    if (b.qty !== a.qty) return b.qty - a.qty;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });
  return list.map(function (group) {
    var products = Object.keys(group.products).map(function (key) { return group.products[key]; });
    products.sort(function (a, b) {
      if (b.qty !== a.qty) return b.qty - a.qty;
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    });
    var matKey = String(group.id || group.name || "material");
    var productNodes = products.map(function (product) {
      var owners = Object.keys(product.owners).map(function (id) { return product.owners[id]; });
      owners.sort(function (a, b) {
        var byPay = calendarPayRank(b.quote) - calendarPayRank(a.quote);
        if (byPay) return byPay;
        var byDate = String(a.quote.deliveryDate || "9999").localeCompare(String(b.quote.deliveryDate || "9999"));
        if (byDate) return byDate;
        return String(a.quote.buyer || "").localeCompare(String(b.quote.buyer || ""), undefined, { sensitivity: "base" });
      });
      var productKey = matKey + "\n" + String(product.id || product.name || "product");
      var ownerNodes = owners.map(function (owner) {
        var q = owner.quote;
        var row = owner.row;
        var ownerDone = (owner.lines || []).length > 0 && owner.lines.every(function (line) {
          return linePrintsDone(q, line, ctx);
        });
        var dates = buildDates(q, ctx);
        return {
          kind: "owner",
          quoteId: q.id,
          buyer: q.buyer || "Unnamed customer",
          numberLabel: migrateQuoteNumber(q.number),
          deliveryLabel: q.deliveryDate ? formatQuoteDate(q.deliveryDate) : "",
          payTone: calendarPayTone(q),
          payLabel: calendarPayLabel(q),
          finished: ownerDone,
          piecesLabel: "× " + owner.qty,
          needLabel: row && row.need > 0 ? minutes(row.need) : "—",
          latest: row ? buildLatest(row, ctx) : { text: "—" },
          status: buildStatus(q, "mat-" + String(product.id || "x")),
          dateHints: dates.hints,
          meter: dates.meter,
          children: buildGroupedLineNodes(q, owner.lines, ctx).concat(dates.children),
        };
      });
      return {
        kind: "product-panel",
        key: productKey,
        open: foldOpen(ctx.folds, "product", productKey),
        productId: product.id || "",
        title: product.name,
        qty: product.qty,
        orderCount: owners.length,
        minutesLabel: product.minutes > 0 ? minutes(product.minutes) : "",
        children: ownerNodes,
      };
    });
    return {
      kind: "mat-panel",
      key: matKey,
      open: foldOpen(ctx.folds, "mat", matKey),
      materialId: group.id || "",
      title: group.name,
      qty: group.qty,
      qtyLabel: group.qty === 1 ? "1 piece" : group.qty + " pieces",
      productCount: products.length,
      minutesLabel: group.minutes > 0 ? minutes(group.minutes) : "time unknown",
      children: productNodes,
    };
  });
}

function buildColorNodes(rows, ctx) {
  var products = {};
  function materialNameFor(mid, share) {
    if (share && share.name) return share.name;
    if (!mid || mid === "unlisted") return "Unlisted material";
    var fil = ctx.findFilament(mid);
    return fil && String(fil.name || "").trim() ? String(fil.name).trim() : "Removed material";
  }
  function productLabel(line) {
    var linked = line && line.productId ? ctx.findProduct(line.productId) : null;
    var name = linked && String(linked.name || "").trim()
      ? String(linked.name).trim()
      : String(line && line.name || "").trim();
    return name || "Unlisted product";
  }
  rows.forEach(function (row) {
    var q = row.quote;
    (q.lines || []).forEach(function (line) {
      var pname = productLabel(line);
      var pid = line.productId || ("line:" + (line.id || pname));
      if (!products[pid]) {
        products[pid] = { id: line.productId || "", name: pname, qty: 0, minutes: 0, colors: {} };
      }
      var product = products[pid];
      var shareById = {};
      lineMaterialShares(line, ctx.findProduct, ctx.findFilament).forEach(function (share) {
        shareById[share.id || "unlisted"] = share;
      });
      lineColorPieces(line, ctx.lineColorPartsFn, ctx.findProduct, ctx.findFilament).forEach(function (piece) {
        if (!piece.qty) return;
        var mid = piece.materialId || "unlisted";
        var share = shareById[mid] || null;
        var storedName = piece.hex ? (piece.name || piece.hex) : "";
        /* The panel names the colour the library holds now; the grouping key keeps
           the stored name, and the tick below keeps the stored piece. */
        var livePiece = liveColorRecord(ctx.findFilament, piece);
        var colorName = piece.hex ? (livePiece.name || livePiece.hex) : "";
        var colorKey = (piece.hex || "") + "\t" + storedName + "\n" + mid;
        if (!product.colors[colorKey]) {
          product.colors[colorKey] = {
            key: colorKey,
            hex: livePiece.hex || "",
            name: colorName,
            material: materialNameFor(mid, share),
            materialId: mid === "unlisted" ? "" : mid,
            qty: 0,
            minutes: 0,
            runs: {},
          };
        }
        var panel = product.colors[colorKey];
        var sig = (piece.part || "") + "\n" + (piece.text || "");
        if (!panel.runs[sig]) {
          panel.runs[sig] = { part: piece.part || "", text: piece.text || "", qty: 0, owners: {} };
        }
        var run = panel.runs[sig];
        var printKey = piecePrintKey(piece);
        var runMins = partRunMinutes(line, piece, ctx.findProduct);
        run.qty += piece.qty;
        panel.qty += piece.qty;
        panel.minutes += runMins;
        product.qty += piece.qty;
        product.minutes += runMins;
        if (!run.owners[q.id]) run.owners[q.id] = { quote: q, qty: 0, printKeys: [] };
        run.owners[q.id].qty += piece.qty;
        if (run.owners[q.id].printKeys.indexOf(printKey) < 0) {
          run.owners[q.id].printKeys.push(printKey);
        }
      });
    });
  });
  var list = Object.keys(products).map(function (key) { return products[key]; });
  list.sort(function (a, b) {
    if (a.name === "Unlisted product") return 1;
    if (b.name === "Unlisted product") return -1;
    if (b.qty !== a.qty) return b.qty - a.qty;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });
  return list.map(function (product) {
    var colors = Object.keys(product.colors).map(function (key) { return product.colors[key]; });
    colors.sort(function (a, b) {
      if (!a.hex && b.hex) return 1;
      if (a.hex && !b.hex) return -1;
      if (b.qty !== a.qty) return b.qty - a.qty;
      var byName = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
      if (byName) return byName;
      return a.material.localeCompare(b.material, undefined, { sensitivity: "base" });
    });
    var colorPanels = colors.map(function (panel) {
      var runs = Object.keys(panel.runs).map(function (key) { return panel.runs[key]; });
      runs.sort(function (a, b) {
        if (b.qty !== a.qty) return b.qty - a.qty;
        var ap = a.part || "";
        var bp = b.part || "";
        if (!ap && bp) return 1;
        if (ap && !bp) return -1;
        var byPart = ap.localeCompare(bp, undefined, { sensitivity: "base" });
        if (byPart) return byPart;
        return String(a.text || "").localeCompare(String(b.text || ""), undefined, { sensitivity: "base" });
      });
      var panelDone = runs.length > 0;
      var runNodes = runs.map(function (run) {
        var owners = Object.keys(run.owners).map(function (id) { return run.owners[id]; });
        owners.sort(function (a, b) {
          if (b.qty !== a.qty) return b.qty - a.qty;
          return String(a.quote.buyer || "").localeCompare(String(b.quote.buyer || ""), undefined, { sensitivity: "base" });
        });
        var doneOwners = 0;
        var runKeys = [];
        var ownerMeta = owners.map(function (owner) {
          var keys = owner.printKeys || [];
          keys.forEach(function (key) {
            if (runKeys.indexOf(key) < 0) runKeys.push(key);
          });
          var ownerDone = keys.length > 0 && keys.every(function (key) {
            return quoteHasPrint(owner.quote, key);
          });
          if (ownerDone) doneOwners += 1;
          return {
            quoteId: owner.quote.id,
            buyer: owner.quote.buyer || "Unnamed customer",
            qty: owner.qty,
            done: ownerDone,
          };
        });
        var finished = owners.length > 0 && doneOwners === owners.length;
        var partial = doneOwners > 0 && !finished;
        if (!finished) panelDone = false;
        var label = run.part || (run.text ? "Text" : "Piece");
        var ownerIds = owners.map(function (owner) { return owner.quote.id; });
        return {
          kind: "color-run",
          done: finished,
          part: run.part || "",
          text: run.text || "",
          qty: run.qty,
          owners: ownerMeta,
          children: [
            /* Disabled only when every owner is closed: a run that mixes a completed
               order with open ones still ticks the open ones. */
            buildCheck(runKeys, ownerIds, finished, partial, "Mark " + label + " print complete",
              owners.length > 0 && owners.every(function (owner) { return quoteIsCompleted(owner.quote); })),
          ],
        };
      });
      var panelKey = String(product.id || product.name) + "\n" + panel.key;
      var grams = onHandFor(ctx.onHand, panel.materialId, panel.hex);
      return {
        kind: "color-panel",
        key: panelKey,
        open: foldOpen(ctx.folds, "colorPanel", panelKey),
        title: panel.name || "No color",
        hex: panel.hex || "",
        material: panel.material,
        onHandGrams: grams,
        /* Beside the colour name: the grams themselves, and the Low/Out pill only
           when the shelf is at or under the shop's limit. An untracked colour has
           neither — it is a skip (G2), not an empty shelf. */
        gramLabel: grams == null ? "" : Math.round(grams) + " g",
        lowStock: lowStockOf(grams, ctx.warnGrams),
        qty: panel.qty,
        qtyLabel: panel.qty === 1 ? "1 piece" : panel.qty + " pieces",
        runCount: runs.length,
        minutesLabel: panel.minutes > 0 ? minutes(panel.minutes) : "time unknown",
        done: panelDone,
        children: runNodes,
      };
    });
    var productKey = String(product.id || product.name || "product");
    return {
      kind: "color-product",
      key: productKey,
      open: foldOpen(ctx.folds, "colorProduct", productKey),
      productId: product.id || "",
      title: product.name,
      qty: product.qty,
      qtyLabel: product.qty === 1 ? "1 piece" : product.qty + " pieces",
      colorCount: colors.length,
      minutesLabel: product.minutes > 0 ? minutes(product.minutes) : "time unknown",
      children: colorPanels,
    };
  });
}

function buildGroupNodes(rows, group, ctx) {
  if (!(rows || []).length) return [];
  if (group === "material") return buildMaterialNodes(rows, ctx);
  if (group === "color") return buildColorNodes(rows, ctx);
  return buildOwnerNodes(rows, ctx);
}

function buildBoard(rows, group, ctx) {
  if (!(rows || []).length) return null;
  var parts = productionSplitRows(rows);
  return {
    group: group,
    open: buildGroupNodes(parts.open, group, ctx),
    done: buildGroupNodes(parts.done, group, ctx),
  };
}

/* The shop-wide Low limit, guarded the way the ledger guards it: a whole number of
   grams, at least 1. Anything else falls back to the default rather than turning
   every colour Low or none of them. */
function warnGramsOf(state) {
  var n = state && state.inventory && state.inventory.warnGrams;
  return typeof n === "number" && isFinite(n) && Math.floor(n) === n && n >= 1
    ? n
    : DEFAULT_WARN_GRAMS;
}

/* The pill beside a colour name: nothing while the shelf is comfortable, and the
   same words and tone Inventory uses when it is not. */
function lowStockOf(grams, warnGrams) {
  if (grams == null) return null;
  var s = inventoryStatus(grams, warnGrams);
  return s.tone === "on" ? null : { label: s.label, tone: s.tone };
}

function makeBoardCtx(state, ui, opts) {
  var findProduct = opts.findProduct || function () { return null; };
  var findFilament = makeFindFilament(state, opts);
  var lineColorPartsFn = typeof opts.lineColorParts === "function"
    ? opts.lineColorParts
    : function (line) { return defaultLineColorParts(line, findProduct); };
  var inputs = state.inputs || {};
  return {
    state: state,
    ui: ui,
    opts: opts,
    folds: opts.folds || {},
    findProduct: findProduct,
    findFilament: findFilament,
    lineColorPartsFn: lineColorPartsFn,
    today: opts.todayISO || todayFallback(),
    soonDays: soonDaysOf(inputs),
    inputs: inputs,
    warnGrams: warnGramsOf(state),
  };
}

/**
 * Pure Production panel snapshot (no DOM). Board trees are descriptors only.
 */
/* On-hand weight carried with the board, keyed by material and hex, so a reader
   can ask what a tick would leave without touching the ledger. One entry per
   tracked spool colour; a colour the shelf has never seen is simply absent. */
function stockOnHand(inventory) {
  var out = {};
  trackedInventoryRows(inventory).forEach(function (row) {
    if (!row || !row.materialId || !row.hex) return;
    var key = row.materialId + "\u001f" + String(row.hex).toLowerCase();
    out[key] = (out[key] || 0) + Number(row.onHandGrams || 0);
  });
  return out;
}

/* The figure a colour panel asks its own shelf for: the same material+hex pair
   `stockOnHand` holds. A colour the ledger has never tracked returns null, which is
   not 0 — a tracked shelf that is empty is a real zero, an untracked colour is a
   skip and has no figure to show. */
function onHandFor(stock, materialId, hex) {
  if (!stock || !materialId || !hex) return null;
  var key = materialId + "\u001f" + String(hex).toLowerCase();
  return Object.prototype.hasOwnProperty.call(stock, key) ? stock[key] : null;
}

export function productionView(state, ui, opts) {
  opts = opts || {};
  state = state || { quotes: [], inputs: {} };
  ui = ui || {};
  var view = normalizeProdView(ui);
  var all = productionOrders(state);
  var rows = productionVisible(state, ui, opts, view);
  var toolbar = buildToolbar(state, ui, view);
  var onHand = stockOnHand(state.inventory);
  var ctx = makeBoardCtx(state, ui, opts);
  ctx.onHand = onHand;

  return {
    metrics: productionMetrics(state, opts),
    /* The limit travels with the board so a reader can judge a colour without
       reloading the shop inputs. */
    stock: { onHand: onHand, warnGrams: ctx.warnGrams },
    toolbar: toolbar,
    empty: buildEmpty(all, rows, view),
    focusQuoteId: opts.focusQuoteId == null || opts.focusQuoteId === "" ? null : String(opts.focusQuoteId),
    board: buildBoard(rows, toolbar.group, ctx),
  };
}
