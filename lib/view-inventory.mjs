/* Display snapshot for the Inventory section (Overview and History). Descriptors
   only: gram labels, signed deltas and day headings are formatted here so the React
   peel renders strings. The ledger rules (what is tracked, on hand, status) live in
   domain-inventory.mjs; the writes (Receive, Adjust, the threshold) stay in the
   blob. No DOM, no state writes. */
import { filamentsFromInputs, migrateQuoteNumber } from "./shop-model.mjs";
import {
  trackedInventoryRows,
  stockTally,
  warnGramsOf,
  activeSkipped,
  activeSkippedCount,
  piecesForKeys,
  onHandGrams,
} from "./domain-inventory.mjs";

var WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

var KIND_LABELS = { receive: "Receive", adjust: "Count", consume: "Used", reverse: "Restored" };
var KIND_TONES = { receive: "on", adjust: "mid", consume: "off", reverse: "on" };
var ROLE_LABELS = { kmlabs: "KMLabs", eddyb: "EddyB" };
var STATUS_FILTERS = { in: "In stock", low: "Low", out: "Out" };

function list(value) {
  return Array.isArray(value) ? value : [];
}

/* "1,000 g". Whole grams only: the ledger holds integers. */
function gramsLabel(n) {
  var v = Math.round(Number(n) || 0);
  return v.toLocaleString("en-US") + " g";
}

/* "+1,000 g", "-32 g", "0 g". */
function signedGramsLabel(n) {
  var v = Math.round(Number(n) || 0);
  if (v === 0) return "0 g";
  return (v > 0 ? "+" : "-") + Math.abs(v).toLocaleString("en-US") + " g";
}

function pad2(n) {
  return n < 10 ? "0" + n : String(n);
}

/* The calendar day and clock a movement happened, in the viewer's zone. A test
   passes `tzOffsetMinutes` (what Date#getTimezoneOffset returns) so the day does not
   depend on the machine running it. */
function localParts(at, tzOffsetMinutes) {
  var t = new Date(at);
  if (isNaN(t.getTime())) return null;
  var offset = typeof tzOffsetMinutes === "number" ? tzOffsetMinutes : t.getTimezoneOffset();
  var shifted = new Date(t.getTime() - offset * 60000);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
    weekday: shifted.getUTCDay(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
}

function dayKey(p) {
  return p.year + "-" + pad2(p.month + 1) + "-" + pad2(p.day);
}

function dayHeading(p) {
  return WEEKDAYS[p.weekday] + " " + p.day + " " + MONTHS[p.month] + " " + p.year;
}

function pairId(materialId, colorId) {
  return String(materialId) + "\u001f" + String(colorId);
}

function needle(text) {
  return String(text == null ? "" : text).trim().toLowerCase();
}

/* The production print key is the pieces' own fields joined with this: line, set,
   part label, hex, color name, material id, print text. A skipped tick stores the
   key, so the part and color can still be named after the fact. */
var KEY_SEP = "\u001f";

function quoteFor(state, quoteId) {
  return list(state && state.quotes).find(function (q) { return q && q.id === quoteId; }) || null;
}

/* "KM00012 · Buyer", from the live record. Empty when the quote is gone: a skip
   stored nothing else to name it by. */
function quoteLabel(quote) {
  if (!quote) return "";
  var no = quote.number ? migrateQuoteNumber(quote.number) : "";
  var who = quote.buyer ? String(quote.buyer) : "";
  return no && who ? no + " \u00b7 " + who : no || who;
}

/* "{quoteId}:{printKey}" read back. Quote ids are matched against the quotes this
   page holds, so a key that happens to contain a colon is not cut in the wrong
   place; with no record to match, the first colon is the best reading there is. */
function splitSkipBase(state, base) {
  var best = "";
  list(state && state.quotes).forEach(function (q) {
    if (!q || typeof q.id !== "string" || !q.id) return;
    if (base.indexOf(q.id + ":") !== 0) return;
    if (q.id.length > best.length) best = q.id;
  });
  if (best) return { quoteId: best, key: base.slice(best.length + 1) };
  var at = base.indexOf(":");
  return at > 0 ? { quoteId: base.slice(0, at), key: base.slice(at + 1) } : { quoteId: base, key: "" };
}

/* "Case · Red · PLA" from the key's own fields. A key from before the fields were
   written (or one the reader cannot split) names nothing, and the panel says so. */
function pieceLabel(key, filaments) {
  var parts = String(key).split(KEY_SEP);
  var part = String(parts[2] || "").trim();
  var colorName = String(parts[4] || "").trim();
  if (colorName.charAt(0) === "#") colorName = "";
  var materialId = String(parts[5] || "").trim();
  var fil = list(filaments).find(function (f) { return f && f.id === materialId; });
  var materialName = fil ? String(fil.name || "").trim() : "";
  var bits = [part, colorName].filter(function (t) { return !!t; });
  if (!bits.length) return materialName ? materialName + " piece" : "";
  if (materialName) bits.push(materialName);
  return bits.join(" \u00b7 ");
}

function pairIsTracked(movements, materialId, colorId) {
  return list(movements).some(function (m) {
    return !!m
      && (m.kind === "receive" || m.kind === "adjust")
      && m.materialId === materialId
      && m.colorId === colorId;
  });
}

/* Live grams for a skipped print key, from the same pieces a tick would use.
   Null when the quote/product/colour cannot be resolved (Dismiss still works). */
function resolveSkipItem(state, quoteId, printKey, stock, filaments) {
  if (!stock || typeof stock.piecesOf !== "function" || typeof stock.productOf !== "function") {
    return null;
  }
  var quote = quoteFor(state, quoteId);
  if (!quote) return null;
  var fils = list(stock.filaments != null ? stock.filaments : filaments);
  var found = null;
  list(quote.lines).forEach(function (line) {
    if (found) return;
    var pieces = list(stock.piecesOf(line));
    if (!pieces.some(function (p) { return p && p.key === printKey && Number(p.qty) > 0; })) return;
    var hit = piecesForKeys(pieces, [printKey], stock.productOf(line), fils);
    if (hit.items && hit.items[0]) found = hit.items[0];
  });
  return found;
}

function overviewSnapshot(state, ui, opts) {
  var inventory = state && state.inventory;
  var filaments = filamentsFromInputs((state && state.inputs) || {});
  var warn = warnGramsOf(state);
  var rows = trackedInventoryRows(inventory, filaments, warn);
  var counts = stockTally(inventory, filaments, warn);
  var stock = opts && opts.stock;
  var moves = list(inventory && inventory.movements);

  var status = ui && STATUS_FILTERS[ui.invStatus] ? ui.invStatus : "all";
  var q = needle(ui && ui.invSearch);
  var shown = rows.filter(function (row) {
    if (status !== "all" && row.status !== STATUS_FILTERS[status]) return false;
    if (!q) return true;
    return (row.materialName + " " + row.colorName).toLowerCase().indexOf(q) >= 0;
  });
  shown.sort(function (a, b) {
    var byMaterial = String(a.materialName).localeCompare(String(b.materialName), undefined, { sensitivity: "base", numeric: true });
    if (byMaterial) return byMaterial;
    return String(a.colorName).localeCompare(String(b.colorName), undefined, { sensitivity: "base", numeric: true });
  });

  var spools = list(filaments).map(function (fil) {
    /* Alphabetical, so the Color dropdown reads like the library and the same
       color sits in the same place whatever order the library was built in. */
    var colors = list(fil.colors)
      .filter(function (c) { return c && typeof c.id === "string" && c.id; })
      .map(function (c) { return { id: c.id, name: String(c.name || ""), hex: String(c.hex || "") }; })
      .sort(function (a, b) {
        return a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true });
      });
    var net = Math.round(Number(fil.netGrams));
    return {
      id: String(fil.id || ""),
      name: String(fil.name || ""),
      netGrams: isFinite(net) && net >= 1 ? net : 0,
      colors: colors,
      noColors: colors.length === 0,
    };
  });

  return {
    warnGrams: warn,
    tiles: [
      { key: "tracked", label: "Tracked colors", count: rows.length },
      { key: "in", label: "In stock", count: counts.in },
      { key: "low", label: "Low", count: counts.low },
      { key: "out", label: "Out", count: counts.out },
    ],
    notDeducted: activeSkippedCount(inventory && inventory.skipped),
    /* Folded by default so a long list does not push the colour table. */
    notDeductedOpen: !!(ui && ui.invNotDeductedOpen),
    /* Which order and piece each counted tick is: grams and canDeduct say whether
       Inventory Deduct can write a consume (colour tracked + live grams). */
    notDeductedRows: activeSkipped(inventory && inventory.skipped).map(function (skip) {
      var split = splitSkipBase(state, skip.base);
      var item = resolveSkipItem(state, split.quoteId, split.key, stock, filaments);
      var grams = item && Number.isInteger(item.grams) && item.grams > 0 ? item.grams : null;
      var tracked = !!(item && pairIsTracked(moves, item.materialId, item.colorId));
      var canDeduct = !!(grams != null && tracked);
      var onHand = canDeduct ? onHandGrams(moves, item.materialId, item.colorId) : null;
      return {
        id: skip.id,
        quoteId: split.quoteId,
        printKey: split.key,
        order: quoteLabel(quoteFor(state, split.quoteId)),
        piece: pieceLabel(split.key, filaments),
        count: skip.count,
        grams: grams,
        gramsLabel: grams != null ? gramsLabel(grams) : "",
        materialId: item ? String(item.materialId || "") : "",
        colorId: item ? String(item.colorId || "") : "",
        canDeduct: canDeduct,
        onHandGrams: onHand,
        afterGrams: canDeduct ? onHand - grams : null,
      };
    }),
    search: ui && ui.invSearch ? String(ui.invSearch) : "",
    status: status,
    statuses: [
      { value: "all", label: "All" },
      { value: "in", label: STATUS_FILTERS.in },
      { value: "low", label: STATUS_FILTERS.low },
      { value: "out", label: STATUS_FILTERS.out },
    ],
    rows: shown.map(function (row) {
      return {
        id: pairId(row.materialId, row.colorId),
        materialId: row.materialId,
        colorId: row.colorId,
        materialName: row.materialName,
        colorName: row.colorName,
        hex: row.hex,
        onHandGrams: row.onHandGrams,
        weightLabel: gramsLabel(row.onHandGrams),
        status: row.status,
        tone: row.tone,
        removedColor: row.removedColor,
        badge: row.removedColor ? "Removed color" : "",
      };
    }),
    empty: rows.length === 0 ? { kind: "untracked" } : shown.length === 0 ? { kind: "no-match" } : null,
    receive: { spools: spools },
  };
}

function historySnapshot(state, ui, opts) {
  var inventory = state && state.inventory;
  var filaments = filamentsFromInputs((state && state.inputs) || {});
  var moves = list(inventory && inventory.movements);
  var tz = opts && opts.tzOffsetMinutes;

  var kind = ui && (ui.histKind === "all" || KIND_LABELS[ui.histKind]) ? ui.histKind : "all";
  var spool = ui && ui.histSpool ? String(ui.histSpool) : "";
  var from = ui && /^\d{4}-\d{2}-\d{2}$/.test(String(ui.histFrom || "")) ? String(ui.histFrom) : "";
  var to = ui && /^\d{4}-\d{2}-\d{2}$/.test(String(ui.histTo || "")) ? String(ui.histTo) : "";
  var q = needle(ui && ui.histSearch);

  function spoolName(materialId, fallback) {
    var fil = filaments.find(function (f) { return f && f.id === materialId; });
    return fil ? String(fil.name || "") : String(fallback || "");
  }

  function orderLabel(m) {
    if (m.kind !== "consume" && m.kind !== "reverse") return "";
    var live = quoteLabel(quoteFor(state, m.quoteId));
    /* A deleted order keeps the label it was ticked under. */
    return live || String(m.label || "");
  }

  var seenSpool = {};
  var spoolOptions = [];
  var all = moves.map(function (m, index) {
    var name = spoolName(m.materialId, m.materialName);
    if (!seenSpool[m.materialId]) {
      seenSpool[m.materialId] = true;
      spoolOptions.push({ id: m.materialId, name: name });
    }
    var fil = filaments.find(function (f) { return f && f.id === m.materialId; });
    var color = fil ? list(fil.colors).find(function (c) { return c && c.id === m.colorId; }) : null;
    var parts = localParts(m.at, tz);
    return {
      index: index,
      m: m,
      parts: parts,
      materialName: name,
      colorName: color ? String(color.name || "") : String(m.colorName || ""),
      hex: color ? String(color.hex || "") : String(m.hex || ""),
      removedColor: !color,
      order: orderLabel(m),
    };
  });
  spoolOptions.sort(function (a, b) {
    return String(a.name).localeCompare(String(b.name), undefined, { sensitivity: "base", numeric: true });
  });

  var filtered = all.filter(function (e) {
    if (kind !== "all" && e.m.kind !== kind) return false;
    if (spool && e.m.materialId !== spool) return false;
    var key = e.parts ? dayKey(e.parts) : "";
    if (from && (!key || key < from)) return false;
    if (to && (!key || key > to)) return false;
    if (!q) return true;
    var hay = [e.materialName, e.colorName, e.order, KIND_LABELS[e.m.kind], e.m.label || ""].join(" ").toLowerCase();
    return hay.indexOf(q) >= 0;
  });
  /* Newest first; the array is append-only, so a later index is a later movement. */
  filtered.sort(function (a, b) {
    var ta = new Date(a.m.at).getTime();
    var tb = new Date(b.m.at).getTime();
    if (ta !== tb && !isNaN(ta) && !isNaN(tb)) return tb - ta;
    return b.index - a.index;
  });

  var days = [];
  var byKey = {};
  filtered.forEach(function (e) {
    var key = e.parts ? dayKey(e.parts) : "undated";
    var day = byKey[key];
    if (!day) {
      day = { key: key, heading: e.parts ? dayHeading(e.parts) : "No date", rows: [] };
      byKey[key] = day;
      days.push(day);
    }
    day.rows.push({
      id: e.m.id,
      time: e.parts ? pad2(e.parts.hour) + ":" + pad2(e.parts.minute) : "",
      materialName: e.materialName,
      colorName: e.colorName,
      hex: e.hex,
      removedColor: e.removedColor,
      kind: e.m.kind,
      kindLabel: KIND_LABELS[e.m.kind],
      tone: KIND_TONES[e.m.kind],
      change: signedGramsLabel(e.m.deltaGrams),
      order: e.order,
      role: ROLE_LABELS[e.m.role] || "",
    });
  });

  return {
    search: ui && ui.histSearch ? String(ui.histSearch) : "",
    spool: spool,
    kind: kind,
    from: from,
    to: to,
    spools: spoolOptions,
    kinds: [{ value: "all", label: "All kinds" }].concat(
      ["receive", "adjust", "consume", "reverse"].map(function (k) { return { value: k, label: KIND_LABELS[k] }; }),
    ),
    days: days,
    total: all.length,
    shown: filtered.length,
    empty: all.length === 0 ? { kind: "none" } : filtered.length === 0 ? { kind: "no-match" } : null,
  };
}

export function buildInventoryView(state, ui, opts) {
  var options = opts || {};
  var view = options.view === "history" ? "history" : "overview";
  return {
    view: view,
    overview: view === "overview" ? overviewSnapshot(state, ui, options) : null,
    history: view === "history" ? historySnapshot(state, ui, options) : null,
  };
}
