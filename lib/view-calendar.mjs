/* Display snapshot for the Calendar tab. DnD / modal writers stay in the blob. */
import { minutes } from "./dom.mjs";
import {
  lineProductLabel,
  liveColorRecord,
  migrateQuoteNumber,
  nonNeg,
  productionStatusOf,
  quoteNumberOf,
  scheduleMinutesByDate,
} from "./shop-model.mjs";

var CAL_MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
var CAL_DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function quoteNumberRank(record) {
  return quoteNumberOf(record);
}

function isCompleted(q) {
  return !!(q && (q.deliveryStatus === "Delivered" || q.orderStatus === "Completed"));
}

function calendarBuyerLabel(q) {
  var name = String(q && q.buyer || "").trim();
  return name || "Unnamed customer";
}

function calendarIso(year, month, day) {
  return year + "-" + String(month + 1).padStart(2, "0") + "-" + String(day).padStart(2, "0");
}

function calendarPayRank(q) {
  var pay = String(q && q.payStatus || "");
  if (pay === "Paid" || pay === "Fully Paid") return 2;
  if (pay === "DP paid") return 1;
  return 0;
}

function calendarPayClass(q) {
  var rank = calendarPayRank(q);
  return rank >= 2 ? "k-paid" : (rank === 1 ? "k-dp" : "k-due");
}

function calendarPayLabel(q) {
  var rank = calendarPayRank(q);
  return rank >= 2 ? "Fully Paid" : (rank === 1 ? "DP paid" : "Pending");
}

function calendarCompare(a, b) {
  var byPay = calendarPayRank(b) - calendarPayRank(a);
  if (byPay) return byPay;
  var byName = calendarBuyerLabel(a).localeCompare(calendarBuyerLabel(b), undefined, { sensitivity: "base" });
  if (byName) return byName;
  return quoteNumberRank(a) - quoteNumberRank(b);
}

/* The chip's own track decides when it is done: a delivery chip is finished by
   Delivered, a gear chip only by production Done. A delivered order with a
   reprint still open must not strike its production days through (spec §10: the
   shop can deliver while a piece is still on the printer). */
function calendarChipDone(q, kind) {
  if (!q) return false;
  if (kind === "production") return productionStatusOf(q) === "Done";
  return q.deliveryStatus === "Delivered" || isCompleted(q);
}

function formatQuoteDate(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  var parts = iso.split("-");
  var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var mi = Number(parts[1]) - 1;
  return months[mi] + " " + Number(parts[2]) + ", " + parts[0];
}

function calendarDayProduction(quotes, iso) {
  return (quotes || []).filter(function (q) {
    return q && (q.production || []).some(function (e) { return e && e.date === iso; });
  }).sort(function (a, b) {
    var aDone = calendarChipDone(a, "production") ? 1 : 0;
    var bDone = calendarChipDone(b, "production") ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    return calendarCompare(a, b);
  });
}

function calendarDayQuotes(quotes, iso) {
  return (quotes || []).filter(function (q) { return q && q.deliveryDate === iso; }).sort(function (a, b) {
    var aDone = calendarChipDone(a, "delivery") ? 1 : 0;
    var bDone = calendarChipDone(b, "delivery") ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    return calendarCompare(a, b);
  });
}

function calendarProductionMinutes(q, iso) {
  var total = 0;
  (q.production || []).forEach(function (e) {
    if (e && e.date === iso) total += nonNeg(e.minutes);
  });
  return total;
}

/* Same composite key as the blob / production peel — setKey entries match this. */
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

function calendarProductionSetLabel(q, setKey, lineColorPiecesFn, findProduct, findFilament) {
  var want = {};
  String(setKey || "").split("\u001e").forEach(function (k) { if (k) want[k] = true; });
  if (!Object.keys(want).length) return "";
  var piecesFor = typeof lineColorPiecesFn === "function" ? lineColorPiecesFn : function () { return []; };
  var parts = [];
  (q && q.lines || []).forEach(function (line) {
    var colors = [];
    piecesFor(line).forEach(function (piece) {
      if (!piece || !want[piecePrintKey(piece)]) return;
      /* The live name for the colour this piece points at; the key above is
         still built from the stored copy. */
      var shown = liveColorRecord(findFilament, piece);
      var name = String(shown.name || shown.hex || piece.part || "").trim();
      if (name && colors.indexOf(name) < 0) colors.push(name);
    });
    if (!colors.length) return;
    /* The catalog is the name of record, so a rename shows here without the
       quote being saved again. */
    var item = lineProductLabel(line, findProduct) || "Item";
    parts.push(item + " · " + colors.join(" + "));
  });
  return parts.join("; ");
}

function calendarProductionItemsOnDate(q, iso, lineColorPiecesFn, findProduct, findFilament) {
  var labels = [];
  (q && q.production || []).forEach(function (e) {
    if (!e || e.date !== iso) return;
    if (e.setKey) {
      var label = calendarProductionSetLabel(q, e.setKey, lineColorPiecesFn, findProduct, findFilament);
      if (label && labels.indexOf(label) < 0) labels.push(label);
      return;
    }
    var legacy = "Order schedule";
    if (labels.indexOf(legacy) < 0) labels.push(legacy);
  });
  return labels;
}

function calendarEventLabel(q, dayQuotes) {
  var name = calendarBuyerLabel(q);
  var same = 0;
  dayQuotes.forEach(function (other) {
    if (calendarBuyerLabel(other) === name) same += 1;
  });
  return same > 1 ? name + " · " + migrateQuoteNumber(q.number) : name;
}

function capacityMinutes(inputs) {
  var hours = Math.max(0.5, Number(inputs && inputs.capacityHoursPerDay) || 8);
  return Math.round(hours * 60);
}

function eventChip(q, kind, iso, text, title) {
  var rank = calendarPayRank(q);
  var finished = calendarChipDone(q, kind);
  return {
    quoteId: q.id,
    kind: kind,
    dateIso: iso,
    label: text,
    title: title,
    payClass: calendarPayClass(q),
    payMark: rank >= 2 ? "✓" : (rank === 1 ? "½" : ""),
    done: finished,
    completed: isCompleted(q),
    draggable: !isCompleted(q),
    peekLabel: "Peek at " + calendarBuyerLabel(q),
  };
}

/**
 * @param {object} state
 * @param {object} [opts]
 * @param {number} [opts.year]
 * @param {number} [opts.month] 0-based
 * @param {string} [opts.todayIso]
 * @param {boolean} [opts.dragActive] blob-owned; React must not paint is-dragging from this
 * @param {function} [opts.lineColorPieces] blob `lineColorPieces(line)` — required for setKey tooltips
 * @param {function} [opts.findProduct] blob `findProduct(id)` — live catalog name for a set tooltip
 */
export function calendarView(state, opts) {
  var options = opts || {};
  var now = new Date();
  var year = options.year != null ? Number(options.year) : now.getFullYear();
  var month = options.month != null ? Number(options.month) : now.getMonth();
  if (!isFinite(year)) year = now.getFullYear();
  if (!isFinite(month) || month < 0 || month > 11) month = now.getMonth();
  var todayIso = options.todayIso || calendarIso(now.getFullYear(), now.getMonth(), now.getDate());
  var quotes = Array.isArray(state && state.quotes) ? state.quotes : [];
  var cap = capacityMinutes((state && state.inputs) || {});
  var load = scheduleMinutesByDate(quotes);
  var titleLabel = CAL_MONTHS[month] + " " + year;
  var firstDow = new Date(year, month, 1).getDay();
  var daysInMonth = new Date(year, month + 1, 0).getDate();
  var cells = Math.ceil((firstDow + daysInMonth) / 7) * 7;
  var gridStart = new Date(year, month, 1 - firstDow);
  var days = [];
  var lineColorPiecesFn = options.lineColorPieces;
  var findProductFn = options.findProduct;
  var findFilamentFn = options.findFilament;

  for (var i = 0; i < cells; i++) {
    var cell = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
    var inMonth = cell.getMonth() === month;
    var iso = calendarIso(cell.getFullYear(), cell.getMonth(), cell.getDate());
    var deliveryQuotes = calendarDayQuotes(quotes, iso);
    var made = calendarDayProduction(quotes, iso);
    var booked = nonNeg(load[iso]);
    var isOver = booked > 0 && iso >= todayIso && booked > cap;
    var events = [];
    made.forEach(function (q) {
      var items = calendarProductionItemsOnDate(q, iso, lineColorPiecesFn, findProductFn, findFilamentFn);
      events.push(eventChip(
        q,
        "production",
        iso,
        calendarBuyerLabel(q),
        "Production for " + calendarBuyerLabel(q)
          + " · " + minutes(calendarProductionMinutes(q, iso))
          + " · " + calendarPayLabel(q)
          + (items.length ? "\n" + items.join("\n") : "")
          + "\nDrag to another day",
      ));
    });
    deliveryQuotes.forEach(function (q) {
      var text = calendarEventLabel(q, deliveryQuotes);
      events.push(eventChip(
        q,
        "delivery",
        iso,
        text,
        text + " · " + formatQuoteDate(iso) + " · " + calendarPayLabel(q) + " · drag to another day",
      ));
    });
    days.push({
      iso: iso,
      dayNum: cell.getDate(),
      inMonth: inMonth,
      isToday: iso === todayIso,
      isOver: isOver,
      loadLabel: booked > 0 ? minutes(booked) + " / " + minutes(cap) : null,
      loadOver: isOver,
      events: events,
    });
  }

  return {
    intro:
      "Each saved quotation appears on its delivery date, and its production on the days booked for it. Use the eye to see a customer's details. Drag a chip to another day to reschedule. Production cannot move before the quote date or past the heads-up window, and a delivery cannot move before its production.",
    titleLabel: titleLabel,
    year: year,
    month: month,
    todayIso: todayIso,
    capacityMinutes: cap,
    dragActive: !!options.dragActive,
    dow: CAL_DOW.slice(),
    days: days,
  };
}
