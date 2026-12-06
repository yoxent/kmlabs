/* Display snapshot for the Quotation tab. Preview paper / canvas / leave-guard
   stay in the blob; this module only builds serialisable descriptors. */
import { money } from "./dom.mjs";
import {
  SOCIAL_PLATFORMS,
  quoteSocialList,
  socialRowsComplete,
} from "./quotation-social.mjs";
import {
  discountedUnitPrice,
  effectivePayStatus,
  lineDiscountMode,
  lineDiscountScope,
  productionStatusOf,
  quoteDownPaymentDue,
  quoteFeesTotal,
  quoteGrandTotal,
  quotePaymentSummary,
  canAddPayment,
  paymentAmountCheck,
  paymentConfirmCopy,
  quoteLineTotal,
  quoteNumberOf,
  quotesForCustomerBook,
  customerOptions,
  formatQuoteNumber,
  formatTestQuoteCode,
  isTestQuoteCode,
  testQuoteNumberOf,
} from "./shop-model.mjs";

var ORDER_STATUSES = ["Pending", "Quote Sent"];
var PAY_STATUSES = ["Pending", "DP paid", "Fully Paid"];
var DELIVERY_STATUSES = ["Pending", "Booking", "In transit", "Delivered"];
var PRODUCTION_STATUSES = ["Pending", "Started", "Done"];
var DELIVERY_MODES = ["Courier", "Grab", "Lalamove"];

var PREVIEW_FLAGS = [
  { key: "showNumber", label: "Show quote number", defaultOn: true },
  { key: "showProduction", label: "Show materials and print time", defaultOn: false },
  { key: "showDiscount", label: "Show discount column", defaultOn: false },
  { key: "showColors", label: "Show colors", defaultOn: false },
  { key: "showPrint", label: "Show print text", defaultOn: false },
  { key: "showSpecialRequest", label: "Show special request", defaultOn: true },
  { key: "showNotes", label: "Show notes", defaultOn: false },
  { key: "showPayments", label: "Show amount paid", defaultOn: true },
];

function numberLabel(q) {
  if (!q) return formatQuoteNumber(1);
  if (q.isTest === true || isTestQuoteCode(q.number)) {
    return formatTestQuoteCode(testQuoteNumberOf(q.number));
  }
  var n = quoteNumberOf(q);
  return formatQuoteNumber(n > 0 ? n : 1);
}

function statusDate(q, key) {
  var dates = q && q.statusDates && typeof q.statusDates === "object" ? q.statusDates : {};
  var bucket = dates[key];
  if (typeof bucket === "string") return bucket;
  if (bucket && typeof bucket === "object") {
    var status =
      key === "order"
        ? q.orderStatus
        : key === "payment"
          ? effectivePayStatus(q)
          : key === "delivery"
            ? q.deliveryStatus
            : productionStatusOf(q);
    var v = bucket[status];
    return typeof v === "string" ? v : "";
  }
  return "";
}

function specialList(q) {
  var rows = q && Array.isArray(q.specialRequests) ? q.specialRequests : [];
  return rows.map(function (row, i) {
    return {
      id: String(row && row.id || "sr-" + i),
      amount: String(Number(row && row.amount) || 0),
      note: String(row && row.note || ""),
    };
  });
}

function paymentList(q) {
  var rows = q && Array.isArray(q.payments) ? q.payments : [];
  return rows.map(function (row, i) {
    return {
      id: String(row && row.id || "pay-" + i),
      amount: Number(row && row.amount) || 0,
      amountText:
        row && (row.amount === "" || row.amount == null) ? "" : String(Number(row && row.amount) || 0),
      date: String(row && row.date || ""),
    };
  });
}

function feeSummary(q) {
  var total = quoteFeesTotal(q);
  if (total <= 0) return "None";
  var parts = 0;
  if (Number(q && q.packing) > 0) parts += 1;
  if (Number(q && q.rushFee) > 0) parts += 1;
  if (Number(q && q.shipping) > 0) parts += 1;
  return (parts === 1 ? "1 fee" : parts + " fees") + " · " + money(total);
}

function specialSummary(list) {
  var charged = list.filter(function (row) { return Number(row.amount) > 0; });
  if (!charged.length) return list.length ? list.length + " draft" : "None";
  var sum = charged.reduce(function (n, row) { return n + Number(row.amount); }, 0);
  return charged.length + " · " + money(sum);
}

function compareText(a, b) {
  return String(a).localeCompare(String(b), undefined, { sensitivity: "base" });
}

/* Every buyer name already saved, once, so the Buyer box can offer a name the
   shop has used. A test quote is practice: `quotesForCustomerBook` drops it, so
   "Xent Testing" never appears in a real buyer's list. */
function buildBuyerSuggestions(book) {
  var seen = {};
  var out = [];
  book.forEach(function (q) {
    var buyer = String(q && q.buyer || "").trim();
    if (!buyer) return;
    var key = buyer.toLowerCase();
    if (seen[key]) return;
    seen[key] = true;
    out.push(buyer);
  });
  return out.sort(compareText);
}

/* The numbers saved for the buyer already typed, or every saved number while no
   buyer is typed. The typed text has to be the start of a saved name: a buyer is
   picked by typing the first letters into the datalist, so "Kri" still offers
   "Kristelle Sumbilon"'s numbers while a fragment from the middle of a name
   offers nothing. Phone is never a key here — this only fills a box. */
function buildContactSuggestions(book, buyer) {
  var typed = String(buyer || "").trim().toLowerCase();
  var seen = {};
  var out = [];
  book.forEach(function (q) {
    var name = String(q && q.buyer || "").trim();
    var contact = String(q && q.contact || "").trim();
    if (!contact) return;
    if (typed && !name.toLowerCase().startsWith(typed)) return;
    var key = contact.toLowerCase();
    if (seen[key]) return;
    seen[key] = true;
    out.push(contact);
  });
  return out.sort(compareText);
}

/* The picker's list: every customer already in use, plus the id this quote
   carries when it is not in the book yet — a pick made in this draft has no
   saved quote to be found through, and a select whose value matches no option
   would just read as blank. That unsaved pick is labelled with the buyer name
   typed above it, so the picker matches the card; "New customer" is only what
   is left when no name has been typed yet. */
function customerOptionsFor(book, currentId, currentBuyer) {
  var list = customerOptions(book);
  var id = String(currentId || "").trim();
  if (!id) return list;
  var found = list.some(function (option) { return option.id === id; });
  if (!found) list.unshift({ id: id, name: String(currentBuyer || "").trim() || "New customer" });
  return list;
}

function rateSetsFrom(state, selectedId) {
  var top = state && Array.isArray(state.rateSets) ? state.rateSets : null;
  var inputs = state && state.inputs && typeof state.inputs === "object" ? state.inputs : {};
  var nested = Array.isArray(inputs.rateSets) ? inputs.rateSets : null;
  var sets = top || nested || [];
  return sets.map(function (set) {
    return {
      id: String(set && set.id || ""),
      label: String(set && set.name || set && set.id || "Rate slot"),
      selected: String(set && set.id || "") === String(selectedId || ""),
    };
  });
}

function lineDiscountValue(l) {
  if (lineDiscountMode(l) === "amount") return Number(l && l.discountAmount) || 0;
  return Number(l && l.discountPct) || 0;
}

function buildLine(l, i, lineOpen, unitPriceReadOnly) {
  var open = !!(lineOpen && lineOpen[l.id]);
  var amountMode = lineDiscountMode(l) === "amount";
  var priceShown = unitPriceReadOnly ? discountedUnitPrice(l) : Number(l && l.unitPrice) || 0;
  return {
    id: String(l.id || "line-" + i),
    index: i + 1,
    name: String(l.name || "Item"),
    productId: String(l.productId || ""),
    productLabel: String(l.name || ""),
    open: open,
    qty: Math.max(0, Math.round(Number(l.qty) || 0)),
    unitPrice: priceShown,
    unitPriceReadOnly: !!unitPriceReadOnly,
    discountMode: amountMode ? "amount" : "pct",
    discountScope: lineDiscountScope(l) === "total" ? "total" : "piece",
    discount: lineDiscountValue(l),
    lineTotalLabel: money(quoteLineTotal(l)),
    productionLabel: String(l.production || ""),
    notes: String(l.notes || ""),
  };
}

function previewFlags(q) {
  var out = {};
  PREVIEW_FLAGS.forEach(function (f) {
    var raw = q ? q[f.key] : undefined;
    out[f.key] = raw === undefined ? f.defaultOn : !!raw;
  });
  return out;
}

/**
 * @param {object} state shop state with `current` draft
 * @param {object} opts
 * @param {string} opts.saveLabel
 * @param {object} [opts.folds]
 * @param {object} [opts.lineOpen]
 * @param {boolean} [opts.completedLocked]
 * @param {function} [opts.lineUnitPriceReadOnly]
 */
export function quotationView(state, opts) {
  opts = opts || {};
  var q = state && state.current ? state.current : {};
  var folds = opts.folds || {};
  var lineOpen = opts.lineOpen || {};
  var completedLocked = !!opts.completedLocked;
  var lines = Array.isArray(q.lines) ? q.lines : [];
  var book = quotesForCustomerBook(state && state.quotes);
  var specials = specialList(q);
  var priceLocked = typeof opts.lineUnitPriceReadOnly === "function"
    ? opts.lineUnitPriceReadOnly
    : function () { return !!q.rateSetId; };

  return {
    saveLabel: String(opts.saveLabel || "Save quote"),
    numberLabel: numberLabel(q),
    date: String(q.date || ""),
    deliveryDate: String(q.deliveryDate || ""),
    isTest: q.isTest === true,
    completedLocked: completedLocked,
    buyerHint: !(String(q.buyer || "").trim()),
    buyer: String(q.buyer || ""),
    /* Buyer-card suggestions drawn from the saved quotes. A datalist pick is an
       ordinary field edit; only the customer picker below stores anything. */
    buyerSuggestions: buildBuyerSuggestions(book),
    contactSuggestions: buildContactSuggestions(book, q.buyer),
    /* The customer this quote is filed under, if the shop has picked one. */
    customerId: String(q.customerId || ""),
    customerOptions: customerOptionsFor(book, q.customerId, q.buyer),
    deliveryMode: DELIVERY_MODES.indexOf(q.deliveryMode) >= 0 ? q.deliveryMode : "",
    deliveryModes: DELIVERY_MODES.slice(),
    contact: String(q.contact || ""),
    address: String(q.address || ""),
    socials: quoteSocialList(q),
    socialPlatforms: SOCIAL_PLATFORMS.slice(),
    socialsComplete: socialRowsComplete(quoteSocialList(q)),
    notes: String(q.notes || ""),
    packing: String(Number(q.packing) || 0),
    rushFee: String(Number(q.rushFee) || 0),
    shipping: String(Number(q.shipping) || 0),
    feeSummary: feeSummary(q),
    specialSummary: specialSummary(specials),
    specials: specials,
    downPaymentDue: String(quoteDownPaymentDue(q)),
    payments: paymentList(q),
    /* What is still owed once the rows are counted. The editor shows this beside
       the rows so the figure is visible while typing, rather than only on the
       printed quote. Blank reads as the whole order, which is the truth. */
    paymentBalanceLabel: money(quotePaymentSummary(q).balance),
    canAddPayment: canAddPayment(q),
    /* The question for one typed amount, worded and formatted here so the panel
       and the blob ask it the same way. Returns null when nothing should be
       asked, so a caller can test truthiness. */
    paymentCheck: function (amount, hadValue) {
      return paymentConfirmCopy(paymentAmountCheck(q, amount), money, hadValue);
    },    orderStatus: ORDER_STATUSES.indexOf(q.orderStatus) >= 0 ? q.orderStatus : ORDER_STATUSES[0],
    payStatus: effectivePayStatus(q),
    deliveryStatus:
      DELIVERY_STATUSES.indexOf(q.deliveryStatus) >= 0 ? q.deliveryStatus : DELIVERY_STATUSES[0],
    productionStatus: productionStatusOf(q),
    orderStatuses: ORDER_STATUSES.slice(),
    payStatuses: PAY_STATUSES.slice(),
    deliveryStatuses: DELIVERY_STATUSES.slice(),
    productionStatuses: PRODUCTION_STATUSES.slice(),
    orderStatusDate: statusDate(q, "order"),
    payStatusDate: statusDate(q, "payment"),
    deliveryStatusDate: statusDate(q, "delivery"),
    productionStatusDate: statusDate(q, "production"),
    folds: {
      quote: folds.quote !== false,
      buyer: folds.buyer !== false,
      client: !!folds.client,
      special: !!folds.special,
      fee: !!folds.fee,
    },
    lines: lines.map(function (l, i) {
      return buildLine(l, i, lineOpen, priceLocked(l, q));
    }),
    lineCountLabel: lines.length + (lines.length === 1 ? " line" : " lines"),
    /* The vanilla card head carries a sub-line beside the title; the React
       header row replaced `.card-h`, so the copy is carried here rather than
       dropped. Same wording as `webapp/index.html`'s Notes card. */
    notesSubLabel: "Terms, lead time, down payment",
    grandLabel: money(quoteGrandTotal(q)),
    previewFlags: previewFlags(q),
    previewFlagDefs: PREVIEW_FLAGS.map(function (f) {
      return { key: f.key, label: f.label };
    }),
    rateSets: rateSetsFrom(state, q.rateSetId),
    deleteSavedVisible: !!(opts.deleteSavedVisible),
    savedLabel: String(opts.savedLabel || ""),
    footNote:
      "The preview is exactly what the image contains. Copy image pastes the PNG straight into Messenger or a chat.",
  };
}
