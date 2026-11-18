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

/* The shop's current filament rate is one PLA spool: purchase price for 1 kg.
   A saved pricePerKg with no library becomes that spool. Cost per gram is
   purchase price divided by net grams, before the waste allowance. */
export function defaultPlaFilament(pricePerKg) {
  var price = 1000;
  if (pricePerKg != null && pricePerKg !== "" && isFinite(Number(pricePerKg))) price = nonNeg(pricePerKg);
  return { id: "pla", name: "PLA", spoolPrice: price, netGrams: 1000 };
}

export function normalizeFilament(raw, fallbackPrice) {
  var fallback = defaultPlaFilament(fallbackPrice);
  if (!raw || typeof raw !== "object") return fallback;
  var name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : fallback.name;
  var net = nonNeg(raw.netGrams);
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : fallback.id,
    name: name,
    spoolPrice: raw.spoolPrice == null || raw.spoolPrice === "" ? fallback.spoolPrice : nonNeg(raw.spoolPrice),
    netGrams: net > 0 ? net : fallback.netGrams
  };
}

/* A machine that already knows the material library must not lose it to a save
   from an older page that has no filaments list. A real list, including a
   reset back to PLA, is kept as sent. */
export function mergeSharedFilaments(incomingInputs, storedInputs) {
  var incomingList = incomingInputs && incomingInputs.filaments;
  if (Array.isArray(incomingList) && incomingList.length > 0) return incomingInputs || {};
  var storedList = storedInputs && storedInputs.filaments;
  if (!Array.isArray(storedList) || storedList.length === 0) return incomingInputs || {};
  var next = Object.assign({}, incomingInputs || {});
  next.filaments = storedList;
  return next;
}

export function filamentsFromInputs(src) {
  var price = src && src.pricePerKg;
  var list = src && src.filaments;
  if (!Array.isArray(list) || list.length === 0) return [defaultPlaFilament(price)];
  var seen = {};
  return list.map(function (item, index) {
    var fil = normalizeFilament(item, price);
    if (!fil.id || seen[fil.id]) fil = Object.assign({}, fil, { id: "fil" + (index + 1) });
    seen[fil.id] = true;
    return fil;
  });
}

export function spoolPerGram(filament) {
  var net = nonNeg(filament && filament.netGrams);
  if (net <= 0) return 0;
  return nonNeg(filament && filament.spoolPrice) / net;
}

export function materialPerGram(src) {
  if (src && Array.isArray(src.filaments) && src.filaments.length) {
    return spoolPerGram(normalizeFilament(src.filaments[0], src.pricePerKg));
  }
  return nonNeg(src && src.pricePerKg) / 1000;
}

/* A print with no material recorded uses PLA, the spool the shop already prices with. */
export function partMaterialId(part) {
  if (part && typeof part.materialId === "string" && part.materialId) return part.materialId;
  return "pla";
}

export function filamentRates(src) {
  var waste = 1 + nonNeg(src && src.wastePct) / 100;
  return filamentsFromInputs(src).map(function (f) {
    return { id: f.id, name: f.name, perGram: spoolPerGram(f) * waste };
  });
}

export function partMaterialPerGram(part, rates) {
  var list = rates && Array.isArray(rates.filaments) ? rates.filaments : [];
  var id = partMaterialId(part);
  for (var i = 0; i < list.length; i++) {
    if (list[i].id === id) return nonNeg(list[i].perGram);
  }
  if (list.length) return nonNeg(list[0].perGram);
  return nonNeg(rates && rates.perGram);
}

/* One finished piece can use several spools. A requirement is that consumption:
   which spool, and how many grams. It is not a print, so it has no minutes.
   Older products stored grams on each print row. Those rows become requirements
   until the product has its own list. An explicit list, including an empty one,
   is kept as stored so deleted materials do not come back from the print rows. */
export function materialRequirementsFor(product) {
  var p = product || {};
  if (Array.isArray(p.materialRequirements)) return p.materialRequirements;
  var parts = Array.isArray(p.parts) ? p.parts : [];
  return parts.map(function (part, index) {
    var name = part && typeof part.name === "string" ? part.name : "";
    return {
      id: part && typeof part.id === "string" && part.id ? part.id : "m" + (index + 1),
      label: name,
      grams: nonNeg(part && part.grams),
      materialId: partMaterialId(part)
    };
  });
}

export function normalizeMaterialRequirement(raw, filaments) {
  var list = Array.isArray(filaments) && filaments.length ? filaments : null;
  var materialId = partMaterialId(raw);
  if (list) {
    var known = false;
    for (var i = 0; i < list.length; i++) if (list[i].id === materialId) known = true;
    if (!known) materialId = list[0].id;
  }
  var label = "";
  if (raw && typeof raw.label === "string") label = raw.label;
  else if (raw && typeof raw.name === "string") label = raw.name;
  return {
    id: raw && typeof raw.id === "string" ? raw.id : "",
    label: label,
    grams: Math.max(0, num(raw && raw.grams, 0)),
    materialId: materialId
  };
}

export function deriveRates(inp) {
  var src = inp || {};
  var lifeHours = Math.max(1, num(src.lifeHours, 1));
  var perGram = materialPerGram(src) * (1 + nonNeg(src.wastePct) / 100);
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
    thinTake: flags.thinTake,
    filaments: filamentRates(src)
  };
}

export function pieceCost(product, rates) {
  var p = product || {};
  var r = rates || deriveRates({});
  var grams = 0;
  var minutes = 0;
  var parts = Array.isArray(p.parts) ? p.parts : [];
  var material = 0;
  /* Grams come from material requirements. Minutes stay on the print rows, so
     two colors in one print are two requirements and one runtime. */
  materialRequirementsFor(p).forEach(function (req) {
    var g = nonNeg(req.grams);
    grams += g;
    material += g * partMaterialPerGram(req, r);
  });
  parts.forEach(function (part) {
    minutes += nonNeg(part.minutes);
  });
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

function blankQuoteNumber(n) {
  var s = String(n == null ? "" : n).trim();
  return s === "" || s === "0" || s === "00000";
}

/* The open quote belongs to this device. A sync reply may replace it with the
   stored record only when it still matches the last local copy — meaning the
   user has not changed it. Unsaved keystrokes stay. A number the server just
   assigned is copied onto that draft when it does not have one yet, so the next
   save still updates the same record. */
export function draftAfterAdopt(localDraft, localRecord, remoteRecord) {
  if (!localDraft || typeof localDraft !== "object") return localDraft || null;
  if (!remoteRecord || typeof remoteRecord !== "object") return localDraft;
  var dirty = !localRecord || JSON.stringify(localDraft) !== JSON.stringify(localRecord);
  if (dirty) {
    var next = Object.assign({}, localDraft);
    if (blankQuoteNumber(next.number) && !blankQuoteNumber(remoteRecord.number)) {
      next.number = remoteRecord.number;
    }
    return next;
  }
  return JSON.parse(JSON.stringify(remoteRecord));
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
        minutes: nonNeg(part.minutes) / scale,
        materialId: partMaterialId(part)
      };
    })
  };
}
