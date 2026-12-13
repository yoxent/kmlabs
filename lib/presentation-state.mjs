import {
  spoolPerGram,
  quoteNumberRank,
  quoteGrandTotal,
  productionStatusOf,
  PRODUCTION_STATUSES,
  normalizeCategory,
  num,
} from "./shop-model.mjs";

export function createUi() {
  return {
    search: "",
    open: {},
    productSort: "az",
    productCategory: "",
    materialSearch: "",
    materialSort: "name-asc",
    /* Inventory: where you are looking, not what the shop keeps. */
    invSearch: "",
    invStatus: "all",
    /* Not-deducted fold: device-local; default collapsed so a long list does not
       push the colour table. */
    invNotDeductedOpen: false,
    histSearch: "",
    histSpool: "",
    histKind: "all",
    histFrom: "",
    histTo: "",
    custSearch: "",
    custSort: "date-asc",
    custShowCompleted: false,
    custDpMonthKey: "",
    /* The Customers section's own search. The quote list keeps `custSearch`; the
       two screens no longer share a box, so a directory search cannot silently
       narrow the Orders table. */
    custDirSearch: "",
    /* The directory's order: empty is name order; `balance-desc`, `activity-asc`
       and the other direction per column are the two columns worth sorting. */
    custDirSort: "",
    custKey: "",
    prodView: "all",
    prodGroup: "owner",
    prodShowCompleted: true,
    prodSearch: "",
    prodSort: "delivery-asc",
  };
}

export const ORDER_STATUSES = ["Pending", "Quote Sent"];
export const PAY_STATUSES = ["Pending", "DP paid", "Fully Paid"];
export const DELIVERY_STATUSES = ["Pending", "Booking", "In transit", "Delivered"];

export function materialSortMode(ui) {
  var text = ui && ui.materialSort ? String(ui.materialSort) : "name-asc";
  if (text === "za") return "name-desc";
  if (text === "az") return "name-asc";
  return text;
}

export function defaultMaterialSortDir(key) {
  return key === "price" || key === "grams" || key === "rate" ? "desc" : "asc";
}

export function compareMaterials(a, b, mode) {
  var text = String(mode || "name-asc");
  var cut = text.lastIndexOf("-");
  var key = cut < 0 ? "name" : text.slice(0, cut);
  var dir = cut < 0 ? "asc" : text.slice(cut + 1);
  var sign = dir === "desc" ? -1 : 1;
  var cmp = 0;
  if (key === "price") cmp = Number(a.spoolPrice) - Number(b.spoolPrice);
  else if (key === "grams") cmp = Number(a.netGrams) - Number(b.netGrams);
  else if (key === "rate") cmp = spoolPerGram(a) - spoolPerGram(b);
  else cmp = String(a.name || "").localeCompare(String(b.name || ""), undefined, { sensitivity: "base", numeric: true });
  if (cmp) return cmp * sign;
  if (key !== "name") {
    cmp = String(a.name || "").localeCompare(String(b.name || ""), undefined, { sensitivity: "base", numeric: true });
    if (cmp) return cmp;
  }
  return String(a.id).localeCompare(String(b.id)) * (key === "name" ? sign : 1);
}

export function filterSortProducts(products, ui) {
  var q = ui.search.trim().toLowerCase();
  var dir = ui.productSort === "za" ? -1 : 1;
  var categoryId = String(ui.productCategory || "").trim();
  return products.filter(function (p) {
    /* The category chip narrows the list by id; none picked means every product. */
    if (categoryId && String(p.categoryId || "") !== categoryId) return false;
    if (!q) return true;
    return p.name.toLowerCase().indexOf(q) >= 0;
  }).sort(function (a, b) {
    var cmp = String(a.name || "").localeCompare(String(b.name || ""), undefined, { sensitivity: "base", numeric: true });
    if (cmp) return cmp * dir;
    return String(a.id).localeCompare(String(b.id)) * dir;
  });
}

export function productViewSignature(ui, products, filaments, printers, resolvePrinterId) {
  var fils = filaments.map(function (f) { return f.id + "=" + f.name; }).join(",");
  var printerSig = printers.map(function (printer) { return printer.id + "=" + printer.name; }).join(",");
  var prods = products.map(function (p) {
    var reqs = (p.materialRequirements || []).map(function (r) { return r.id; }).join(".");
    var parts = (p.parts || []).map(function (part) { return part.id; }).join(".");
    var others = (p.otherCosts || []).map(function (line) { return line.id; }).join(".");
    return p.id + (ui.open[p.id] ? "+" : "-") + ":" + p.name + ":" + String(p.categoryId || "") + ":" + resolvePrinterId(p.printerId, printers) + ":" + reqs + ":" + parts + ":" + others;
  }).join("|");
  return ui.search + "\n" + (ui.productCategory || "") + "\n" + ui.productSort + "\n" + fils + "\n" + printerSig + "\n" + prods;
}

export function defaultCustSortDir(key) {
  return key === "deliveryDate" || key === "items" || key === "total" ? "desc" : "asc";
}

export function statusRank(list, value) {
  var i = list.indexOf(value || list[0]);
  return i < 0 ? list.length : i;
}

export function recordItemCount(q) {
  var n = 0;
  (q.lines || []).forEach(function (l) { n += Math.max(1, Math.round(num(l.qty, 1))); });
  return n;
}

export function compareCustomers(a, b, mode) {
  var text = String(mode || "date-asc");
  var cut = text.lastIndexOf("-");
  var key = cut < 0 ? "date" : text.slice(0, cut);
  var dir = cut < 0 ? "desc" : text.slice(cut + 1);
  var sign = dir === "asc" ? 1 : -1;
  var cmp = 0;
  if (key === "number") cmp = quoteNumberRank(a) - quoteNumberRank(b);
  else if (key === "buyer") cmp = String(a.buyer || "").localeCompare(String(b.buyer || ""), undefined, { sensitivity: "base" });
  /* Same quote date on two orders is broken by `savedAt`, then by the number they
     were given. The number alone is not enough: a draft that has not been recorded
     yet ranks 0, so it would sort ahead of every numbered order on the same day
     rather than where it was actually recorded. */
  else if (key === "date") cmp = String(a.date || "").localeCompare(String(b.date || ""))
    || String(a.savedAt || "").localeCompare(String(b.savedAt || ""))
    || (quoteNumberRank(a) - quoteNumberRank(b));
  else if (key === "deliveryDate") cmp = String(a.deliveryDate || "").localeCompare(String(b.deliveryDate || ""));
  else if (key === "items") cmp = recordItemCount(a) - recordItemCount(b);
  else if (key === "total") cmp = quoteGrandTotal(a) - quoteGrandTotal(b);
  else if (key === "order") cmp = statusRank(ORDER_STATUSES, a.orderStatus) - statusRank(ORDER_STATUSES, b.orderStatus);
  else if (key === "pay") cmp = statusRank(PAY_STATUSES, a.payStatus) - statusRank(PAY_STATUSES, b.payStatus);
  else if (key === "delivery") cmp = statusRank(DELIVERY_STATUSES, a.deliveryStatus) - statusRank(DELIVERY_STATUSES, b.deliveryStatus);
  else if (key === "production") cmp = statusRank(PRODUCTION_STATUSES, productionStatusOf(a)) - statusRank(PRODUCTION_STATUSES, productionStatusOf(b));
  else cmp = String(b.date || "").localeCompare(String(a.date || ""));
  if (cmp) return cmp * sign;
  return (quoteNumberRank(a) - quoteNumberRank(b)) * sign;
}

/* The next `ui.custDirSort` after the shop presses a directory column. A column
   that is not the active one opens on the answer worth seeing first — biggest
   debt, newest save — and pressing the active one turns it around. No column is
   name order, which is what the name header asks for. One rule, called by the
   blob for both the React panel and the no-peel table. */
export function nextCustomerSort(current, key) {
  var column = String(key || "");
  if (!column) return "";
  var text = String(current || "");
  var cut = text.lastIndexOf("-");
  var activeKey = cut < 0 ? "" : text.slice(0, cut);
  var activeDir = cut < 0 ? "" : text.slice(cut + 1);
  if (activeKey !== column) return column + "-desc";
  return column + "-" + (activeDir === "asc" ? "desc" : "asc");
}

export function compareProduction(a, b, mode) {
  var text = String(mode || "delivery-asc");
  var cut = text.lastIndexOf("-");
  var key = cut < 0 ? "delivery" : text.slice(0, cut);
  var dir = cut < 0 ? "asc" : text.slice(cut + 1);
  var sign = dir === "asc" ? 1 : -1;
  var cmp = 0;
  if (key === "buyer") cmp = String(a.quote.buyer || "").localeCompare(String(b.quote.buyer || ""), undefined, { sensitivity: "base" });
  else if (key === "need") cmp = a.need - b.need;
  else if (key === "latest") cmp = String(a.latest || "9999").localeCompare(String(b.latest || "9999"));
  else {
    cmp = String(a.quote.deliveryDate || "9999").localeCompare(String(b.quote.deliveryDate || "9999"));
  }
  if (cmp) return cmp * sign;
  return quoteNumberRank(a.quote) - quoteNumberRank(b.quote);
}