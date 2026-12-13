/* The Overview section's numbers, computed once and read everywhere.

   These are plain numbers and plain records: no money strings, no day headings,
   no HTML. `view-overview.mjs` formats them; Orders, Calculator, Inventory and the
   tab chips call the same getters so one figure has one computation.

   The Overview panel is not the owner. Its snapshot (`shopViews.overview`) is
   null until that section has been opened, and it carries the panel's own view
   state, so a second section reading it would go blank or follow a filter that is
   not its own.

   Money rules are the stored ones: a practice quote is never money, and a month
   is the day its first payment landed (`quotePaymentMonthKey`).

   Getter names from the Overview plan, and their one owner. Three of them live
   with the rule they already belonged to, so this file cannot hold a second copy:
     monthMoneyByKey     shop-model.mjs        payment-day buckets, practice quotes dropped
     productionMetrics   view-production.mjs  waiting, scheduled, 7-day load
     stockTally          domain-inventory.mjs low, out, tracked colours
   The low-weight limit has one owner too: `warnGramsOf` in domain-inventory.mjs.
   Everything else the plan names is exported below, including `recentOrders`
   (the six newest saves). Two exports are extras the panels need: `shiftMonthKey`
   (month arithmetic). `monthBook`, `productionOf` and
   `stockOf` stay private: they only turn `state` into the arguments those owners
   take. */
import {
  lineProductLabel,
  monthLabelFromKey,
  monthMoneyByKey,
  quoteGrandTotal,
  quoteIsCompleted,
  quoteIssues,
  quoteLineCustomPrintFee,
  quoteLineTotal,
  quoteDisplayNumberFor,
  quotePaymentMonthKey,
  quotesForCustomerBook,
} from "./shop-model.mjs";
import { adWeeksNewestFirst, adsByMonth, adsSharePct } from "./domain-ads.mjs";
import { piecesForKeys, stockTally, warnGramsOf } from "./domain-inventory.mjs";
import { productionMetrics, stockPiecesForLine } from "./view-production.mjs";
import { todayISO } from "./quote-model.mjs";

/* ---- dates ---------------------------------------------------------------- */

/* "2026-12" moved by `delta` months. */
export function shiftMonthKey(key, delta) {
  var hit = /^(\d{4})-(\d{2})$/.exec(String(key || ""));
  if (!hit) return "";
  var index = Number(hit[1]) * 12 + (Number(hit[2]) - 1) + Number(delta || 0);
  var year = Math.floor(index / 12);
  var month = index - year * 12;
  return String(year) + "-" + String(month + 1).padStart(2, "0");
}

/* ---- money ---------------------------------------------------------------- */

function paidTotal(q) {
  var cents = 0;
  (Array.isArray(q && q.payments) ? q.payments : []).forEach(function (row) {
    var amount = Number(row && row.amount);
    if (amount > 0) cents += Math.round(amount * 100);
  });
  return cents / 100;
}

function monthIn(book, key) {
  return (book && book[key]) || { key: key, label: monthLabelFromKey(key), value: 0, cost: 0, profit: 0 };
}

/* The month book, built once per paint. The headline card, the six-month strip
   and the top-products list all read it; costing every month's quotes three times
   was the same answer bought three times. `quotes` is the practice-free list the
   book was built from, so the ranking reads the same records it read money from. */
function monthBook(state, opts) {
  var options = opts || {};
  var todayKey = String(options.todayISO || todayISO()).slice(0, 7);
  var quotes = quotesForCustomerBook(state && state.quotes);
  var book = monthMoneyByKey(quotes, options.findProduct, options.rates);
  return {
    todayKey: todayKey,
    lastKey: shiftMonthKey(todayKey, -1),
    today: monthIn(book, todayKey),
    last: monthIn(book, shiftMonthKey(todayKey, -1)),
    book: book,
    quotes: quotes,
  };
}

/* ---- orders --------------------------------------------------------------- */

/* Open means not completed, the same test the editor's lock uses. A practice
   quote is never money, so it is left out here as it is everywhere else. */
export function openOrderTally(state) {
  var out = { count: 0, value: 0, paid: 0, unpaid: 0 };
  quotesForCustomerBook(state && state.quotes).forEach(function (q) {
    if (quoteIsCompleted(q)) return;
    out.count += 1;
    out.value += quoteGrandTotal(q);
    out.paid += paidTotal(q);
  });
  out.unpaid = Math.max(0, out.value - out.paid);
  return out;
}

/* How many saved orders the panel lists.

   The newest saves, by the record's own `savedAt`: the same stamp the Orders row
   and the activity timeline read. Practice quotes are left out as they are
   everywhere else, and the number is the display number the editor prints, so an
   order reads the same here and in Orders. The total is the record's own grand
   total, never re-derived. */
var RECENT_ORDER_LIMIT = 6;

export function recentOrders(state) {
  var quotes = state && state.quotes;
  return quotesForCustomerBook(quotes)
    .filter(function (q) { return q && q.savedAt; })
    .sort(function (a, b) {
      if (a.savedAt === b.savedAt) return String(a.id).localeCompare(String(b.id));
      return a.savedAt < b.savedAt ? 1 : -1;
    })
    .slice(0, RECENT_ORDER_LIMIT)
    .map(function (q) {
      return {
        id: String(q.id || ""),
        number: quoteDisplayNumberFor(q, quotes),
        buyer: String(q.buyer || "").trim() || "No buyer",
        status: String(q.orderStatus || "Pending"),
        total: quoteGrandTotal(q),
        day: dayOf(q.savedAt),
        section: "orders",
      };
    });
}

/* Products priced as if labour were free. A real zero is a choice, but it is far
   more often a field that was never filled, so the count is a prompt. */
export function productLaborWarnings(state) {
  var count = 0;
  ((state && state.products) || []).forEach(function (p) {
    if (p && !(Number(p.laborCost) > 0)) count += 1;
  });
  return count;
}

/* What still needs a person, in three pools: `orders` is the Orders tab chip's
   own figure (open work with a missing colour or print text), `deliveredShort`
   is work already out whose ledger is short of its paper, and `products` is the
   free-labour count. The display rule lives once, in `view-overview.mjs`: the
   headline is `orders` alone, and the other two are named as their own clauses.
   No reader may sum the three, or the card and the chip would disagree. */
export function attentionCount(state, opts) {
  var lineColorParts = (opts && typeof opts.lineColorParts === "function")
    ? opts.lineColorParts
    : function () { return []; };
  var out = { orders: 0, deliveredShort: 0, products: productLaborWarnings(state) };
  ((state && state.quotes) || []).forEach(function (q) {
    if (!q) return;
    /* Open work only. A completed order is closed work: the Orders table hides
       every completed row by default (`visibleRecords`), so counting one here put
       a figure on the chip and the card that no row in the table answered — the
       section promised work the screen it points at could not show. It also could
       not be cleared from the board, whose schedule is shut on a closed order.
       `deliveredShort` below is the pool for work that is out but not closed. */
    if (!quoteIsCompleted(q) && quoteIssues(q, lineColorParts).length) out.orders += 1;
    if (q.deliveryStatus === "Delivered" && !quoteIsCompleted(q)) out.deliveredShort += 1;
  });
  return out;
}

/* ---- production, stock, ads ---------------------------------------------- */

/* The plan's `productionMetrics`, called with this section's options. */
function productionOf(state, opts) {
  return productionMetrics(state || { quotes: [], inputs: {} }, opts || {});
}

/* The plan's `stockTally`, with the low-weight limit resolved once. */
function stockOf(state) {
  var inputs = (state && state.inputs) || {};
  var filaments = Array.isArray(inputs.filaments) ? inputs.filaments : [];
  return stockTally((state && state.inventory) || {}, filaments, warnGramsOf(state));
}

/* Ad weeks grouped by the month their start day lands in, the buckets the
   Calculator reads. One build per paint serves the card and the six months. */
function adBuckets(state) {
  return adsByMonth(adWeeksNewestFirst(state && state.adWeeks));
}

function adSpend(buckets, monthKey) {
  var hit = buckets.find(function (bucket) { return bucket.month === monthKey; });
  return hit ? hit.total : 0;
}

/* Six months ending at `todayKey`, **oldest first**: July up to December. The
   table, the chart's axis and the month chips all read this one array, so the
   axis runs left to right like time does and the month the shop is in is the
   rightmost column. Money in, cost, profit and ad spend. A month with nothing in
   it stays a zero row, so the trend does not hide a gap.
   `opts.book` and `opts.adBuckets` are results a caller already built; pass them
   and neither the quotes nor the ad weeks are walked again. */
export function monthSeries(state, opts) {
  var options = opts || {};
  var todayKey = String(options.todayISO || todayISO()).slice(0, 7);
  var book = options.book || monthMoneyByKey(quotesForCustomerBook(state && state.quotes), options.findProduct, options.rates);
  var buckets = options.adBuckets || adBuckets(state);
  var rows = [];
  for (var back = 5; back >= 0; back -= 1) {
    var key = shiftMonthKey(todayKey, -back);
    var bucket = monthIn(book, key);
    var ads = adSpend(buckets, key);
    rows.push({
      key: key,
      label: bucket.label || monthLabelFromKey(key),
      value: bucket.value,
      cost: bucket.cost,
      profit: bucket.profit,
      ads: ads,
      sharePct: adsSharePct(ads, bucket.value),
    });
  }
  return rows;
}

/* ---- lists ---------------------------------------------------------------- */

/* Top products across the months named, by the revenue their lines carry. The
   Overview hands it the same six months the strip draws, so the ranking and the
   table above it answer for one span of time, and a month with no money simply
   adds nothing. A deleted product keeps the label it printed with, so its money
   does not vanish from the list. */
export function topProductsInMonths(state, monthKeys, opts) {
  var options = opts || {};
  var findProduct = typeof options.findProduct === "function" ? options.findProduct : function () { return null; };
  /* `opts.quotes` is the practice-free list a caller already resolved (the one the
     month book was built from), so the ranking does not filter the book again. */
  var quotes = Array.isArray(options.quotes) ? options.quotes : quotesForCustomerBook(state && state.quotes);
  var wanted = {};
  (Array.isArray(monthKeys) ? monthKeys : []).forEach(function (key) {
    if (key) wanted[String(key)] = true;
  });
  var byKey = {};
  var total = 0;
  quotes.forEach(function (q) {
    if (!q || !wanted[quotePaymentMonthKey(q)]) return;
    (Array.isArray(q.lines) ? q.lines : []).forEach(function (line) {
      if (!line) return;
      var qty = Math.max(0, Math.round(Number(line.qty) || 0));
      if (qty <= 0) return;
      var revenue = quoteLineTotal(line) + quoteLineCustomPrintFee(line);
      var name = String(lineProductLabel(line, findProduct) || "").trim() || "Unlisted product";
      var key = (line.productId ? String(line.productId) : "") + "\u001f" + name;
      if (!byKey[key]) byKey[key] = { name: name, pieces: 0, revenue: 0 };
      byKey[key].pieces += qty;
      byKey[key].revenue += revenue;
      total += revenue;
    });
  });
  return Object.keys(byKey)
    .map(function (key) {
      var row = byKey[key];
      return {
        name: row.name,
        pieces: row.pieces,
        revenue: row.revenue,
        sharePct: total > 0 ? (row.revenue / total) * 100 : 0,
      };
    })
    .sort(function (a, b) {
      if (a.revenue !== b.revenue) return b.revenue - a.revenue;
      return a.name.localeCompare(b.name);
    })
    .slice(0, 5);
}

/* ---- filament use --------------------------------------------------------- */

/* The filament the book uses most, and **every** colour of it that carries grams.

   Every colour, not the heaviest three: the card draws a pie, and a pie that
   named three of fifteen colours would leave half the circle with no owner. The
   panel prints the heaviest few by name and the rest as one muted wedge, so the
   wedges close the circle and the numbers still add up.

   The grams are the pieces' grams, from the same builder Inventory deducts with
   (`stockPiecesForLine` + `piecesForKeys`), so this card and the stock strip
   cannot disagree. Every stored order counts, open and completed alike, because a
   spool is chosen over a season and not over a month; a practice quote is never
   used work. A line whose product has left the catalog, or whose colour the
   library no longer holds, cannot be weighed: its pieces come back `unmatched`
   and stay out, the same limit the stock strip has. Returns null when no line can
   be weighed at all. */
export function filamentColors(state, opts) {
  var options = opts || {};
  var partsOf = typeof options.lineColorParts === "function"
    ? options.lineColorParts
    : function () { return []; };
  var findProduct = typeof options.findProduct === "function" ? options.findProduct : function () { return null; };
  var filaments = (state && state.inputs && Array.isArray(state.inputs.filaments))
    ? state.inputs.filaments
    : [];
  var findFilament = function (id) {
    for (var i = 0; i < filaments.length; i += 1) {
      if (filaments[i] && filaments[i].id === id) return filaments[i];
    }
    return null;
  };
  var byMaterial = {};
  var materials = [];
  quotesForCustomerBook(state && state.quotes).forEach(function (q) {
    (Array.isArray(q.lines) ? q.lines : []).forEach(function (line) {
      if (!line) return;
      var pieces = stockPiecesForLine(line, partsOf, findProduct, findFilament);
      /* `piecesForKeys` keeps one row per print key and drops a piece with no
         quantity, so only the keys are gathered here. */
      var keys = pieces
        .map(function (piece) { return piece && piece.key; })
        .filter(function (key) { return typeof key === "string"; });
      if (!keys.length) return;
      var product = line.productId ? findProduct(line.productId) : null;
      piecesForKeys(pieces, keys, product, filaments).items.forEach(function (item) {
        var grams = Number(item.grams) || 0;
        if (!(grams > 0)) return;
        if (!byMaterial[item.materialId]) {
          byMaterial[item.materialId] = {
            materialId: item.materialId,
            name: item.materialName,
            grams: 0,
            colors: {},
            order: [],
          };
          materials.push(byMaterial[item.materialId]);
        }
        var material = byMaterial[item.materialId];
        material.grams += grams;
        if (!material.colors[item.colorId]) {
          material.colors[item.colorId] = {
            colorId: item.colorId,
            name: item.colorName,
            hex: item.hex,
            grams: 0,
          };
          material.order.push(item.colorId);
        }
        material.colors[item.colorId].grams += grams;
      });
    });
  });
  if (!materials.length) return null;
  materials.sort(function (a, b) {
    if (a.grams !== b.grams) return b.grams - a.grams;
    return String(a.name).localeCompare(String(b.name));
  });
  var top = materials[0];
  var colors = top.order.map(function (id) { return top.colors[id]; });
  colors.sort(function (a, b) {
    if (a.grams !== b.grams) return b.grams - a.grams;
    return String(a.name).localeCompare(String(b.name));
  });
  return {
    materialId: top.materialId,
    name: top.name,
    grams: top.grams,
    colorCount: colors.length,
    /* Every colour, heaviest first. The card draws a pie from these, and a pie
       that held three of fifteen colours would leave most of the circle with no
       owner; the panel folds the tail of the list into one row, not this getter. */
    colors: colors.map(function (row) {
      return {
        colorId: row.colorId,
        name: row.name,
        hex: row.hex,
        grams: row.grams,
        sharePct: top.grams > 0 ? (row.grams / top.grams) * 100 : 0,
      };
    }),
  };
}

function dayOf(value) {
  return String(value || "").slice(0, 10);
}

/* How many dated facts the list carries.

   A timeline of dated facts, not an audit log: `app_state` is one row with no
   history, so an edit that leaves no dated record (a rename, a rate change)
   cannot appear here. */
var ACTIVITY_LIMIT = 8;

export function recentActivity(state) {
  var events = [];
  ((state && state.invoices) || []).forEach(function (inv) {
    if (!inv) return;
    events.push({
      kind: "invoice",
      at: String(inv.issuedAt || ""),
      title: String(inv.buyer || "").trim() || "No buyer",
      detail: String(inv.number || ""),
      amount: Number(inv.total) || 0,
      section: "invoices",
    });
  });
  quotesForCustomerBook(state && state.quotes).forEach(function (q) {
    (Array.isArray(q.payments) ? q.payments : []).forEach(function (row) {
      if (!row || !row.date) return;
      events.push({
        kind: "payment",
        at: String(row.date),
        title: String(q.buyer || "").trim() || "No buyer",
        detail: String(q.number || ""),
        amount: Number(row.amount) || 0,
        section: "orders",
      });
    });
    if (q.savedAt) {
      events.push({
        kind: "order",
        at: String(q.savedAt),
        title: String(q.buyer || "").trim() || "No buyer",
        detail: String(q.number || ""),
        amount: quoteGrandTotal(q),
        section: "orders",
      });
    }
  });
  ((state && state.inventory && state.inventory.movements) || []).forEach(function (move) {
    if (!move || move.kind !== "receive") return;
    events.push({
      kind: "receive",
      at: String(move.at || ""),
      title: [String(move.materialName || "").trim(), String(move.colorName || "").trim()]
        .filter(Boolean)
        .join(" \u00b7 "),
      detail: String(move.deltaGrams || 0) + " g",
      amount: 0,
      section: "inventory",
    });
  });
  return events
    .filter(function (event) { return !!event.at; })
    .sort(function (a, b) {
      if (a.at === b.at) return a.kind.localeCompare(b.kind);
      return a.at < b.at ? 1 : -1;
    })
    .slice(0, ACTIVITY_LIMIT)
    .map(function (event) {
      return {
        kind: event.kind,
        day: dayOf(event.at),
        title: event.title,
        detail: event.detail,
        amount: event.amount,
        section: event.section,
      };
    });
}

/* ---- the whole answer ----------------------------------------------------- */

export function overviewMetrics(state, opts) {
  var options = opts || {};
  var today = String(options.todayISO || todayISO());
  var money = monthBook(state, { todayISO: today, findProduct: options.findProduct, rates: options.rates });
  var buckets = adBuckets(state);
  var ads = adSpend(buckets, money.todayKey);
  /* Built once and read twice: the strip draws these rows and the ranking counts
     the same months, so the two panels cannot answer for different windows. */
  var months = monthSeries(state, {
    todayISO: today,
    findProduct: options.findProduct,
    rates: options.rates,
    book: money.book,
    adBuckets: buckets,
  });
  return {
    month: money.today,
    lastMonth: money.last,
    monthKey: money.todayKey,
    lastMonthKey: money.lastKey,
    openOrders: openOrderTally(state),
    attention: attentionCount(state, options),
    production: productionOf(state, options),
    stock: stockOf(state),
    ads: { total: ads, sales: money.today.value, sharePct: adsSharePct(ads, money.today.value) },
    months: months,
    /* Five rows per month, each month's own line money as its own share, so the
       card's month chip answers for one month and does not mix a season's totals
       into one ranking. `money` rides along so the chip can say which months have
       nothing to rank without re-reading the month strip. */
    topProductsByMonth: months.map(function (row) {
      return {
        key: row.key,
        label: row.label,
        money: row.value,
        rows: topProductsInMonths(state, [row.key], {
          findProduct: options.findProduct,
          quotes: money.quotes,
        }),
      };
    }),
    filamentColors: filamentColors(state, {
      findProduct: options.findProduct,
      lineColorParts: options.lineColorParts,
    }),
    activity: recentActivity(state),
    recentOrders: recentOrders(state),
  };
}
