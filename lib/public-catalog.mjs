/* Narrow product list for the public order form. Only products marked
   showInOrderForm are included. Colors are in-stock palette entries only.
   Cost rates and spool purchase prices are never returned. */

import {
  colorsByName,
  deriveRates,
  filamentsFromInputs,
  normalizeHex,
  pieceCost,
} from "./shop-model.mjs";

function unitPriceFor(product, inputs) {
  var totals = pieceCost(product, deriveRates(inputs || {}));
  if (!totals || totals.totalLoss) return null;
  var n = Number(totals.priceAtMargin);
  if (!isFinite(n)) return null;
  if (product && product.roundPrice) n = Math.round(n);
  return Math.round(n * 100) / 100;
}

export function buildPublicCatalog(state) {
  var inputs = (state && state.inputs) || {};
  var filaments = filamentsFromInputs(inputs);
  var byId = {};
  filaments.forEach(function (f) {
    if (f && f.id) byId[f.id] = f;
  });
  var products = [];
  (Array.isArray(state && state.products) ? state.products : []).forEach(function (p) {
    if (!p || p.showInOrderForm !== true) return;
    if (typeof p.id !== "string" || !p.id) return;
    var parts = [];
    (Array.isArray(p.parts) ? p.parts : []).forEach(function (part) {
      if (!part || typeof part.id !== "string") return;
      var matId = typeof part.materialId === "string" ? part.materialId : "";
      var fil = byId[matId];
      var colors = [];
      (fil && Array.isArray(fil.colors) ? fil.colors : []).forEach(function (c) {
        if (!c || c.inStock === false) return;
        var hex = normalizeHex(c.hex);
        if (!hex || typeof c.id !== "string" || !c.id) return;
        colors.push({
          id: c.id,
          name: typeof c.name === "string" && c.name.trim() ? c.name.trim() : hex,
          hex: hex,
        });
      });
      parts.push({
        id: part.id,
        name: typeof part.name === "string" && part.name.trim() ? part.name.trim() : "Part",
        isPrintText: part.isPrintText === true,
        materialId: matId,
        /* The buyer sees the same alphabetical palette the shop does. Sorting
           here rather than in the browser means the order form and the shop
           cannot disagree about it. */
        colors: colorsByName(colors),
      });
    });
    products.push({
      id: p.id,
      name: typeof p.name === "string" && p.name.trim() ? p.name.trim() : "Product",
      unitPrice: unitPriceFor(p, inputs),
      parts: parts,
    });
  });
  return { products: products };
}
