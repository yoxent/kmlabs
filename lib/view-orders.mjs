/* Local copies of completion/social/search/date/tone helpers mirror webapp
   index.html until exported from shop-model/presentation-state — keep aligned. */
import { money } from "./dom.mjs";
import { quoteSocialList } from "./quotation-social.mjs";
import { statusTone } from "./status-tone.mjs";
import {
  quoteGrandTotal,
  quotesForCustomerBook,
  customerGroups,
  customerKeyOf,
  quoteProfitSummary,
  customerBookByDpMonth,
  pickCustomerDpMonthKey,
  quoteIssues,
  productionStatusOf,
  statusDateFor,
  migrateQuoteNumber,
  PRODUCTION_STATUSES,
} from "./shop-model.mjs";
import {
  compareCustomers,
  recordItemCount,
  ORDER_STATUSES,
  PAY_STATUSES,
  DELIVERY_STATUSES,
} from "./presentation-state.mjs";

function isCompleted(q) {
  if (!q) return false;
  return (q.orderStatus === "Quote Sent" || q.orderStatus === "Sent to buyer")
    && (q.payStatus === "Fully Paid" || q.payStatus === "Paid")
    && q.deliveryStatus === "Delivered";
}

function isSettled(q) {
  return isCompleted(q) && productionStatusOf(q) === "Done";
}

function customerMatchesSearch(q, term) {
  if (!term) return true;
  return String(q.buyer || "").toLowerCase().indexOf(term) >= 0
    || String(q.contact || "").toLowerCase().indexOf(term) >= 0
    || String(q.address || "").toLowerCase().indexOf(term) >= 0
    || String(q.deliveryMode || "").toLowerCase().indexOf(term) >= 0
    || quoteSocialList(q).map(function (s) { return s.platform + "\n" + s.handle; }).join("\n").toLowerCase().indexOf(term) >= 0
    || String(q.socialHandle || "").toLowerCase().indexOf(term) >= 0
    || String(migrateQuoteNumber(q.number)).toLowerCase().indexOf(term) >= 0
    || String(q.number || "").toLowerCase().indexOf(term) >= 0;
}

function visibleRecords(state, ui, key) {
  var term = String(ui.custSearch || "").trim().toLowerCase();
  var list = (state.quotes || []).filter(function (q) {
    if (ui.custShowCompleted !== true && isCompleted(q)) return false;
    /* The directory row this list was opened from, matched by the one grouping
       key. The caller validates it, so a stale key never reaches here. A test
       quote sits outside the customer book, so that row never counted one and
       the list it opens does not show one. */
    if (key && (q.isTest === true || customerKeyOf(q) !== key)) return false;
    return customerMatchesSearch(q, term);
  });
  list.sort(function (a, b) { return compareCustomers(a, b, ui.custSort || "date-asc"); });
  return list;
}

function formatQuoteDate(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  if (!m) return String(iso || "");
  var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return d.getDate() + " " + months[d.getMonth()] + " " + d.getFullYear();
}

function statusIsSet(value, list) {
  var first = list && list.length ? list[0] : "";
  return String(value || first) !== first;
}

function buildCostNotes(money_) {
  var live = Math.max(0, Math.round(Number(money_.live) || 0));
  var estimated = Math.max(0, Math.round(Number(money_.estimated) || 0));
  var uncosted = Math.max(0, Math.round(Number(money_.uncosted) || 0));
  var recovered = Math.max(0, Math.round(Number(money_.recovered) || 0));
  var bits = [];
  if (live) {
    bits.push(live + (live === 1 ? " line" : " lines") + " at today's rates");
  }
  if (estimated) {
    bits.push(estimated + (estimated === 1 ? " line" : " lines") + " estimated");
  }
  if (uncosted) {
    bits.push(uncosted + (uncosted === 1 ? " line" : " lines")
      + " with no cost (" + (uncosted === 1 ? "custom item" : "custom items") + ")");
  }
  if (recovered) {
    bits.push(recovered + (recovered === 1 ? " line" : " lines")
      + " costed from " + (recovered === 1 ? "its" : "their") + " quoted production");
  }
  return bits;
}

function recordStats(state) {
  var quotes = quotesForCustomerBook(state.quotes);
  var total = 0;
  quotes.forEach(function (q) { total += quoteGrandTotal(q); });
  return { count: quotes.length, total: total };
}

function bucketForDpKey(book, key) {
  if (key === "__none__") return book.unassigned || null;
  var months = book.months || [];
  for (var i = 0; i < months.length; i++) {
    if (months[i].key === key) return months[i];
  }
  return null;
}

function buildMonth(state, ui, opts) {
  var book = customerBookByDpMonth(state.quotes, opts.findProduct, opts.rates);
  var empty = !(book.months && book.months.length) && !book.unassigned;
  if (empty) return null;

  var selectedKey = pickCustomerDpMonthKey(book, ui.custDpMonthKey, opts.todayYm);
  var bucket = bucketForDpKey(book, selectedKey);
  if (!bucket) return null;

  var options = (book.months || []).map(function (m) {
    return { key: m.key, label: m.label + " (" + m.count + ")" };
  });
  if (book.unassigned) {
    options.push({
      key: "__none__",
      label: book.unassigned.label + " (" + book.unassigned.count + ")",
    });
  }

  return {
    selectedKey: selectedKey,
    options: options,
    count: bucket.count,
    valueLabel: money(bucket.value),
    costLabel: money(bucket.cost),
    profitLabel: money(bucket.profit),
    profitIsLoss: bucket.profit < 0,
  };
}

function buildEmpty(state, ui, rows, hiddenCount, key, totalQuotes) {
  if (rows.length > 0) return null;
  var hasAny = (state.quotes || []).length > 0;
  var term = String(ui.custSearch || "").trim();
  var termLower = term.toLowerCase();
  /* Scoped to the row filter when one is on: another customer's finished order
     would offer Show completed and then show nothing. A test quote is not in the
     filtered list either, so it is not a hidden match there. */
  var hiddenMatch = !term ? 0 : (state.quotes || []).filter(function (q) {
    return isCompleted(q)
      && (!key || (q.isTest !== true && customerKeyOf(q) === key))
      && customerMatchesSearch(q, termLower);
  }).length;

  if (!hasAny) {
    return { kind: "none" };
  }
  if (hiddenMatch) {
    return { kind: "hidden-match", hiddenMatch: hiddenMatch, cta: "show-completed" };
  }
  if (!term && hiddenCount) {
    return { kind: "all-finished", hiddenCount: hiddenCount, cta: "show-completed" };
  }
  if (term) {
    /* What clearing the search would show: the list's own scope, not the whole
       book. Under a customer filter the whole book's count promises rows that
       clearing the search still would not bring back. */
    var out = { kind: "no-match", search: term, totalQuotes: totalQuotes };
    if (hiddenCount) out.hiddenCount = hiddenCount;
    return out;
  }
  return { kind: "no-open" };
}

function buildStatuses(q) {
  var prod = productionStatusOf(q);
  var tracks = [
    { track: "order", label: q.orderStatus || ORDER_STATUSES[0], toneKind: "order", list: ORDER_STATUSES },
    { track: "payment", label: q.payStatus || PAY_STATUSES[0], toneKind: "pay", list: PAY_STATUSES },
    { track: "delivery", label: q.deliveryStatus || DELIVERY_STATUSES[0], toneKind: "delivery", list: DELIVERY_STATUSES },
    { track: "production", label: prod, toneKind: "production", list: PRODUCTION_STATUSES },
  ];
  return tracks.map(function (t) {
    var day = statusDateFor(q, t.track, t.label);
    var raw = t.track === "order" ? q.orderStatus
      : t.track === "payment" ? q.payStatus
        : t.track === "delivery" ? q.deliveryStatus
          : q.productionStatus;
    return {
      track: t.track,
      label: t.label,
      tone: statusTone(t.label, t.toneKind),
      dateLabel: day ? formatQuoteDate(day) : null,
      isSet: statusIsSet(raw, t.list),
    };
  });
}

/* One customer row matches a search the way its own cells read: the name, the
   id when it has one, the numbers, the address and the handles. The book's
   grouping already dropped the test quote, so nothing here can surface one. */
function customerRowMatches(group, term) {
  if (!term) return true;
  var hay = [group.displayName, group.customerId, group.address]
    .concat(group.contacts)
    .concat(group.socials.map(function (s) { return s.platform + "\n" + s.handle; }))
    .join("\n")
    .toLowerCase();
  return hay.indexOf(term) >= 0;
}

/* The directory row the quote list was opened from: the grouping key and the name
   to say out loud. A key no group holds is stale (its quote was deleted), so it
   reports no filter rather than emptying the list behind an invisible one; the
   caller filters by what this returns, never by `ui.custKey` itself. */
function buildCustomerFilter(groups, ui) {
  var key = String(ui.custKey || "");
  if (!key) return null;
  for (var i = 0; i < groups.length; i++) {
    if (groups[i].key === key) {
      return {
        key: key,
        name: groups[i].displayName || groups[i].customerId || "\u2014",
        isName: !groups[i].customerId,
      };
    }
  }
  return null;
}

/* The directory: one row per customer, from the one grouping rule. No re-sort —
   customerGroups already returns the name order — and no stored copy of any
   field, so the row is a view of the quotes under it. */
function buildCustomers(groups, ui) {
  var raw = String(ui.custSearch || "").trim();
  var term = raw.toLowerCase();
  var rows = groups
    .filter(function (group) { return customerRowMatches(group, term); })
    .map(function (group) {
      var value = 0;
      var latest = "";
      group.quotes.forEach(function (q) {
        value += quoteGrandTotal(q);
        var day = String(q && q.date || "");
        if (day > latest) latest = day;
      });
      return {
        key: group.key,
        customerId: group.customerId,
        name: group.displayName || group.customerId || "\u2014",
        quoteCount: group.quotes.length,
        valueLabel: money(value),
        lastQuoteLabel: latest ? formatQuoteDate(latest) : "\u2014",
        contactLabel: group.contacts.length ? group.contacts.join(", ") : "\u2014",
        addressLabel: group.address || "\u2014",
        social: group.socials,
      };
    });
  var empty = rows.length ? null
    : raw ? { kind: "no-match", search: raw } : { kind: "none" };
  return { empty: empty, rows: rows };
}

function parseCustSort(ui) {
  var mode = ui.custSort || "date-asc";
  var cut = mode.lastIndexOf("-");
  return {
    sortKey: cut < 0 ? "date" : mode.slice(0, cut),
    sortDir: cut < 0 ? "desc" : mode.slice(cut + 1),
  };
}

/**
 * Pure Orders panel snapshot (no DOM).
 */
export function ordersView(state, ui, opts) {
  var findProduct = opts.findProduct;
  var rates = opts.rates;
  var lineColorParts = opts.lineColorParts;
  var editingId = state && state.current ? state.current.id : null;

  var stats = recordStats(state || { quotes: [] });
  var money_ = quoteProfitSummary(
    quotesForCustomerBook((state && state.quotes) || []),
    findProduct,
    rates,
  );

  /* One grouping per snapshot: the rows a row click can pick and the filter that
     names it must never disagree about which quote belongs to which customer. */
  var groups = customerGroups((state && state.quotes) || []);
  var customerFilter = buildCustomerFilter(groups, ui);
  var filterKey = customerFilter ? customerFilter.key : "";
  /* What the list can hide is what it can show: the whole book, or the one
     customer a directory row opened — and never a test quote, which that row
     does not count. Another buyer's finished order is not a row this filter can
     reveal, so counting it would offer Show completed as a way out that empties
     the screen again. */
  var listed = (state && state.quotes) || [];
  if (filterKey) {
    listed = listed.filter(function (q) { return q.isTest !== true && customerKeyOf(q) === filterKey; });
  }
  var hiddenCompletedCount = ui.custShowCompleted === true ? 0 : listed.filter(isCompleted).length;
  var rows = visibleRecords(state || { quotes: [] }, ui, filterKey);
  var sort = parseCustSort(ui);

  var rowModels = rows.map(function (q) {
    var settled = isSettled(q);
    var issues = settled ? [] : quoteIssues(q, lineColorParts);
    return {
      id: q.id,
      editing: q.id === editingId,
      settled: settled,
      issueCount: issues.length,
      numberLabel: migrateQuoteNumber(q.number),
      buyer: q.buyer || "—",
      isTest: q.isTest === true,
      social: quoteSocialList(q, { blankWhenEmpty: false }),
      quoteDateLabel: formatQuoteDate(q.date),
      deliveryDateLabel: formatQuoteDate(q.deliveryDate) || "—",
      itemCount: recordItemCount(q),
      totalLabel: money(quoteGrandTotal(q)),
      statuses: buildStatuses(q),
    };
  });

  return {
    summary: {
      count: stats.count,
      totalLabel: money(stats.total),
      costLabel: money(money_.cost),
      costNotes: buildCostNotes(money_),
      profitLabel: money(money_.profit),
      profitIsLoss: money_.profit < 0,
    },
    month: buildMonth(state || { quotes: [] }, ui, opts),
    /* Which table the tab paints. Next to the toolbar, not inside it: the
       toolbar is the quote list's controls (search, completed filter, sort). */
    mode: ui.custMode === "customers" ? "customers" : "quotes",
    toolbar: {
      search: String(ui.custSearch || ""),
      showCompleted: ui.custShowCompleted === true,
      sortKey: sort.sortKey,
      sortDir: sort.sortDir,
    },
    empty: buildEmpty(state || { quotes: [] }, ui, rows, hiddenCompletedCount, filterKey, listed.length),
    rows: rowModels,
    customerFilter: customerFilter,
    customers: buildCustomers(groups, ui),
    hiddenCompletedCount: hiddenCompletedCount,
  };
}