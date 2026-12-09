/* Display snapshot for the Calculator tab. Rate labels come from deriveRates /
   printerPerHour; writes stay in the blob. */
import { money, nf } from "./dom.mjs";
import {
  filamentsFromInputs,
  printersFromInputs,
  printerPerHour,
  quoteSalesByDpMonth,
} from "./shop-model.mjs";
import { adsByMonth, adsSharePct, adWeeksNewestFirst } from "./domain-ads.mjs";

var MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/* "2026-12" as a shop reads it, with the raw month as the fallback so a bad
   stored key shows rather than disappears. */
function monthLabel(month) {
  var hit = /^(\d{4})-(\d{2})$/.exec(String(month || ""));
  if (!hit) return String(month || "");
  var name = MONTH_NAMES[Number(hit[2]) - 1];
  return name ? name + " " + hit[1] : String(month);
}

var FIELD_DEFS = [
  { key: "wastePct", group: "loss", label: "Waste / purge", tip: "%", step: "0.1", min: 0, money: false, suf: "%" },
  { key: "failurePct", group: "loss", label: "Failure / reprint", tip: "%", step: "0.1", min: 0, money: false, suf: "%" },
  { key: "kwh", group: "machine", label: "Electricity", tip: "per kWh", step: "0.01", min: 0, money: true, suf: "/kWh" },
  {
    key: "capacityHoursPerDay",
    group: "machine",
    label: "Production hours a day",
    tip: "per calendar day",
    step: "0.5",
    min: 0.5,
    money: false,
    suf: "h",
  },
  { key: "targetMarkupPct", group: "pricing", label: "Target markup", tip: "%", step: "1", min: 0, max: 999, money: false, suf: "%" },
  {
    key: "taxPct",
    group: "pricing",
    label: "Percentage tax",
    tip: "% of selling price",
    step: "0.1",
    min: 0,
    max: 99,
    money: false,
    suf: "%",
  },
  {
    key: "platformFeePct",
    group: "pricing",
    label: "Selling platform fee",
    tip: "% of selling price",
    step: "0.1",
    min: 0,
    max: 99,
    money: false,
    suf: "%",
  },
  {
    key: "platformFixedFee",
    group: "pricing",
    label: "Fixed platform / payment fee",
    tip: "per unit",
    step: "1",
    min: 0,
    money: true,
    suf: "/pc",
  },
  {
    key: "promoPct",
    group: "pricing",
    label: "Discount / promo",
    tip: "% off listed price",
    step: "0.1",
    min: 0,
    max: 99,
    money: false,
    suf: "%",
  },
  {
    key: "wholesaleDiscountPct",
    group: "pricing",
    label: "Wholesale discount from retail",
    tip: "%, 0 hides wholesale",
    step: "1",
    min: 0,
    max: 99,
    money: false,
    suf: "%",
  },
];

var PANEL_META = {
  machine: {
    title: "Machine",
    sub: "Electricity and printer profiles",
    tipLines: [
      "Machine time = print hours × (watts ÷ 1000 × ₱/kWh + printer price ÷ useful life + maintenance per hour).",
      "Electricity is the shop rate. Each printer stores its own power, purchase price, useful life, and maintenance. A product names the printer its minutes use.",
    ],
    note: "Electricity above is the shop rate for every printer. Each block below is one printer: power, purchase price, useful life, and maintenance.",
  },
  loss: {
    title: "Production Loss",
    sub: "Waste and reprint allowance",
    tipLines: [
      "Waste is added only to per-piece grams. Grams marked This batch are the slicer total and are not increased.",
      "Failure = (material + machine time + labor) × failure%, and only when every planned piece succeeded. It does not apply to design, hardware, finishing, packaging, or other.",
    ],
    note: "",
  },
  pricing: {
    title: "Pricing",
    sub: "Target markup and tax",
    tipLines: [
      "One-piece cost adds design, hardware, finishing, packaging, and other on top of material, machine time, labor, and failure. Packaging wraps one finished piece. Packing on a quotation is the charge for the whole order.",
      "Suggested selling price starts from that cost, applies the target markup after tax, the platform fee, and any promo, and adds the fixed fee. Round price on the product rounds to the nearest whole amount. It is off until checked.",
      "Wholesale, when it is set, is the ₱5 price minus the wholesale discount. The product card does not show it.",
    ],
    note: "Changes reprice every product instantly, and each product reprices from them right away. Use Reset to defaults to return every rate to the shop's standard figures. Orders already placed keep the price the buyer agreed; their cost is recorded when you press Save rates.",
  },
};

var PANEL_ORDER = ["machine", "loss", "pricing"];

var PRINTER_FIELD_DEFS = [
  { key: "watts", label: "Power", step: "1", min: 0, money: false, suf: "W" },
  /* What it really pulls while printing. Blank means nobody measured it, and the
     nameplate Power above is used; energy and its pesos are computed from this. */
  { key: "avgWatts", label: "Average draw", tip: "measured W; blank uses Power", step: "1", min: 0, money: false, suf: "W" },
  { key: "purchasePrice", label: "Price", step: "100", min: 0, money: true, suf: "" },
  { key: "lifeHours", label: "Useful life", step: "100", min: 1, money: false, suf: "h" },
  { key: "maintPerHour", label: "Maintenance", step: "0.1", min: 0, money: true, suf: "/h" },
];

function pctDigits(n) {
  return Number(n) % 1 ? 1 : 0;
}

function pricingWarning(rates) {
  if (!rates) return null;
  if (rates.priceImpossible) {
    return {
      kind: "impossible",
      title: "No price can hit this target.",
      body:
        "Platform fee " +
        nf(rates.feePct, pctDigits(rates.feePct)) +
        "% + tax " +
        nf(rates.taxPct, pctDigits(rates.taxPct)) +
        "% = " +
        nf(rates.takeTotal, pctDigits(rates.takeTotal)) +
        "%. Once those reach 100% nothing is left to cover cost, so the price is not shown. Lower a rate to fix this.",
    };
  }
  if (rates.thinTake) {
    var left = 100 - rates.takeTotal;
    return {
      kind: "thinTake",
      title: "Fees leave little room for cost.",
      body:
        "Platform fee " +
        nf(rates.feePct, pctDigits(rates.feePct)) +
        "% + tax " +
        nf(rates.taxPct, pctDigits(rates.taxPct)) +
        "% = " +
        nf(rates.takeTotal, pctDigits(rates.takeTotal)) +
        "%, leaving " +
        nf(left, pctDigits(left)) +
        "% of the selling price before markup. At 100% no price can hit target.",
    };
  }
  return null;
}

function fieldSnapshot(def, inputs) {
  var raw = inputs && inputs[def.key];
  var value = raw == null || raw === "" ? "" : String(raw);
  return {
    key: def.key,
    label: def.label,
    tip: def.tip || "",
    step: def.step,
    min: def.min,
    max: def.max,
    money: !!def.money,
    suf: def.suf || "",
    value: value,
  };
}

function printerSnapshot(printer, kwh, open, canRemove) {
  var fields = PRINTER_FIELD_DEFS.map(function (def) {
    var raw = printer[def.key];
    return {
      key: def.key,
      label: def.label,
      step: def.step,
      min: def.min,
      money: !!def.money,
      suf: def.suf || "",
      value: raw == null || raw === "" ? "" : String(raw),
    };
  });
  return {
    id: printer.id,
    name: String(printer.name || ""),
    open: open !== false,
    canRemove: !!canRemove,
    fields: fields,
    rateValueLabel: money(printerPerHour(printer, kwh)),
    rateSuffix: "per print-hour",
  };
}

/**
 * @param {object} state
 * @param {object} [_ui] unused; kept for peel symmetry with other view-* builders
 * @param {object} [opts]
 * @param {object} [opts.rates] deriveRates / tabRates result
 * @param {object} [opts.panelFolds] { machine|loss|pricing: boolean } — open unless false
 * @param {object} [opts.printerFolds] { [printerId]: boolean } — open unless false
 * @param {string} [opts.selectPrinterNameId]
 */
export function calculatorView(state, _ui, opts) {
  var options = opts || {};
  var inputs = (state && state.inputs) || {};
  var rates = options.rates || {};
  var panelFolds = options.panelFolds || {};
  var printerFolds = options.printerFolds || {};
  var filaments = Array.isArray(rates.filaments) ? rates.filaments : filamentsFromInputs(inputs);
  var printers = Array.isArray(rates.printers) && rates.printers.length
    ? rates.printers
    : printersFromInputs(inputs);
  var kwh = rates.kwh != null ? rates.kwh : inputs.kwh;
  var materialsCount = filaments.length;
  var machineLabel = printers.length > 1
    ? printers.length + " printers"
    : money(rates.perHour != null ? rates.perHour : (printers[0] ? printerPerHour(printers[0], kwh) : 0)) + "/h";

  var selectPrinterNameId = options.selectPrinterNameId ? String(options.selectPrinterNameId) : "";
  var selectHit = false;
  var canRemove = printers.length > 1;
  var printerCards = printers.map(function (printer) {
    if (printer.id === selectPrinterNameId) selectHit = true;
    return printerSnapshot(
      printer,
      kwh,
      printerFolds[printer.id] !== false,
      canRemove,
    );
  });

  var panels = PANEL_ORDER.map(function (id) {
    var meta = PANEL_META[id];
    var fields = FIELD_DEFS.filter(function (f) { return f.group === id; }).map(function (def) {
      return fieldSnapshot(def, inputs);
    });
    var panel = {
      id: id,
      title: meta.title,
      sub: meta.sub,
      tipLines: meta.tipLines.slice(),
      note: meta.note,
      open: panelFolds[id] !== false,
      fields: fields,
    };
    if (id === "machine") {
      panel.printers = printerCards;
      panel.addPrinterLabel = "Add printer";
    }
    if (id === "pricing") {
      panel.warning = pricingWarning(rates);
    }
    return panel;
  });

  return {
    intro:
      "Machine, production loss, and pricing. The Machine card keeps one electricity rate for the shop and one block of rates for each printer. Labor is a cost on each product, per piece or for the batch. Spool prices live on Materials. A product records each material and its grams, the print time, and which printer those minutes use. The quotation shows that production and the price calculated from these rates.",
    strip: {
      materialsCount: materialsCount,
      materialsLabel: String(materialsCount),
      machineLabel: machineLabel,
    },
    panels: panels,
    /* Advertising is kept beside the panels, not in one: it is not a rate, no
       product reads it, and a week's month is its payment day's month. The rows
       are the stored weeks (newest first) and the months are derived from them,
       so a corrected amount changes its month's total without a second record. */
    ads: adsSnapshot(state),
    selectPrinterNameId: selectHit ? selectPrinterNameId : "",
  };
}

function adsSnapshot(state) {
  var weeks = adWeeksNewestFirst(state && state.adWeeks);
  var months = adsByMonth(weeks);
  /* Sales are read, never stored: the same monthly figure the Orders header
     shows (money in, by the day its first payment landed), so the two screens
     cannot disagree about what a month earned. */
  var salesByMonth = quoteSalesByDpMonth(state && state.quotes);
  return {
    title: "Ads",
    sub: "Bought by the week, billed to the day it is paid",
    note:
      "A week starts on the day it is paid and is accounted to that day's month, so a week running into the next month is still billed once. Amounts here are a shop cost and never change a product's price or a saved quote.",
    addLabel: "Add week",
    emptyLabel: "No ads yet. Add the week you paid for and its amount.",
    totalLabel: money(weeks.reduce(function (sum, week) { return sum + week.amount; }, 0)),
    weeks: weeks.map(function (week) {
      return {
        id: week.id,
        start: week.start,
        end: week.end,
        amount: week.amount,
        amountLabel: money(week.amount),
        startLabel: monthLabel(adMonthOfWeek(week)) + " · paid " + week.start,
      };
    }),
    months: months.map(function (bucket) {
      var sales = Number(salesByMonth[bucket.month]) || 0;
      var share = adsSharePct(bucket.total, sales);
      return {
        month: bucket.month,
        label: monthLabel(bucket.month),
        total: bucket.total,
        totalLabel: money(bucket.total),
        weeksLabel: bucket.weeks.length + (bucket.weeks.length === 1 ? " week" : " weeks"),
        sales: sales,
        salesLabel: money(sales),
        sharePct: share,
        shareLabel: sales > 0 ? share.toFixed(1) + "% of sales" : "no sales yet",
      };
    }),
  };
}

function adMonthOfWeek(week) {
  return String((week && week.start) || "").slice(0, 7);
}
