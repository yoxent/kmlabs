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
  storedPayStatus,
  lineProductLabel,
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
  quoteIssues,
  issueSentences,
  quoteDisplayNumberFor,
  invoiceNumberForQuote,
  quotesForCustomerBook,
  customerGroups,
  customerSearchText,
  bookCustomerKey,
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

function numberLabel(q, quotes) {
  return quoteDisplayNumberFor(q, quotes);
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
          ? storedPayStatus(q)
          : key === "delivery"
            ? q.deliveryStatus
            : productionStatusOf(q);
    var v = bucket[status];
    return typeof v === "string" ? v : "";
  }
  return "";
}

/* Empty box while the stored figure is zero — same as a blank payment row,
   so typing "5" does not sit behind a leading 0. */
function moneyFieldText(v) {
  if (v === "" || v == null) return "";
  var n = Number(v);
  if (!isFinite(n) || n === 0) return "";
  return String(n);
}

/* One muted line for a folded Fulfillment card: the milestones that left
   Pending, in the order the card lists them. A fresh draft has nothing to
   report, so the line is blank rather than four "Pending" words. */
function fulfillmentSummary(order, pay, delivery, production) {
  return [order, pay, delivery, production]
    .filter(function (s) { return s && s !== "Pending"; })
    .join(" · ");
}

function specialList(q) {
  var rows = q && Array.isArray(q.specialRequests) ? q.specialRequests : [];
  return rows.map(function (row, i) {
    return {
      id: String(row && row.id || "sr-" + i),
      amount: moneyFieldText(row && row.amount),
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

/* The Buyer card's picker: the same list the All Customers section shows — filed
   customers by id, and the buyers the shop has not filed yet by their name. A
   quote belongs to one of those rows and nothing else can be typed into it;
   creating a customer is Customers → Add Customer's job. */
function customerPicksFor(book, q, names, aliases) {
  var list = customerGroups(book, names, aliases).map(function (group) {
    return {
      key: group.key,
      /* The haystack the picker's search reads: the same `customerSearchText`
         the directory filters with, so a number or a handle finds the customer
         on both screens. */
      text: customerSearchText(group),
      /* The newest values a pick would load, so the card can offer them. */
      contact: String(group.contact || ""),
      address: String(group.address || ""),
      /* The handles the directory shows, so the search finds a customer the
         way the directory's does: by number, address or platform handle. */
      socials: (group.socials || []).map(function (s) {
        return { platform: String(s && s.platform || ""), handle: String(s && s.handle || "") };
      }),
      name: group.displayName || group.customerId || "\u2014",
      isName: !group.customerId,
    };
  });
  var found = {};
  list.forEach(function (pick) { found[pick.key] = true; });
  var key = customerPickKeyOf(q, aliases);
  /* The quote's own row may not be in the book yet: Customers → Add Customer
     mints an id and opens the quote before any record holds it, and a draft can
     carry a name from the order form. Either must read as the current pick. */
  if (key && !found[key]) {
    list.push({
      key: key,
      /* A row no record names yet has no stored details to offer, so its
         haystack is its name and its id — what the row itself shows. */
      text: customerSearchText({
        displayName: String(q && q.buyer || "").trim(),
        customerId: String(q && q.customerId || "").trim(),
      }),
      name: String(q && q.buyer || "").trim() || "New customer",
      isName: !String(q && q.customerId || "").trim(),
      contact: "",
      address: "",
      socials: [],
    });
  }
  return list.sort(function (a, b) { return compareText(a.name, b.name); });
}

/* The pick key, and "" for a quote that names nobody: `customerKeyOf` would give
   `name:` for an empty buyer, and an unnamed draft must not read as a name row. */
function customerPickKeyOf(q, aliases) {
  var id = String(q && q.customerId || "").trim();
  var buyer = String(q && q.buyer || "").trim();
  if (!id && !buyer) return "";
  return bookCustomerKey(q, aliases);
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
  var n =
    lineDiscountMode(l) === "amount"
      ? Number(l && l.discountAmount) || 0
      : Number(l && l.discountPct) || 0;
  return n === 0 ? "" : n;
}

function buildLine(l, i, lineOpen, unitPriceReadOnly, findProduct) {
  var open = !!(lineOpen && lineOpen[l.id]);
  var amountMode = lineDiscountMode(l) === "amount";
  var priceShown = unitPriceReadOnly ? discountedUnitPrice(l) : Number(l && l.unitPrice) || 0;
  /* The catalog is the name of record: a rename shows here without the quote being
     saved again. One resolve feeds both fields — `name` is the line's heading,
     `productLabel` the Item box — so a row cannot read two titles. */
  var label = lineProductLabel(l, findProduct);
  return {
    id: String(l.id || "line-" + i),
    index: i + 1,
    name: label || "Item",
    productId: String(l.productId || ""),
    productLabel: label,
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
 * @param {function} [opts.findProduct] blob `findProduct(id)` — live catalog title for a line
 */
export function quotationView(state, opts) {
  opts = opts || {};
  var q = state && state.current ? state.current : {};
  var folds = opts.folds || {};
  var lineOpen = opts.lineOpen || {};
  var completedLocked = !!opts.completedLocked;
  var closedOrderAdmin = !!opts.closedOrderAdmin;
  var lines = Array.isArray(q.lines) ? q.lines : [];
  var book = quotesForCustomerBook(state && state.quotes);
  var specials = specialList(q);
  var priceLocked = typeof opts.lineUnitPriceReadOnly === "function"
    ? opts.lineUnitPriceReadOnly
    : function () { return !!q.rateSetId; };

  return {
    saveLabel: String(opts.saveLabel || "Save quote"),
    numberLabel: numberLabel(q, state && state.quotes),
    /* The bill this quote was handed out as, or "" before one is issued. The shop
       reads it here so a bill is not something to go and look up in Invoices. */
    invoiceNumber: invoiceNumberForQuote(
      state && state.invoices,
      q && q.id,
      state && state.voidedInvoices,
    ),
    date: String(q.date || ""),
    deliveryDate: String(q.deliveryDate || ""),
    isTest: q.isTest === true,
    completedLocked: completedLocked,
    /* A closed order opened for an eddyb edit: the lock is off, so the panel says the
       order is closed instead. */
    closedOrderAdmin: closedOrderAdmin,
    buyer: String(q.buyer || ""),
    /* Numbers saved for the buyer the card names, offered as a datalist; a pick
       from it only fills the contact box. */
    contactSuggestions: buildContactSuggestions(book, q.buyer),
    /* The directory row this quote is filed under, and the rows to pick from. */
    customerPick: customerPickKeyOf(q),
    customerPicks: customerPicksFor(book, q, state && state.customerNames, state && state.customerAliases),
    deliveryMode: DELIVERY_MODES.indexOf(q.deliveryMode) >= 0 ? q.deliveryMode : "",
    deliveryModes: DELIVERY_MODES.slice(),
    contact: String(q.contact || ""),
    address: String(q.address || ""),
    socials: quoteSocialList(q),
    socialPlatforms: SOCIAL_PLATFORMS.slice(),
    socialsComplete: socialRowsComplete(quoteSocialList(q)),
    notes: String(q.notes || ""),
    packing: moneyFieldText(q.packing),
    rushFee: moneyFieldText(q.rushFee),
    shipping: moneyFieldText(q.shipping),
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
    /* The sentences the Orders badge lists on hover, from the same `quoteIssues`
       call: the strip on this screen and that badge cannot disagree. A completed
       record drops them, the way its Orders row drops the mark. */
    issues: completedLocked ? [] : issueSentences(quoteIssues(q, opts.lineColorParts)),
    /* The question for one typed amount, worded and formatted here so the panel
       and the blob ask it the same way. Returns null when nothing should be
       asked, so a caller can test truthiness. */
    paymentCheck: function (amount, hadValue) {
      return paymentConfirmCopy(paymentAmountCheck(q, amount), money, hadValue);
    },    orderStatus: ORDER_STATUSES.indexOf(q.orderStatus) >= 0 ? q.orderStatus : ORDER_STATUSES[0],
    payStatus: storedPayStatus(q),
    deliveryStatus:
      DELIVERY_STATUSES.indexOf(q.deliveryStatus) >= 0 ? q.deliveryStatus : DELIVERY_STATUSES[0],
    productionStatus: productionStatusOf(q),
    orderStatuses: ORDER_STATUSES.slice(),
    payStatuses: PAY_STATUSES.slice(),
    deliveryStatuses: DELIVERY_STATUSES.slice(),
    productionStatuses: PRODUCTION_STATUSES.slice(),
    /* Folded-card status line; "" when every milestone is still Pending. */
    fulfillmentSummary: fulfillmentSummary(
      ORDER_STATUSES.indexOf(q.orderStatus) >= 0 ? q.orderStatus : ORDER_STATUSES[0],
      storedPayStatus(q),
      DELIVERY_STATUSES.indexOf(q.deliveryStatus) >= 0 ? q.deliveryStatus : DELIVERY_STATUSES[0],
      productionStatusOf(q),
    ),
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
      /* Statuses + payments: closed on a blank Pending draft so Line items reach
         the first screen; opened once the quote is saved or leaves Pending. */
      fulfillment: folds.fulfillment === true,
    },
    lines: lines.map(function (l, i) {
      return buildLine(l, i, lineOpen, priceLocked(l, q), opts.findProduct);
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
    /* Toolbar mark only — the button label stays Save/Update for the suite. */
    draftDirty: !!opts.draftDirty,
    footNote:
      "The preview is exactly what the image contains. Copy image pastes the PNG straight into Messenger or a chat.",
  };
}
