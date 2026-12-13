/* Display snapshot for the Overview section. Descriptors only: the numbers come
   from `overview-metrics.mjs`, and this file puts the shop's money and day words
   on them. No DOM, no writes, no second computation of a figure another section
   shows. */
import { money, nf } from "./dom.mjs";
import { gramsLoose } from "./display-format.mjs";
import { monthLabelFromKey } from "./shop-model.mjs";
import { overviewMetrics } from "./overview-metrics.mjs";

var DAY_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/* "2026-12-10" as "10 Dec 2026"; anything else is shown as it came. */
function dayLabel(iso) {
  var hit = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "").slice(0, 10));
  if (!hit) return String(iso || "");
  var month = DAY_MONTHS[Number(hit[2]) - 1];
  return month ? Number(hit[3]) + " " + month + " " + hit[1] : String(iso);
}

/* A percentage with one decimal, and no "-0.0%". */
function pctLabel(value) {
  var rounded = Math.round(Number(value) * 10) / 10;
  return (rounded > 0 ? "+" : "") + nf(rounded, rounded % 1 ? 1 : 0) + "%";
}

function plural(n, one, many) {
  return n + " " + (n === 1 ? one : many);
}

/* "December 2026" is too wide for a month chip or a chart axis, so both read
   "Dec" from here: one shortening, so the chip and the axis cannot disagree. */
function shortMonthName(label) {
  return String(label || "").split(" ")[0].slice(0, 3);
}

/* How many colours the legend names beside the pie. A spool can hold fifteen
   colours, and fifteen legend rows do not fit beside one circle: the pie keeps a
   wedge per colour (so the circle is the whole spool), the legend names the
   heaviest few, and the rest is one muted row whose grams are the remainder. */
var PIE_NAMED_COLORS = 5;

/* One colour row as the legend prints it. */
function colourRow(row) {
  return {
    colorId: row.colorId,
    name: row.name,
    hex: row.hex,
    grams: row.grams,
    gramsLabel: gramsLoose(row.grams),
    sharePct: row.sharePct,
    shareLabel: nf(row.sharePct, 1) + "%",
  };
}

/* A colour whose library record carries no hex still needs a wedge: the chart
   tone is the shop's own neutral for "a colour we cannot name". */
function colourHex(row) {
  return row.hex || "var(--chart-1)";
}

/* The filament card: the named colours, the folded remainder, and the pie.

   `pieGradient` is a `conic-gradient(...)` string built from these very shares —
   each wedge starts where the last ended, so the circle closes and a reader can
   check a legend row against its wedge. No chart library: the months chart on this
   same panel is plain CSS, and a pie is one gradient. A colour keeps the library's
   own hex, which is the same swatch the Stock card paints. */
function filamentCard(use) {
  var named = use.colors.slice(0, PIE_NAMED_COLORS);
  var rest = use.colors.slice(PIE_NAMED_COLORS);
  var rows = named.map(colourRow);
  var restGrams = rest.reduce(function (sum, row) { return sum + row.grams; }, 0);
  var restPct = use.grams > 0 ? (restGrams / use.grams) * 100 : 0;
  /* Each wedge starts where the last ended, and each share is measured against
     the same total, so the stops close the circle by construction — pinned by the
     "equal thirds" test, which reads 0 → 33.33 → 66.67 → 100.00 out of the
     gradient. The legend prints the same shares, so a reader can check a row
     against its wedge. */
  var wedges = rows.map(function (row) { return { hex: colourHex(row), pct: row.sharePct }; });
  if (rest.length) wedges.push({ hex: "var(--muted-foreground)", pct: restPct });
  var stops = [];
  var at = 0;
  wedges.forEach(function (wedge) {
    var next = at + wedge.pct;
    stops.push(wedge.hex + " " + nf(at, 2) + "% " + nf(next, 2) + "%");
    at = next;
  });
  /* The tail is one muted row: it is where fifteen colours became six, so it says
     how many it holds rather than naming five rows nobody can find in the pie. */
  if (rest.length) {
    rows.push({
      colorId: "",
      name: plural(rest.length, "other colour", "other colours"),
      hex: "",
      grams: restGrams,
      gramsLabel: gramsLoose(restGrams),
      sharePct: restPct,
      shareLabel: nf(restPct, 1) + "%",
      folded: true,
    });
  }
  return {
    materialId: use.materialId,
    name: use.name,
    grams: use.grams,
    gramsLabel: gramsLoose(use.grams),
    colorCount: use.colorCount,
    colorLabel: plural(use.colorCount, "colour", "colours"),
    legend: rows,
    /* A colour with no hex in the library still needs a wedge; the chart tone is
       the shop's own neutral for "a colour we cannot name". */
    pieGradient: "conic-gradient(" + stops.join(", ") + ")",
    /* The circle's own words, for a reader that cannot see it: every colour and
       its share, folded ones included. */
    pieLabel: use.colors.length + " colours of " + use.name + " across " + gramsLoose(use.grams),
  };
}

/* The product tones a ranking row can wear. Five separate hues (`--product-1…5`
   in `styles/shadcn.css`), not the `--chart-*` ramp: those five tokens are
   lightness steps of one cyan, which reads as "the same product, shaded" when two
   rows wear neighbours. */
var PRODUCT_TONES = [
  "var(--product-1)",
  "var(--product-2)",
  "var(--product-3)",
  "var(--product-4)",
  "var(--product-5)",
];

/* The tone a product wears, by its place in the month's ranking: the top product
   is always `--chart-1`, the fifth always `--chart-5`, so two rows of one month
   can never share a colour and a reader learns the order by colour.

   The cost, said plainly: a product whose rank changes between months wears a
   different tone in each. Stability across months was the other candidate and it
   loses here — five tones and up to five rows means a stable hash collides inside
   a month, and two rows of one chart wearing the same colour is the exact thing
   this is for. Rank is the only ordering the ranking has to offer. */
function productTone(index) {
  return PRODUCT_TONES[index % PRODUCT_TONES.length];
}

/* The change against last month, in words the card can print under the figure. */
function changeLabel(month, lastMonth) {
  if (!(lastMonth.value > 0)) return "no money in " + lastMonth.label;
  var change = ((month.value - lastMonth.value) / lastMonth.value) * 100;
  return pctLabel(change) + " vs " + lastMonth.label;
}

/**
 * @param {object} state
 * @param {object} [opts]
 * @param {function} [opts.findProduct]
 * @param {object} [opts.rates] deriveRates result
 * @param {function} [opts.lineColorParts]
 * @param {string} [opts.todayISO]
 */
export function overviewView(state, opts) {
  var options = opts || {};
  var m = overviewMetrics(state, options);
  var monthName = m.month.label || monthLabelFromKey(m.monthKey);

  /* The headline is the Orders chip's figure, never a sum: the chip counts open
     orders with a missing colour or text, and the card must show that same number.
     The delivered-short pool is a clause of its own, so a reader cannot take it for
     part of the headline or for a disagreement with the chip. Empty pools are left
     out of this line.

     The free-labour count is its own line (`labourLabel`), printed even at zero:
     a product priced with no labour is easy to miss, so the card always states the
     count instead of dropping the quiet case. */
  var attentionNote = [
    plural(m.attention.orders, "order", "orders") + " missing colour or text",
    m.attention.deliveredShort
      ? plural(m.attention.deliveredShort, "delivered order", "delivered orders") +
        ", ledger short"
      : "",
  ]
    .filter(Boolean)
    .join(" \u00b7 ");
  var labourNote = plural(
    m.attention.products,
    "product has no labour cost",
    "products have no labour cost",
  );

  var headline = [
    {
      key: "money",
      label: "Money in",
      monthKey: m.monthKey,
      value: m.month.value,
      valueLabel: money(m.month.value),
      subLabel: changeLabel(m.month, m.lastMonth),
      tone: "",
      section: "orders",
    },
    {
      key: "profit",
      label: "Profit",
      monthKey: m.monthKey,
      value: m.month.profit,
      cost: m.month.cost,
      valueLabel: money(m.month.profit),
      /* Cost is recomputed from today's recipes and rates, not stored, so the card
         says which figure it means. */
      subLabel: money(m.month.cost) + " cost at today's rates",
      tone: m.month.profit < 0 ? "off" : "",
      section: "orders",
    },
    {
      key: "open",
      label: "Open orders",
      value: m.openOrders.count,
      unpaid: m.openOrders.unpaid,
      valueLabel: String(m.openOrders.count),
      subLabel: money(m.openOrders.value) + " open \u00b7 " + money(m.openOrders.unpaid) + " unpaid",
      tone: "",
      section: "orders",
    },
    {
      key: "attention",
      label: "Needs attention",
      value: m.attention.orders,
      deliveredShort: m.attention.deliveredShort,
      products: m.attention.products,
      valueLabel: String(m.attention.orders),
      subLabel: attentionNote,
      labourLabel: labourNote,
      /* Any pool is work for a person, so the count is not the only reason to
         look; the figure still reads as the chip's own figure. */
      tone: m.attention.orders || m.attention.deliveredShort || m.attention.products ? "mid" : "",
      section: "orders",
    },
  ];

  var pulse = [
    {
      key: "production",
      label: "Production",
      waiting: m.production.waiting,
      scheduled: m.production.scheduled,
      loadOk: m.production.loadOk,
      /* These words do not change with the count, so no plural helper. */
      valueLabel: m.production.waiting + " waiting \u00b7 " + m.production.scheduled + " scheduled",
      subLabel: m.production.loadLabel + " booked next 7 days",
      tone: m.production.loadOk ? "" : "mid",
      section: "production",
    },
    {
      key: "stock",
      label: "Stock",
      low: m.stock.low,
      out: m.stock.out,
      tracked: m.stock.tracked,
      valueLabel: m.stock.low + " low \u00b7 " + m.stock.out + " out",
      subLabel: plural(m.stock.tracked, "tracked colour", "tracked colours"),
      tone: m.stock.out ? "off" : m.stock.low ? "mid" : "",
      section: "inventory",
    },
    {
      key: "ads",
      label: "Ads",
      monthKey: m.monthKey,
      value: m.ads.total,
      sharePct: m.ads.sharePct,
      sales: m.ads.sales,
      valueLabel: money(m.ads.total),
      subLabel: m.ads.sales > 0
        ? nf(m.ads.sharePct, 1) + "% of " + monthName + " sales"
        : "no sales in " + monthName,
      tone: "",
      section: "calculator",
    },
  ];

  var maxValue = 0;
  m.months.forEach(function (row) {
    if (row.value > maxValue) maxValue = row.value;
  });

  return {
    monthKey: m.monthKey,
    lastMonthKey: m.lastMonthKey,
    monthName: monthName,
    headline: headline,
    pulse: pulse,
    /* The raw figures ride beside the printed ones, so a caller that needs a
       number (a filter, a test, a future card) does not parse "\u20b12,000.00". */
    openOrders: m.openOrders,
    attention: m.attention,
    production: m.production,
    stock: m.stock,
    ads: m.ads,
    months: m.months.map(function (row) {
      return {
        key: row.key,
        label: row.label,
        /* One shortening for the axis and the chips, so a month reads the same in
           both places. */
        shortLabel: shortMonthName(row.label),
        value: row.value,
        cost: row.cost,
        profit: row.profit,
        ads: row.ads,
        sharePct: row.sharePct,
        valueLabel: money(row.value),
        costLabel: money(row.cost),
        profitLabel: money(row.profit),
        profitIsLoss: row.profit < 0,
        adsLabel: money(row.ads),
        shareLabel: row.value > 0 ? nf(row.sharePct, 1) + "%" : "\u2014",
        barPct: maxValue > 0 ? Math.round((row.value / maxValue) * 100) : 0,
        /* The column's two bands: the cost at the bottom and the profit on top,
           each as its share of that month's money, so their heights add up to the
           whole column. A month with no money has no column. */
        costSharePct: row.value > 0 ? (row.cost / row.value) * 100 : 0,
        profitSharePct: row.value > 0 ? (row.profit / row.value) * 100 : 0,
        current: row.key === m.monthKey,
      };
    }),
    /* One row set per month, newest first, so the card's month chip answers for
       one month and the numbers under a chip answer for that month alone. The
       label is the month strip's own, so the chip and the table cannot disagree. */
    productsByMonth: m.topProductsByMonth.map(function (month) {
      var strip = m.months.find(function (row) { return row.key === month.key; });
      var label = (strip && strip.label) || monthLabelFromKey(month.key);
      return {
        key: month.key,
        label: label,
        shortLabel: shortMonthName(label),
        money: month.money,
        moneyLabel: money(month.money),
        rows: month.rows.map(function (row, index) {
          return {
            /* Each ranked row's own tone: five rows, five tones, so the bars and
               swatches below say which product is which by colour. */
            tone: productTone(index),
            name: row.name,
            pieces: row.pieces,
            revenue: row.revenue,
            sharePct: row.sharePct,
            piecesLabel: plural(row.pieces, "pc", "pcs"),
            shareLabel: nf(row.sharePct, 1) + "%",
          };
        }),
      };
    }),
    /* The filament the book uses most. Every colour of it is in the pie, in the
       colour's own hex, so the circle is the whole spool; the legend prints the
       heaviest few by name and folds the rest into one row, because fifteen names
       beside a pie do not fit and the wedges already show them. */
    filamentColors: m.filamentColors ? filamentCard(m.filamentColors) : null,
    /* The newest saved orders, one row each: the record's own number, buyer,
       grand total and stored status word. A press opens Orders. */
    recentOrders: m.recentOrders.map(function (row) {
      return {
        id: row.id,
        numberLabel: row.number || "\u2014",
        buyer: row.buyer,
        statusLabel: row.status || "\u2014",
        totalLabel: money(row.total),
        dayLabel: dayLabel(row.day),
        section: row.section,
      };
    }),
    activity: m.activity.map(function (row) {
      return {
        kind: row.kind,
        day: row.day,
        amount: row.amount,
        dayLabel: dayLabel(row.day),
        title: row.title || "\u2014",
        detail: row.detail,
        amountLabel: row.amount > 0 ? money(row.amount) : "",
        section: row.section,
      };
    }),
    /* The limit of what this section can say, printed once instead of implied. */
    activityNote:
      "A timeline of dated records, not an edit log: a rename or a rate change leaves no dated entry, so it cannot appear here.",
  };
}
