/* Quote record shape: rebuild every stored quote / line from an explicit key
   list so unnamed keys cannot survive a load-and-save. Pure — call sites pass
   `uid` (and an optional calendar day for missing quote dates).

   Print-text row shape lives in quote-print.mjs; do not re-export those names
   here (exact-name auto-import collision). */

import { money, nf } from "./dom.mjs";
import {
  num,
  nonNeg,
  normalizeHex,
  normalizeColorways,
  clampLineDiscount,
  clampLineDiscountAmount,
  lineDiscountMode,
  lineDiscountScope,
  migrateQuoteNumber,
  specialRequestRows,
  normalizeQuotePayments,
  normalizeProductionEntries,
  normalizeProductionStatus,
  normalizeStatusDates,
} from "./shop-model.mjs";
import { normalizeCompletedPrints, normalizePrintStamps } from "./domain-production-prints.mjs";
import { quoteSocialList } from "./quotation-social.mjs";
import { normalizePrintTexts } from "./quote-print.mjs";
import { ORDER_STATUSES, PAY_STATUSES, DELIVERY_STATUSES } from "./presentation-state.mjs";

var DELIVERY_MODES = ["Courier", "Grab", "Lalamove"];

export function todayISO(d) {
  var day = d instanceof Date ? d : new Date();
  var m = String(day.getMonth() + 1).padStart(2, "0");
  var dd = String(day.getDate()).padStart(2, "0");
  return day.getFullYear() + "-" + m + "-" + dd;
}

export function normalizeCostSnapshot(raw) {
  if (!raw || typeof raw !== "object") return undefined;
  var productId = typeof raw.productId === "string" ? raw.productId : "";
  if (!productId) return undefined;
  var totalLoss = raw.totalLoss === true;
  var unit = num(raw.unitCost, NaN);
  if (!totalLoss && (!isFinite(unit) || unit < 0)) return undefined;
  var at = typeof raw.at === "string" && raw.at ? raw.at : "";
  if (!at) return undefined;
  var snap = {
    productId: productId,
    unitCost: totalLoss ? null : unit,
    totalLoss: totalLoss,
    at: at,
  };
  /* Only a total-loss line reads this. Writing it on every line would put a
     field back that a normal capture deliberately leaves out. */
  if (totalLoss) snap.batchCost = Math.max(0, num(raw.batchCost, 0));
  /* Which rates produced this figure. Round-tripped or the tooltip loses its
     explanation on the very next save. */
  var basis = normalizeCostBasis(raw.basis);
  if (basis) snap.basis = basis;
  /* Filled in after the fact rather than recorded while the work was done.
     Round-tripped for the same reason, and more important: without it an
     estimate would come back looking like a recorded fact. */
  if (raw.estimated === true) snap.estimated = true;
  return snap;
}

export function normalizeCostBasis(raw) {
  if (!raw || typeof raw !== "object") return undefined;
  var out = {};
  var kwh = num(raw.kwh, NaN);
  if (isFinite(kwh) && kwh > 0) out.kwh = Math.round(kwh * 100) / 100;
  var perHour = num(raw.perHour, NaN);
  if (isFinite(perHour)) out.perHour = Math.round(perHour * 100) / 100;
  var waste = num(raw.wastePct, NaN);
  if (isFinite(waste) && waste !== 0) out.wastePct = Math.round(waste * 10) / 10;
  if (raw.perGram && typeof raw.perGram === "object") {
    var grams = {};
    Object.keys(raw.perGram).forEach(function (id) {
      var g = num(raw.perGram[id], NaN);
      if (typeof id === "string" && id && isFinite(g) && g > 0) grams[id] = g;
    });
    if (Object.keys(grams).length) out.perGram = grams;
  }
  return Object.keys(out).length ? out : undefined;
}

export function normalizeCostHistory(raw) {
  if (!Array.isArray(raw)) return [];
  var out = [];
  raw.forEach(function (row) {
    var snap = normalizeCostSnapshot(row);
    if (snap) out.push(snap);
  });
  return out;
}

/* Only the four numbers matter, and only when they describe a real refusal.
   Anything malformed is dropped rather than trusted, so a corrupt record cannot
   make the panel claim a number was refused when it was not. */
export function normalizeQtyOverflow(raw) {
  if (!raw || typeof raw !== "object") return undefined;
  var wanted = Math.round(num(raw.wanted, 0));
  var allowed = Math.round(num(raw.allowed, 0));
  var total = Math.round(num(raw.total, 0));
  if (!(wanted > allowed) || !(total > 0)) return undefined;
  return {
    wayId: typeof raw.wayId === "string" ? raw.wayId : "",
    wanted: wanted,
    allowed: Math.max(0, allowed),
    total: total,
  };
}

export function normalizeLineColors(raw) {
  if (!Array.isArray(raw)) return [];
  var out = [];
  raw.forEach(function (c) {
    if (!c || typeof c !== "object") return;
    var hex = normalizeHex(c.hex);
    if (!hex) return;
    var name = typeof c.name === "string" && c.name.trim() ? c.name.trim() : hex;
    out.push({
      part: typeof c.part === "string" ? c.part : "",
      materialId: typeof c.materialId === "string" ? c.materialId : "",
      colorId: typeof c.colorId === "string" ? c.colorId : "",
      name: name,
      hex: hex,
    });
  });
  return out;
}

export function normalizeQuoteLine(l, uid) {
  if (!l || typeof l !== "object") return null;
  return {
    id: typeof l.id === "string" && l.id ? l.id : uid("l"),
    productId: typeof l.productId === "string" ? l.productId : "",
    /* The spools this line was quoted against. The name can change; the id is
       how a later screen knows two lines are the same material. */
    materialIds: Array.isArray(l.materialIds)
      ? l.materialIds.filter(function (id) {
          return typeof id === "string" && id;
        })
      : [],
    name: typeof l.name === "string" && l.name.trim() ? l.name : "Item",
    qty: Math.max(1, Math.round(num(l.qty, 1))),
    unitPrice: Math.max(0, num(l.unitPrice, 0)),
    /* What the discount is measured in: a percent of the price, or a peso
       amount. A peso amount is per piece unless discountScope says the whole
       quantity. */
    discountMode: l.discountMode === "amount" ? "amount" : "pct",
    discountScope: l.discountScope === "total" ? "total" : "piece",
    discountPct: clampLineDiscount(l.discountPct),
    discountAmount: clampLineDiscountAmount(l.discountAmount),
    production: typeof l.production === "string" ? l.production : "",
    /* Which colour the buyer wants, one entry per part of the product. The
       name and hex are copied into the quote rather than joined back to the
       palette, so renaming or deleting a colour later cannot change what an
       order already recorded. */
    colors: normalizeLineColors(l.colors),
    /* A line split into several colour combinations keeps them here, each
       with its own quantity. The same copy-in rule applies, so the order
       records the colours as they were when it was quoted. */
    colorways: normalizeColorways(l.colorways),
    /* Set when every colour set was removed on purpose. A multi-part line shows
       one empty set by default, so without this the removal would be undone by
       the next render. Only stored when true, so ordinary lines stay lean. */
    colorsCleared: l.colorsCleared === true,
    /* Per-part print words. Prefer this over the legacy single printText. */
    printTexts: normalizePrintTexts(l.printTexts),
    /* Legacy single string. Kept for migration when printTexts is empty. */
    printText: typeof l.printText === "string" ? l.printText : undefined,
    /* Buyer note for this product line only. */
    notes: typeof l.notes === "string" ? l.notes : "",
    /* What this line cost to make when it was first saved. Optional: a line
       recorded before snapshots existed has none and is costed at today's
       rates, which the Customers tab says out loud. Round-tripping it here is
       what keeps it — this function rebuilds the line from a fixed key list,
       so anything missing from it is dropped on the next save. */
    costSnapshot: normalizeCostSnapshot(l.costSnapshot),
    /* What this line used to cost, newest first. Read-only: it records changes
       made by Recalculate costs and never decides what the line costs now. */
    costHistory: normalizeCostHistory(l.costHistory),
    /* A quantity the shop asked for and the line could not give, kept so the
       allocation line can explain the refusal after the re-render that follows
       it. Cleared as soon as a value that fits is entered. */
    qtyOverflow: normalizeQtyOverflow(l.qtyOverflow),
  };
}

export function normalizeQuote(q, uid, today) {
  if (!q || typeof q !== "object") return null;
  var day = typeof today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : todayISO();
  var socials = quoteSocialList(q);
  /* Rush fee used to sit on each line. Lift any leftover line amounts onto
     the quote once, then drop them from the lines so a later normalize cannot
     add them again. */
  var rawLines = Array.isArray(q.lines) ? q.lines : [];
  var legacyRush = 0;
  rawLines.forEach(function (l) {
    if (l && typeof l === "object") legacyRush += Math.max(0, num(l.rushFee, 0));
  });
  var out = {
    id: typeof q.id === "string" && q.id ? q.id : uid("q"),
    /* A blank number stays blank. Inventing KM00001 here is what let a new
       test quote collide with a real code and then steal KT00001. */
    number: (function () {
      var raw = String(q.number == null ? "" : q.number).trim();
      if (!raw || raw === "0" || raw === "00000" || raw === "KM00000" || raw === "KT00000") return "";
      return migrateQuoteNumber(raw);
    })(),
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(q.date || "")) ? q.date : day,
    deliveryDate: /^\d{4}-\d{2}-\d{2}$/.test(String(q.deliveryDate || "")) ? q.deliveryDate : "",
    buyer: typeof q.buyer === "string" ? q.buyer : "",
    /* Chosen in the Buyer card, never derived from the name or the phone.
       This whitelist entry has to exist before anything writes the field:
       the list below is the whole stored shape, so an unnamed key is dropped
       on the next open-and-save. "" is every quote saved without a pick. */
    customerId: typeof q.customerId === "string" ? q.customerId.trim() : "",
    /* Kept as typed. The field that types it reads `lib/contact-digits.mjs`, so
       a saved contact is digits by the time it lands here. */
    contact: typeof q.contact === "string" ? q.contact : "",
    address: typeof q.address === "string" ? q.address : "",
    socials: socials,
    socialHandle: socials[0] ? socials[0].handle : "",
    /* A mode nobody offers any more is dropped, so a stale stored value can
       never show as a selection the dropdown does not contain. */
    deliveryMode: DELIVERY_MODES.indexOf(q.deliveryMode) >= 0 ? q.deliveryMode : "",
    notes: typeof q.notes === "string" ? q.notes : "",
    showNumber: q.showNumber === false ? false : true,
    showProduction: q.showProduction === true,
    showDiscount: q.showDiscount === true,
    /* The buyer only sees colours or printed words when the shop asks for
       them, so each default is off and an absent key reads as off. */
    showColors: q.showColors === true,
    showPrint: q.showPrint === true,
    /* Special request shows on the buyer image unless the shop turns it off.
       An absent key means shown, same as the quote number. */
    showSpecialRequest: q.showSpecialRequest === false ? false : true,
    /* Buyer notes stay off the image until the shop turns them on. */
    showNotes: q.showNotes === true,
    /* Amount-paid history on the buyer image; on unless the shop turns it off. */
    showPayments: q.showPayments !== false,
    /* order/payment/delivery tracking, stored with the record.
       "Sent to buyer" is the previous name of "Quote Sent". */
    orderStatus: (function (order) {
      if (order === "Sent to buyer") order = "Quote Sent";
      return ORDER_STATUSES.indexOf(order) >= 0 ? order : ORDER_STATUSES[0];
    })(q.orderStatus),
    /* "Paid" is the previous name of "Fully Paid" */
    payStatus: (function (pay) {
      if (pay === "Paid") pay = "Fully Paid";
      return PAY_STATUSES.indexOf(pay) >= 0 ? pay : PAY_STATUSES[0];
    })(q.payStatus),
    deliveryStatus:
      DELIVERY_STATUSES.indexOf(q.deliveryStatus) >= 0 ? q.deliveryStatus : DELIVERY_STATUSES[0],
    /* Production state is set by hand. It is never inferred from a
       production date, because a date passing does not mean the work was
       done. */
    productionStatus: normalizeProductionStatus(q.productionStatus),
    /* First day each non-Pending status was reached (calendar-overridable). */
    statusDates: normalizeStatusDates(q.statusDates),
    /* Prints marked finished on the production line or calendar. Each key is
       one part of one colour with one text. By Color, By Customer, By Product,
       and the calendar all read and write this list. Absent means none done. */
    completedPrints: normalizeCompletedPrints(q.completedPrints),
    /* When each ticked print was ticked, keyed by a `completedPrints` entry. The
       stock writer stamps it and deletes it on untick; the ledger audit is the only
       reader, and a key the record does not tick keeps no stamp. */
    printsAt: normalizePrintStamps(q.printsAt, q.completedPrints),
    /* marks a draft that has not been recorded yet, so its number is derived
       at display time rather than fixed at creation */
    isDraft: q.isDraft === true,
    /* Practice quotes stay in the saved list but are left out of the customer
       totals. Absent means a real order. */
    isTest: q.isTest === true,
    /* Which saved rate set this order costs at. Optional: an order from before
       the library existed has none, and reads at whatever its lines recorded. */
    rateSetId: typeof q.rateSetId === "string" ? q.rateSetId : "",
    rateSetAt: typeof q.rateSetAt === "string" ? q.rateSetAt : "",
    /* when the record was recorded, used for newest-first ordering */
    savedAt: typeof q.savedAt === "string" && q.savedAt ? q.savedAt : "",
    packing: nonNeg(q.packing),
    /* Order-level rush fee, shown with packing and shipping. Older quotes that
       stored a fee on each line contribute those amounts here once. */
    rushFee: nonNeg(q.rushFee) + legacyRush,
    shipping: nonNeg(q.shipping),
    /* Extra order charges for one-off asks. A legacy single amount+note becomes
       one row so older quotes keep their total. */
    specialRequests: (function () {
      var rows = specialRequestRows(q).map(function (row) {
        return { id: row.id || uid("sr"), amount: row.amount, note: row.note || "" };
      });
      return rows;
    })(),
    /* The production schedule. One order can be made over several days when
       its run is longer than a day holds, so this is a list of dated entries
       rather than the single date a delivery is. */
    production: normalizeProductionEntries(q.production),
    lines: rawLines
      .map(function (l) {
        return normalizeQuoteLine(l, uid);
      })
      .filter(Boolean),
  };
  /* Payment ledger: keep the key only when the record already has it, so
     legacy status-only quotes are not forced onto amount-true derive. The
     ledger is normalized here; the word is not. A load that derived the word
     turned a chosen Fully Paid over a short ledger into DP paid, which reopened
     a closed order and hid its money box. The badge reads the ledger's word
     instead (`effectivePayStatus`), and a payment edit moves the stored word
     when the shop types it (`syncPayStatusFromPayments`). */
  if (Object.prototype.hasOwnProperty.call(q, "payments")) {
    out.payments = normalizeQuotePayments(q.payments);
  }
  if (q.downPaymentDue != null && String(q.downPaymentDue).trim() !== "") {
    var pinnedDp = Number(q.downPaymentDue);
    if (isFinite(pinnedDp)) out.downPaymentDue = Math.round(Math.max(0, pinnedDp) * 100) / 100;
  }
  return out;
}

/* The discount a line carries, as words for the buyer's copy. Percent came
   first and stays the default, so a line with no mode still reads as one.
   A flat amount leads with a minus: it is money taken off, not a price. */
export function lineDiscountText(l) {
  if (lineDiscountMode(l) === "amount") {
    var off = clampLineDiscountAmount(l && l.discountAmount);
    if (!off) return "—";
    return "−" + money(off) + (lineDiscountScope(l) === "piece" ? " each" : "");
  }
  var n = clampLineDiscount(l && l.discountPct);
  if (!n) return "—";
  return nf(n, Math.round(n * 10) % 10 === 0 ? 0 : 1) + "%";
}
