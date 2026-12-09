/* Display snapshot for the Products tab. Costing labels come from pieceCost
   via rates; writes stay in the blob. */
import { money, minutes } from "./dom.mjs";
import { duplicateProductIds } from "./domain-products.mjs";
import {
  assemblyBasisOf,
  assemblyMinutesOf,
  filamentsFromInputs,
  materialRequirementsFor,
  measurementBasis,
  categoryChips,
  hasCategory,
  pieceCost,
  printersFromInputs,
  productionPieceShare,
  resolvePrinterId,
  sellingPrice,
  textPresetsByName,
} from "./shop-model.mjs";
import { filterSortProducts } from "./presentation-state.mjs";
import { gramsLoose, moneyOrDash } from "./display-format.mjs";
import { breakdownRowsFor, productDisplayTotals } from "./view-product-breakdown.mjs";

function scaledMeasure(row, amount, share) {
  var n = Number(amount);
  if (!isFinite(n) || n < 0) n = 0;
  if (measurementBasis(row) === "per_batch" && share > 0) return n / share;
  return n;
}

function pieceFigures(product) {
  if (!product) return { grams: 0, minutes: 0 };
  var share = productionPieceShare(product);
  var reqs = Array.isArray(product.materialRequirements)
    ? product.materialRequirements
    : materialRequirementsFor(product);
  var grams = 0;
  reqs.forEach(function (req) { grams += scaledMeasure(req, req.grams, share); });
  var totalMinutes = 0;
  (product.parts || []).forEach(function (part) {
    totalMinutes += scaledMeasure(part, part.minutes, share);
  });
  return { grams: grams, minutes: totalMinutes };
}

/* Energy is a quantity, not a peso figure, so the card shows it beside the cost:
   the batch's kWh and the per-piece share. The tariff is what turns it into the
   Electricity line in the breakdown; a product with no print time shows nothing. */
function energyText(t) {
  var batch = Number(t && t.batchKwh);
  var piece = Number(t && t.kwh);
  if (!isFinite(batch) || batch <= 0) return "";
  var perPiece = isFinite(piece) ? piece : 0;
  return "Energy " + batch.toFixed(2) + " kWh / batch · " + perPiece.toFixed(3) + " kWh / piece";
}

function unitCostText(t) {
  if (!t || t.totalLoss || !isFinite(Number(t.cost))) return "—";
  return money(productDisplayTotals(t).total);
}

function basisValue(row) {
  return measurementBasis(row);
}

function productCard(p, rates, open, dupes, materialOptions, printerOptions, printers, categoryName) {
  var t = pieceCost(p, rates);
  var piece = pieceFigures(p);
  var display = productDisplayTotals(t);
  var laborFree = !(Number(p.laborCost) > 0);
  var nameDup = !!dupes[p.id];
  var reqs = Array.isArray(p.materialRequirements) ? p.materialRequirements : [];
  var parts = Array.isArray(p.parts) ? p.parts : [];
  var filedId = String(p.categoryId || "");
  var rowCount = Math.max(reqs.length, parts.length);
  var lines = [];
  for (var i = 0; i < rowCount; i++) {
    var req = reqs[i] || null;
    var part = parts[i] || null;
    var label = req && typeof req.label === "string"
      ? req.label
      : (part && typeof part.name === "string" ? part.name : "");
    lines.push({
      index: i,
      label: label,
      reqId: req ? req.id : null,
      partId: part ? part.id : null,
      materialId: req ? req.materialId : "",
      grams: req ? req.grams : null,
      gramBasis: req ? basisValue(req) : null,
      minutes: part ? part.minutes : null,
      timeBasis: part ? basisValue(part) : null,
      assemblyMin: part ? assemblyMinutesOf(part) : null,
      assemblyBasis: part ? assemblyBasisOf(part) : null,
      isPrintText: part ? part.isPrintText === true : false,
      canMoveUp: i > 0,
      canMoveDown: i < rowCount - 1,
    });
  }
  var otherLines = Array.isArray(p.otherCosts) ? p.otherCosts : [];
  return {
    id: p.id,
    open: !!open,
    name: String(p.name || ""),
    /* The id is what the picker holds; an id the list no longer files reads as
       unfiled rather than as a ghost selection. */
    categoryId: categoryName[filedId] ? filedId : "",
    nameDuplicate: nameDup,
    showInOrderForm: p.showInOrderForm === true,
    roundPrice: p.roundPrice === true,
    laborFree: laborFree,
    batchQuantity: p.batchQuantity,
    successfulQuantity: p.successfulQuantity,
    laborCost: p.laborCost,
    laborBasis: p.laborBasis === "per_batch" ? "per_batch" : "per_unit",
    design: p.design,
    hardware: p.hardware,
    finishing: p.finishing,
    packaging: p.packaging,
    printerId: resolvePrinterId(p.printerId, printers),
    otherCosts: otherLines.map(function (line) {
      return {
        id: line.id,
        name: String(line.name || ""),
        amount: line.amount,
        canRemove: otherLines.length > 1,
      };
    }),
    lines: lines,
    meta: {
      gramsLabel: gramsLoose(piece.grams),
      minutesLabel: minutes(piece.minutes),
      costLabel: unitCostText(t),
      energyLabel: energyText(t),
      priceLabel: moneyOrDash(sellingPrice(p, t)),
    },
    totals: {
      batchGramsLabel: gramsLoose(t.grams),
      batchMinutesLabel: minutes(t.minutes),
      batchCostLabel: money(t.batchCost),
      unitCostLabel: unitCostText(t),
      priceLabel: moneyOrDash(sellingPrice(p, t)),
      totalLoss: !!t.totalLoss,
      breakdown: display.rows.map(function (r, i) {
        return { label: r[0], amountLabel: money(display.lines[i]) };
      }).concat([{
        label: t.totalLoss ? "Batch cost" : "Manufacturing cost",
        amountLabel: t.totalLoss ? money(t.batchCost) : money(display.total),
        sum: true,
      }]),
    },
    materialOptions: materialOptions,
    printerOptions: printerOptions,
  };
}

export function productsView(state, ui, opts) {
  var options = opts || {};
  var rates = options.rates || {};
  var uiIn = ui || { search: "", productSort: "az", open: {} };
  var products = Array.isArray(state && state.products) ? state.products : [];
  var dupes = duplicateProductIds(products);
  var filaments = filamentsFromInputs((state && state.inputs) || {});
  var printers = printersFromInputs((state && state.inputs) || {});
  var materialOptions = filaments.map(function (f) {
    return { value: f.id, label: String(f.name || "") };
  });
  var printerOptions = printers.map(function (printer) {
    return { value: printer.id, label: String(printer.name || "") };
  });
  var selectNameId = options.selectNameId ? String(options.selectNameId) : "";
  var selectHit = false;
  var openMap = uiIn.open || {};
  /* Counted from every product, never from `list`: a chip's own count must not
     drop to zero once its category is the filter. */
  var categories = categoryChips(state && state.categories, products);
  var categoryName = {};
  categories.forEach(function (cat) { categoryName[cat.id] = cat.name; });
  /* Clamped before the list is filtered, through the rule's one owner: a filter
     id the list no longer holds would otherwise narrow the catalog to nothing
     and the panel would say "No products yet" over a full shop. */
  var picked = String(uiIn.productCategory || "").trim();
  var categoryFilter = hasCategory(state && state.categories, picked) ? picked : "";
  var list = filterSortProducts(
    products,
    Object.assign({}, uiIn, { productCategory: categoryFilter }),
  );
  var cards = list.map(function (p) {
    if (p.id === selectNameId) selectHit = true;
    return productCard(
      p,
      rates,
      !!openMap[p.id],
      dupes,
      materialOptions,
      printerOptions,
      printers,
      categoryName,
    );
  });
  var expandAll = !list.length || list.some(function (p) { return !openMap[p.id]; });
  var texts = textPresetsByName(Array.isArray(state && state.texts) ? state.texts : []);
  var textsOpen = options.textsOpen !== false;
  var search = String(uiIn.search || "");
  return {
    search: search,
    sortAz: uiIn.productSort !== "za",
    categoryFilter: categoryFilter,
    categoryFilterName: categoryName[categoryFilter] || "",
    categories: categories,
    expandAll: expandAll,
    foldDisabled: list.length === 0,
    empty: cards.length
      ? null
      : { kind: search.trim() || categoryFilter ? "no-match" : "none" },
    selectNameId: selectHit ? selectNameId : "",
    cards: cards,
    texts: {
      open: textsOpen,
      summary: texts.length === 0
        ? "No preset texts"
        : (texts.length === 1 ? "1 preset text" : texts.length + " preset texts"),
      draft: options.textDraft != null ? String(options.textDraft) : "",
      draftBad: !!options.textDraftBad,
      items: texts.map(function (p) {
        return { id: p.id, text: String(p.text || "") };
      }),
    },
  };
}
