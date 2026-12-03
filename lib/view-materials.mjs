/* Display snapshot for the Materials tab. Sort and per-gram rate stay in
   presentation-state / shop-model. Spool writes, kg bounds, and the color
   modal stay in the blob. */
import { money } from "./dom.mjs";
import {
  colorsByName,
  filamentsFromInputs,
  spoolPerGram,
} from "./shop-model.mjs";
import { compareMaterials, materialSortMode } from "./presentation-state.mjs";

/* Same display as the blob's kg field: stored grams, shown without trailing zeros. */
function kgText(grams) {
  var n = Number(grams);
  var kg = isFinite(n) && n > 0 ? n / 1000 : 1;
  return String(Math.round(kg * 1000) / 1000);
}

function sortParts(ui) {
  var mode = String(materialSortMode(ui));
  var cut = mode.lastIndexOf("-");
  var key = cut < 0 ? "name" : mode.slice(0, cut);
  var dir = cut < 0 ? "asc" : mode.slice(cut + 1);
  if (key !== "price" && key !== "grams" && key !== "rate") key = "name";
  if (dir !== "desc") dir = "asc";
  return { sortKey: key, sortDir: dir };
}

function paletteOpen(openIds, id) {
  if (!openIds) return false;
  if (Array.isArray(openIds)) return openIds.indexOf(id) >= 0;
  return !!openIds[id];
}

/* Live library when the blob has one. Otherwise the same PLA fallback the
   shop uses before the first spool is stored. Does not write state. */
function filamentList(state) {
  var inputs = state && state.inputs;
  var list = inputs && inputs.filaments;
  if (Array.isArray(list) && list.length) return list;
  return filamentsFromInputs(inputs || {});
}

export function materialsView(state, ui, opts) {
  var options = opts || {};
  var list = filamentList(state);
  var parts = sortParts(ui);
  var q = ui && ui.materialSearch ? String(ui.materialSearch).trim().toLowerCase() : "";
  var editingId = options.editingId ? String(options.editingId) : "";
  var shown = list.filter(function (f) {
    if (!q || f.id === editingId) return true;
    return String(f.name || "").toLowerCase().indexOf(q) >= 0;
  });
  shown.sort(function (a, b) { return compareMaterials(a, b, materialSortMode(ui)); });
  var selectNameId = options.selectNameId ? String(options.selectNameId) : "";
  var selectHit = false;
  var rows = shown.map(function (fil) {
    if (fil.id === selectNameId) selectHit = true;
    var colors = colorsByName(fil.colors).map(function (c) {
      var out = c.inStock === false;
      return {
        id: c.id,
        name: c.name,
        hex: c.hex,
        inStock: !out,
        tip: c.name + " · " + c.hex + (out ? " · Out of stock" : ""),
      };
    });
    return {
      id: fil.id,
      name: String(fil.name || ""),
      spoolPrice: fil.spoolPrice,
      netKg: kgText(fil.netGrams),
      rateLabel: money(spoolPerGram(fil)),
      open: paletteOpen(options.openIds, fil.id),
      colors: colors,
    };
  });
  return {
    search: ui && ui.materialSearch ? String(ui.materialSearch) : "",
    sortKey: parts.sortKey,
    sortDir: parts.sortDir,
    canRemove: list.length > 1,
    empty: rows.length ? null : { kind: "no-match" },
    selectNameId: selectHit ? selectNameId : "",
    rows: rows,
  };
}
