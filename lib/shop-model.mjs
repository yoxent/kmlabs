export function num(v, fallback) {
  var n = typeof v === "number" ? v : parseFloat(v);
  return isFinite(n) ? n : fallback;
}

export function nonNeg(v) {
  return Math.max(0, num(v, 0));
}

export function priceFromUnit(unit, rates) {
  var r = rates || {};
  var marginPct = Math.min(99, Math.max(0, num(r.marginPct, 0)));
  var taxPct = Math.min(99, Math.max(0, num(r.taxPct, 0)));
  var feePct = Math.min(99, Math.max(0, num(r.feePct, 0)));
  var promoPct = Math.min(99, Math.max(0, num(r.promoPct, 0)));
  var wholesalePct = Math.min(99, Math.max(0, num(r.wholesalePct, 0)));
  var fixedFee = Math.max(0, num(r.fixedFee, 0));
  var shippingPerUnit = Math.max(0, num(r.shipping, 0));

  var marginFactor = 1 - marginPct / 100;
  var taxFactor = 1 - taxPct / 100;
  var promoFactor = 1 - promoPct / 100;
  var takeRateFactor = 1 - (taxPct + feePct) / 100;
  var retained = promoFactor * takeRateFactor;
  var takeTotal = marginPct + feePct + taxPct;
  var priceImpossible = takeTotal >= 100 || retained <= 0 || marginFactor <= 0;
  var thinTake = !priceImpossible && takeTotal >= 90;

  var requiredNet = marginFactor > 0 ? unit / marginFactor : NaN;
  var priceAtMargin = (isFinite(requiredNet) && retained > 0 && marginFactor > 0)
    ? (requiredNet + fixedFee) / retained
    : NaN;
  var roundedPrice = isFinite(priceAtMargin) ? Math.ceil((priceAtMargin - 1e-9) / 5) * 5 : NaN;
  var promoPrice = isFinite(roundedPrice) ? roundedPrice * promoFactor : NaN;
  var platformFeeAmount = isFinite(promoPrice) ? promoPrice * feePct / 100 : NaN;
  var taxAmount = isFinite(promoPrice) ? promoPrice * taxPct / 100 : NaN;
  var netSales = isFinite(promoPrice) ? promoPrice * takeRateFactor - fixedFee : NaN;
  var net = isFinite(netSales) ? netSales - shippingPerUnit : NaN;
  var costExShipping = unit - shippingPerUnit;
  var profit = net - costExShipping;
  var actualMargin = netSales > 0 ? profit / netSales * 100 : NaN;
  var wholesalePrice = wholesalePct > 0 && isFinite(roundedPrice) ? roundedPrice * (1 - wholesalePct / 100) : NaN;
  var wholesaleNet = isFinite(wholesalePrice) ? wholesalePrice * taxFactor : NaN;
  var wholesaleProfit = isFinite(wholesaleNet) ? wholesaleNet - unit : NaN;
  var wholesaleMargin = isFinite(wholesaleNet) && wholesaleNet > 0 ? wholesaleProfit / wholesaleNet * 100 : NaN;

  if (priceImpossible) {
    requiredNet = NaN;
    priceAtMargin = NaN;
    roundedPrice = NaN;
    promoPrice = NaN;
    platformFeeAmount = NaN;
    taxAmount = NaN;
    netSales = NaN;
    net = NaN;
    profit = NaN;
    actualMargin = NaN;
    wholesalePrice = NaN;
    wholesaleNet = NaN;
    wholesaleProfit = NaN;
    wholesaleMargin = NaN;
  }

  return {
    marginPct: marginPct, taxPct: taxPct, feePct: feePct, promoPct: promoPct,
    wholesalePct: wholesalePct, fixedFee: fixedFee, shippingPerUnit: shippingPerUnit,
    takeTotal: takeTotal, priceImpossible: priceImpossible, thinTake: thinTake,
    requiredNet: requiredNet, priceAtMargin: priceAtMargin,
    roundedPrice: roundedPrice, promoPrice: promoPrice,
    platformFeeAmount: platformFeeAmount, taxAmount: taxAmount,
    netSales: netSales, net: net, profit: profit, actualMargin: actualMargin,
    wholesalePrice: wholesalePrice, wholesaleNet: wholesaleNet,
    wholesaleProfit: wholesaleProfit, wholesaleMargin: wholesaleMargin
  };
}

export function deriveRates(inp) {
  var src = inp || {};
  var lifeHours = Math.max(1, num(src.lifeHours, 1));
  var perGram = nonNeg(src.pricePerKg) / 1000 * (1 + nonNeg(src.wastePct) / 100);
  var perHour = nonNeg(src.watts) / 1000 * nonNeg(src.kwh)
    + nonNeg(src.printerPrice) / lifeHours
    + nonNeg(src.maintPerHour);
  var laborRate = nonNeg(src.laborRate);
  var pricing = {
    marginPct: src.targetMarginPct,
    taxPct: src.taxPct,
    feePct: src.platformFeePct,
    promoPct: src.promoPct,
    wholesalePct: src.wholesaleDiscountPct,
    fixedFee: src.platformFixedFee,
    shipping: 0
  };
  var flags = priceFromUnit(0, pricing);
  return {
    perGram: perGram,
    perHour: perHour,
    laborPerMinute: laborRate / 60,
    laborRate: laborRate,
    failurePct: nonNeg(src.failurePct),
    pricing: pricing,
    marginPct: flags.marginPct,
    taxPct: flags.taxPct,
    feePct: flags.feePct,
    promoPct: flags.promoPct,
    wholesalePct: flags.wholesalePct,
    fixedFee: flags.fixedFee,
    takeTotal: flags.takeTotal,
    priceImpossible: flags.priceImpossible,
    thinTake: flags.thinTake
  };
}

export function pieceCost(product, rates) {
  var p = product || {};
  var r = rates || deriveRates({});
  var grams = 0;
  var minutes = 0;
  var parts = Array.isArray(p.parts) ? p.parts : [];
  parts.forEach(function (part) {
    grams += nonNeg(part.grams);
    minutes += nonNeg(part.minutes);
  });
  var material = grams * r.perGram;
  var machine = minutes / 60 * r.perHour;
  var labor = r.laborRate * nonNeg(p.handsOnMin) / 60;
  var design = nonNeg(p.design);
  var hardware = nonNeg(p.hardware);
  var finishing = nonNeg(p.finishing);
  var other = nonNeg(p.other);
  var production = material + machine + labor;
  var failure = production * r.failurePct / 100;
  var cost = production + failure + design + hardware + finishing + other;
  var pr = priceFromUnit(cost, r.pricing);
  return {
    grams: grams, minutes: minutes,
    material: material, machine: machine, labor: labor,
    design: design, hardware: hardware, finishing: finishing, other: other,
    failure: failure, cost: cost, unit: cost,
    priceAtMargin: pr.priceAtMargin, rounded: pr.roundedPrice,
    promoPrice: pr.promoPrice, net: pr.net, profit: pr.profit,
    actualMargin: pr.actualMargin
  };
}

export function quoteGrandTotal(q) {
  var t = 0;
  var lines = q && Array.isArray(q.lines) ? q.lines : [];
  lines.forEach(function (l) {
    t += Math.max(0, num(l.qty, 0)) * Math.max(0, num(l.unitPrice, 0));
  });
  return t + nonNeg(q && q.packing) + nonNeg(q && q.shipping);
}

export function quoteChargeLines(q) {
  var lines = [];
  var packing = nonNeg(q && q.packing);
  var shipping = nonNeg(q && q.shipping);
  if (packing > 0) lines.push({ label: "Packing", amount: packing });
  if (shipping > 0) lines.push({ label: "Shipping", amount: shipping });
  return lines;
}

export function legacyUnitCount(units) {
  var n = num(units, 1);
  if (!isFinite(n)) return 1;
  n = Math.round(n);
  return n < 1 ? 1 : n;
}

/* The open tab belongs to this device. A save reply can still carry the tab
   that was open when that request was sent, and applying it would move the user
   back. An unknown local tab falls through to the remote one. */
export function tabAfterSync(localTab, remoteTab, isKnown) {
  if (typeof localTab === "string" && isKnown(localTab)) return localTab;
  return remoteTab;
}

export function migrateShopState(raw) {
  var version = raw && typeof raw.version === "number" && isFinite(raw.version) ? raw.version : 1;
  var products = raw && Array.isArray(raw.products) ? raw.products : [];
  if (version >= 2) return { version: 2, products: products };
  var hands = 10;
  if (raw && raw.inputs && isFinite(Number(raw.inputs.handsOnMin))) hands = Number(raw.inputs.handsOnMin);
  return {
    version: 2,
    products: products.map(function (p) { return migrateLegacyProduct(p || {}, hands); })
  };
}

function migrateLegacyProduct(p, handsOnMin) {
  var units = legacyUnitCount(p.units);
  var scale = units > 1 ? units : 1;
  var parts = Array.isArray(p.parts) ? p.parts : [];
  return {
    id: p.id,
    name: p.name,
    status: p.status,
    handsOnMin: nonNeg(handsOnMin) / units,
    design: nonNeg(p.design) / scale,
    hardware: nonNeg(p.hardware) / scale,
    finishing: nonNeg(p.finishing) / scale,
    other: nonNeg(p.other) / scale,
    parts: parts.map(function (part) {
      return {
        id: part.id,
        name: part.name,
        grams: nonNeg(part.grams) / scale,
        minutes: nonNeg(part.minutes) / scale
      };
    })
  };
}
