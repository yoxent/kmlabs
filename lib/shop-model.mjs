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
    var base = spoolPerGram(f);
    return { id: f.id, name: f.name, perGram: base * waste, basePerGram: base };
  });
}

export function partMaterialPerGram(part, rates) {
  var found = filamentRateFor(part, rates);
  if (found) return nonNeg(found.perGram);
  return nonNeg(rates && rates.perGram);
}

/* Slicer consumption already includes purge and support. Price those grams at
   the spool rate, without the shop waste allowance added again. */
export function partMaterialBasePerGram(part, rates) {
  var found = filamentRateFor(part, rates);
  if (found && isFinite(Number(found.basePerGram))) return nonNeg(found.basePerGram);
  return nonNeg(rates && rates.perGram);
}

function filamentRateFor(part, rates) {
  var list = rates && Array.isArray(rates.filaments) ? rates.filaments : [];
  var id = partMaterialId(part);
  for (var i = 0; i < list.length; i++) {
    if (list[i].id === id) return list[i];
  }
  return list.length ? list[0] : null;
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
    materialId: materialId,
    measurementBasis: measurementBasis(raw)
  };
}

/* Per piece scales with the planned batch. "This batch" is a slicer total for
   the run and is not multiplied by the quantity. */
export function measurementBasis(row) {
  var value = row && (row.measurementBasis || row.durationBasis);
  return value === "per_batch" ? "per_batch" : "per_unit";
}

/* Per piece is multiplied by the planned quantity. This batch is the labor
   for the run and is not multiplied. Older products stored hands-on minutes;
   those convert at the shop hourly rate as per piece. */
export function laborBasis(product) {
  return product && product.laborBasis === "per_batch" ? "per_batch" : "per_unit";
}

export function laborCostOf(product, rates) {
  var p = product || {};
  if (p.laborCost != null && p.laborCost !== "") {
    return { cost: nonNeg(p.laborCost), basis: laborBasis(p) };
  }
  var rate = rates && isFinite(Number(rates.laborRate)) ? nonNeg(rates.laborRate) : 0;
  return { cost: rate * nonNeg(p.handsOnMin) / 60, basis: "per_unit" };
}

/* Planned pieces in the run, and how many of them can be sold. A missing
   quantity is a batch of 12. A missing success count means every planned
   piece succeeded. Success cannot exceed the plan. Zero success is a real
   total loss, not a missing value. */
export var DEFAULT_BATCH_QUANTITY = 12;

export function batchPlan(product) {
  var rawPlanned = product && product.batchQuantity;
  var planned = DEFAULT_BATCH_QUANTITY;
  if (rawPlanned != null && rawPlanned !== "") {
    planned = Math.round(num(rawPlanned, DEFAULT_BATCH_QUANTITY));
    if (!isFinite(planned) || planned < 1) planned = 1;
  }
  var raw = product && product.successfulQuantity;
  if (raw == null || raw === "") return { planned: planned, successful: planned };
  var successful = Math.round(num(raw, planned));
  if (!isFinite(successful) || successful < 0) successful = 0;
  if (successful > planned) successful = planned;
  return { planned: planned, successful: successful };
}

/* The shop's current machine is one printer. A saved power, price, life, and
   maintenance with no printer list become that printer. Electricity stays a
   shop rate, pesos per kWh, shared by every printer. */
export function defaultPrinter(src) {
  var from = src || {};
  var life = num(from.lifeHours, 1);
  if (!isFinite(life) || life < 1) life = 1;
  var price = from.printerPrice;
  if (price == null || price === "") price = from.purchasePrice;
  return {
    id: "printer",
    name: "Printer",
    watts: nonNeg(from.watts),
    purchasePrice: nonNeg(price),
    lifeHours: life,
    maintPerHour: nonNeg(from.maintPerHour)
  };
}

function printerNumber(value, fallback) {
  if (value == null || value === "") return fallback;
  return nonNeg(value);
}

export function normalizePrinter(raw, fallbackSrc) {
  var fallback = defaultPrinter(fallbackSrc);
  if (!raw || typeof raw !== "object") return fallback;
  var name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : fallback.name;
  var life = raw.lifeHours == null || raw.lifeHours === ""
    ? fallback.lifeHours
    : num(raw.lifeHours, fallback.lifeHours);
  if (!isFinite(life) || life < 1) life = fallback.lifeHours >= 1 ? fallback.lifeHours : 1;
  var price = raw.purchasePrice;
  if (price == null || price === "") price = raw.printerPrice;
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : fallback.id,
    name: name,
    watts: printerNumber(raw.watts, fallback.watts),
    purchasePrice: printerNumber(price, fallback.purchasePrice),
    lifeHours: life,
    maintPerHour: printerNumber(raw.maintPerHour, fallback.maintPerHour)
  };
}

/* A machine that already knows the printer list must not lose it to a save
   from an older page that has no printers list. A real list, including a
   reset back to one printer, is kept as sent. */
export function mergeSharedPrinters(incomingInputs, storedInputs) {
  var incomingList = incomingInputs && incomingInputs.printers;
  if (Array.isArray(incomingList) && incomingList.length > 0) return incomingInputs || {};
  var storedList = storedInputs && storedInputs.printers;
  if (!Array.isArray(storedList) || storedList.length === 0) return incomingInputs || {};
  var next = Object.assign({}, incomingInputs || {});
  next.printers = storedList;
  return next;
}

export function printersFromInputs(src) {
  var list = src && src.printers;
  if (!Array.isArray(list) || list.length === 0) return [defaultPrinter(src)];
  var seen = {};
  return list.map(function (item, index) {
    var printer = normalizePrinter(item, src);
    if (!printer.id || seen[printer.id]) printer = Object.assign({}, printer, { id: "prn" + (index + 1) });
    seen[printer.id] = true;
    return printer;
  });
}

export function printerPerHour(printer, kwh) {
  var life = num(printer && printer.lifeHours, 1);
  if (!isFinite(life) || life < 1) life = 1;
  return nonNeg(printer && printer.watts) / 1000 * nonNeg(kwh)
    + nonNeg(printer && printer.purchasePrice) / life
    + nonNeg(printer && printer.maintPerHour);
}

export function printerRates(src) {
  var kwh = nonNeg(src && src.kwh);
  return printersFromInputs(src).map(function (printer) {
    return {
      id: printer.id,
      name: printer.name,
      watts: printer.watts,
      purchasePrice: printer.purchasePrice,
      lifeHours: printer.lifeHours,
      maintPerHour: printer.maintPerHour,
      perHour: printerPerHour(printer, kwh)
    };
  });
}

/* A product with no printer, or a printer that was removed, uses the original
   shop printer when that profile is still in the list. Otherwise it uses the
   first printer. */
export function resolvePrinterId(rawId, printers) {
  var list = Array.isArray(printers) && printers.length ? printers : printersFromInputs({});
  var id = typeof rawId === "string" ? rawId : "";
  for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].id;
  for (var j = 0; j < list.length; j++) if (list[j].id === "printer") return "printer";
  return list[0].id;
}

function printerRateFor(product, rates) {
  var list = rates && Array.isArray(rates.printers) ? rates.printers : [];
  if (!list.length) return nonNeg(rates && rates.perHour);
  var id = resolvePrinterId(product && product.printerId, list);
  for (var i = 0; i < list.length; i++) {
    if (list[i].id === id) return nonNeg(list[i].perHour);
  }
  return nonNeg(list[0].perHour);
}

export function deriveRates(inp) {
  var src = inp || {};
  var perGram = materialPerGram(src) * (1 + nonNeg(src.wastePct) / 100);
  var printers = printerRates(src);
  var perHour = printers.length ? printers[0].perHour : 0;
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
    filaments: filamentRates(src),
    printers: printers
  };
}

/* Named other costs replace the old single amount. A product saved before
   those lines existed still counts that one number. */
function otherCostLines(p) {
  if (p && Array.isArray(p.otherCosts)) {
    return p.otherCosts.map(function (line) {
      return {
        name: line && typeof line.name === "string" ? line.name : "",
        amount: nonNeg(line && line.amount)
      };
    });
  }
  var legacy = nonNeg(p && p.other);
  return legacy ? [{ name: "", amount: legacy }] : [];
}

export function pieceCost(product, rates) {
  var p = product || {};
  var r = rates || deriveRates({});
  var plan = batchPlan(p);
  var planned = plan.planned;
  var successful = plan.successful;
  var batchGrams = 0;
  var batchMinutes = 0;
  var batchMaterial = 0;
  /* Grams come from material requirements. Minutes stay on the print rows, so
     two colors in one print are two requirements and one runtime. A per-piece
     figure is multiplied by the planned quantity. A batch figure is the slicer
     total and is kept as entered. */
  materialRequirementsFor(p).forEach(function (req) {
    var g = nonNeg(req.grams);
    var slicerTotal = measurementBasis(req) === "per_batch";
    var batchG = slicerTotal ? g : g * planned;
    var perGram = slicerTotal ? partMaterialBasePerGram(req, r) : partMaterialPerGram(req, r);
    batchGrams += batchG;
    batchMaterial += batchG * perGram;
  });
  var parts = Array.isArray(p.parts) ? p.parts : [];
  parts.forEach(function (part) {
    var m = nonNeg(part.minutes);
    batchMinutes += measurementBasis(part) === "per_batch" ? m : m * planned;
  });
  var batchMachine = batchMinutes / 60 * printerRateFor(p, r);
  var labor = laborCostOf(p, r);
  var batchLabor = labor.basis === "per_batch" ? labor.cost : labor.cost * planned;
  var design = nonNeg(p.design);
  var hardware = nonNeg(p.hardware);
  var finishing = nonNeg(p.finishing);
  var packaging = nonNeg(p.packaging);
  var otherLines = otherCostLines(p);
  var other = 0;
  otherLines.forEach(function (line) { other += line.amount; });
  var extras = design + hardware + finishing + packaging + other;
  var batchProduction = batchMaterial + batchMachine + batchLabor;
  /* A short batch already puts the failed pieces' cost on the ones that sold.
     The failure percentage stays only when every planned piece succeeded, so
     the same loss is not counted twice. */
  var batchFailure = successful < planned ? 0 : batchProduction * r.failurePct / 100;
  var batchManufacturing = batchProduction + batchFailure;
  var totalLoss = successful === 0;
  var share = totalLoss ? 0 : 1 / successful;
  var unit = totalLoss ? NaN : batchManufacturing * share + extras;
  var batchCost = totalLoss ? batchManufacturing : batchManufacturing + extras * successful;
  var pr = priceFromUnit(unit, r.pricing);
  return {
    grams: batchGrams, minutes: batchMinutes,
    material: totalLoss ? batchMaterial : batchMaterial * share,
    machine: totalLoss ? batchMachine : batchMachine * share,
    labor: totalLoss ? batchLabor : batchLabor * share,
    design: design, hardware: hardware, finishing: finishing, packaging: packaging, other: other,
    otherLines: otherLines,
    failure: totalLoss ? 0 : batchFailure * share,
    cost: unit, unit: unit,
    batchQuantity: planned, successfulQuantity: successful,
    batchMaterial: batchMaterial, batchMachine: batchMachine, batchLabor: batchLabor,
    batchFailure: batchFailure, batchCost: batchCost, totalLoss: totalLoss,
    priceAtMargin: pr.priceAtMargin, rounded: pr.roundedPrice,
    promoPrice: pr.promoPrice, net: pr.net, profit: pr.profit,
    actualMargin: pr.actualMargin
  };
}

/* A quote-line discount is a percent off that line's own total. It is applied
   after quantity times unit price, and it is not part of product pricing. */
export function quoteLineTotal(l) {
  var qty = Math.max(0, num(l && l.qty, 0));
  var unit = Math.max(0, num(l && l.unitPrice, 0));
  var pct = Math.min(100, Math.max(0, num(l && l.discountPct, 0)));
  return qty * unit * (1 - pct / 100);
}

export function quoteGrandTotal(q) {
  var t = 0;
  var lines = q && Array.isArray(q.lines) ? q.lines : [];
  lines.forEach(function (l) { t += quoteLineTotal(l); });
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
  if (version >= 3) return { version: 3, products: products };
  var migrated = version >= 2
    ? products
    : products.map(function (p) {
      var hands = 10;
      if (raw && raw.inputs && isFinite(Number(raw.inputs.handsOnMin))) hands = Number(raw.inputs.handsOnMin);
      return migrateLegacyProduct(p || {}, hands);
    });
  return {
    version: 3,
    products: migrated.map(applyDefaultBatchQuantity)
  };
}

/* The first batch field defaulted to 1. That was a placeholder, so a saved 1
   with every piece successful becomes the shop default of 12 once. A quantity
   someone has already changed stays as stored. */
function applyDefaultBatchQuantity(p) {
  var product = p || {};
  var planned = product.batchQuantity;
  var success = product.successfulQuantity;
  var missing = planned == null || planned === "";
  var placeholder = Number(planned) === 1 && (success == null || success === "" || Number(success) === 1);
  if (!missing && !placeholder) return product;
  var next = Object.assign({}, product);
  next.batchQuantity = DEFAULT_BATCH_QUANTITY;
  next.successfulQuantity = DEFAULT_BATCH_QUANTITY;
  return next;
}

function migrateLegacyProduct(p, handsOnMin) {
  var units = legacyUnitCount(p.units);
  var scale = units > 1 ? units : 1;
  var parts = Array.isArray(p.parts) ? p.parts : [];
  return {
    id: p.id,
    name: p.name,
    handsOnMin: nonNeg(handsOnMin) / units,
    design: nonNeg(p.design) / scale,
    hardware: nonNeg(p.hardware) / scale,
    finishing: nonNeg(p.finishing) / scale,
    packaging: nonNeg(p.packaging) / scale,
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

/* The next quote number is the lowest positive integer not already saved.
   A gap from a deleted quote is filled before the sequence grows. */
export function lowestFreeQuoteNumber(values) {
  var used = {};
  (values || []).forEach(function (v) {
    var n = Math.round(num(v, 0));
    if (n > 0) used[n] = true;
  });
  var n = 1;
  while (used[n]) n++;
  return n;
}

/* Same three-status rule as lib/record.ts. A completed order stays unless this
   write both omits it and names its id in deletedIds. */
function quoteIsCompleted(q) {
  if (!q) return false;
  return (q.orderStatus === "Quote Sent" || q.orderStatus === "Sent to buyer")
    && (q.payStatus === "Fully Paid" || q.payStatus === "Paid")
    && q.deliveryStatus === "Delivered";
}

export function mergeQuoteRecords(existingQuotes, incomingQuotes, deletedIds) {
  var incomingById = new Map();
  (incomingQuotes || []).forEach(function (q) {
    if (q && typeof q.id === "string") incomingById.set(q.id, q);
  });
  var dropped = {};
  (deletedIds || []).forEach(function (id) {
    if (typeof id === "string" && id) dropped[id] = true;
  });
  (existingQuotes || []).forEach(function (prior) {
    if (!prior || typeof prior.id !== "string" || !quoteIsCompleted(prior)) return;
    if (dropped[prior.id] && !incomingById.has(prior.id)) return;
    var rec = incomingById.get(prior.id);
    if (!rec || !quoteIsCompleted(rec)) incomingById.set(prior.id, prior);
  });
  return Array.from(incomingById.values());
}
