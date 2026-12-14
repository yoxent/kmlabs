export function num(v, fallback) {
  var n = typeof v === "number" ? v : parseFloat(v);
  return isFinite(n) ? n : fallback;
}

/* Buyer names are typed in any case; on save each word starts with a capital
   and the rest is lower case, so "juan DE la cruz" becomes "Juan De La Cruz". */
export function titleCaseName(value) {
  var text = String(value == null ? "" : value).trim().replace(/\s+/g, " ");
  if (!text) return "";
  return text.split(" ").map(function (word) {
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  }).join(" ");
}

export function nonNeg(v) {
  return Math.max(0, num(v, 0));
}

export function marginToMarkupPct(marginPct) {
  var m = Math.min(99.999999, Math.max(0, num(marginPct, 0)));
  if (m >= 100) return NaN;
  return m / (100 - m) * 100;
}

export function markupToMarginPct(markupPct) {
  var u = Math.max(0, num(markupPct, 0));
  return u / (100 + u) * 100;
}

export function normalizePricingInputs(inputs) {
  var src = inputs && typeof inputs === "object" ? inputs : {};
  var out = {};
  Object.keys(src).forEach(function (k) {
    if (k === "targetMarginPct" || k === "targetMarkupPct") return;
    out[k] = src[k];
  });
  if (Object.prototype.hasOwnProperty.call(src, "targetMarkupPct")) {
    out.targetMarkupPct = nonNeg(src.targetMarkupPct);
    return out;
  }
  if (Object.prototype.hasOwnProperty.call(src, "targetMarginPct")) {
    var m = num(src.targetMarginPct, NaN);
    if (isFinite(m) && m < 100) out.targetMarkupPct = marginToMarkupPct(m);
    return out;
  }
  return out;
}

export function priceFromUnit(unit, rates) {
  var r = rates || {};
  var markupPct;
  if (Object.prototype.hasOwnProperty.call(r, "markupPct")) {
    markupPct = Math.min(999, Math.max(0, num(r.markupPct, 0)));
  } else if (Object.prototype.hasOwnProperty.call(r, "marginPct")) {
    markupPct = Math.min(999, Math.max(0, marginToMarkupPct(r.marginPct)));
  } else {
    markupPct = 0;
  }
  var taxPct = Math.min(99, Math.max(0, num(r.taxPct, 0)));
  var feePct = Math.min(99, Math.max(0, num(r.feePct, 0)));
  var promoPct = Math.min(99, Math.max(0, num(r.promoPct, 0)));
  var wholesalePct = Math.min(99, Math.max(0, num(r.wholesalePct, 0)));
  var fixedFee = Math.max(0, num(r.fixedFee, 0));
  var shippingPerUnit = Math.max(0, num(r.shipping, 0));

  var taxFactor = 1 - taxPct / 100;
  var promoFactor = 1 - promoPct / 100;
  var takeRateFactor = 1 - (taxPct + feePct) / 100;
  var retained = promoFactor * takeRateFactor;
  var takeTotal = taxPct + feePct;
  var priceImpossible = retained <= 0;
  var thinTake = !priceImpossible && takeTotal >= 90;

  var requiredNet = unit * (1 + markupPct / 100);
  var priceAtMargin = (!priceImpossible && isFinite(requiredNet))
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
    markupPct: markupPct, taxPct: taxPct, feePct: feePct, promoPct: promoPct,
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
/* ---------------- material colors ---------------- */

/* A colour is a name, a hex code, and whether the shop can currently print it.
   Every surface that accepts a colour funnels through normalizeHex so a stray
   "red", "#GGG", or a bare "1a1a1a" can never reach storage as something the
   swatch cannot paint. */
export function normalizeHex(raw) {
  var s = String(raw == null ? "" : raw).trim();
  if (s.charAt(0) === "#") s = s.slice(1);
  /* The three-digit form is shorthand for doubled digits: #abc means #aabbcc. */
  if (/^[0-9a-fA-F]{3}$/.test(s)) {
    s = s.charAt(0) + s.charAt(0) + s.charAt(1) + s.charAt(1) + s.charAt(2) + s.charAt(2);
  }
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return "";
  return "#" + s.toLowerCase();
}

/* A colour record. The name falls back to the hex so a swatch always has
   something to say when hovered, and inStock defaults to true because a colour
   someone just added is one the shop intends to print. */
export function normalizeColor(raw) {
  if (!raw || typeof raw !== "object") return null;
  var hex = normalizeHex(raw.hex);
  if (!hex) return null;
  var name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : hex;
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : "",
    name: name,
    hex: hex,
    inStock: raw.inStock === false ? false : true,
  };
}

/* Round-trips between the notations the colour modal offers. HSL keeps its own
   numbers all the way to hex, so dragging a hue slider does not drift the way
   repeated hex rounding would. */
export function hexToRgb(hex) {
  var h = normalizeHex(hex);
  if (!h) return null;
  return {
    r: parseInt(h.slice(1, 3), 16),
    g: parseInt(h.slice(3, 5), 16),
    b: parseInt(h.slice(5, 7), 16),
  };
}

export function rgbToHex(r, g, b) {
  var clamp = function (v) {
    var n = Math.round(num(v, 0));
    return Math.min(255, Math.max(0, n));
  };
  var part = function (v) { return ("0" + clamp(v).toString(16)).slice(-2); };
  return "#" + part(r) + part(g) + part(b);
}

export function rgbToHsl(r, g, b) {
  var rr = Math.min(255, Math.max(0, num(r, 0))) / 255;
  var gg = Math.min(255, Math.max(0, num(g, 0))) / 255;
  var bb = Math.min(255, Math.max(0, num(b, 0))) / 255;
  var max = Math.max(rr, gg, bb);
  var min = Math.min(rr, gg, bb);
  var d = max - min;
  var l = (max + min) / 2;
  var h = 0;
  var s = 0;
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === rr) h = ((gg - bb) / d) % 6;
    else if (max === gg) h = (bb - rr) / d + 2;
    else h = (rr - gg) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h: h, s: s * 100, l: l * 100 };
}

export function hslToRgb(h, s, l) {
  var hh = ((num(h, 0) % 360) + 360) % 360;
  var ss = Math.min(100, Math.max(0, num(s, 0))) / 100;
  var ll = Math.min(100, Math.max(0, num(l, 0))) / 100;
  var c = (1 - Math.abs(2 * ll - 1)) * ss;
  var x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  var m = ll - c / 2;
  var seg = Math.floor(hh / 60) % 6;
  var rgb = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][seg];
  return {
    r: Math.round((rgb[0] + m) * 255),
    g: Math.round((rgb[1] + m) * 255),
    b: Math.round((rgb[2] + m) * 255),
  };
}

/* A readable name for a colour the shop has not named yet, so a new swatch
   starts with something better than its hex. */
export function colorNameFor(hex) {
  var rgb = hexToRgb(hex);
  if (!rgb) return "";
  var hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
  if (hsl.l <= 8) return "Black";
  if (hsl.l >= 95) return "White";
  if (hsl.s <= 8) return "Grey";
  /* The bands are ordered by hue. Blue has to include 240 exactly, which is
     where a pure blue lands, so its upper edge sits past it rather than on it. */
  var names = [
    [15, "Red"], [45, "Orange"], [70, "Yellow"], [100, "Lime"],
    [160, "Green"], [200, "Teal"], [258, "Blue"], [292, "Indigo"],
    [325, "Purple"], [348, "Pink"], [361, "Red"],
  ];
  for (var i = 0; i < names.length; i++) {
    if (hsl.h < names[i][0]) return names[i][1];
  }
  return "Color";
}

/* A material's colour list. A malformed entry is dropped rather than repaired,
   because a swatch with no paintable hex has nothing to show. */
export function normalizeColorList(raw) {
  if (!Array.isArray(raw)) return [];
  var out = [];
  raw.forEach(function (item) {
    var color = normalizeColor(item);
    if (color) out.push(color);
  });
  return out;
}

/* The order a palette is read in: by name, A to Z. Every place a person picks a
   colour uses this one comparison, so the Materials panel, the quotation's colour
   dialog, and the public order form never list the same palette two ways.

   The stored order is left alone. Re-ordering on read means adding a colour does
   not have to know where it belongs, and a palette someone sorted by hand is not
   silently rewritten. Ties fall back to the id so two colours with one name keep
   a fixed order instead of swapping between renders.

   `numeric` puts "Gray 2" before "Gray 10"; `base` ignores case, so "black"
   does not sort after "White" merely for being lowercase. */
export function compareColorNames(a, b) {
  var an = String((a && a.name) || "").trim();
  var bn = String((b && b.name) || "").trim();
  var cmp = an.localeCompare(bn, undefined, { sensitivity: "base", numeric: true });
  if (cmp) return cmp;
  return String((a && a.id) || "").localeCompare(String((b && b.id) || ""));
}

/* A palette in reading order. A copy is returned, so the caller's stored list
   keeps whatever order it was in. */
export function colorsByName(colors) {
  if (!Array.isArray(colors)) return [];
  return colors.slice().sort(compareColorNames);
}

/* Products in the quotation's item box, A to Z. The stored catalog order is
   left alone, the same way a palette is. Ties fall back to the id. */
export function productsByName(products) {
  if (!Array.isArray(products)) return [];
  return products.slice().sort(compareColorNames);
}

/* What the item box's typed query matches: the product's name, ignoring case
   and the space around the query. An empty query matches everything, so opening
   the list shows the whole catalog. */
export function productNameMatches(name, query) {
  var q = String(query || "").trim().toLowerCase();
  if (!q) return true;
  return String(name || "").toLowerCase().indexOf(q) >= 0;
}

/* ---------------- quote line colorways ---------------- */

/* A colour way is one set of colours plus the number of pieces made in it. A
   product with a Case and a Curve needs both colours for the same pieces, so a
   way holds a colour per part and one quantity for that combination.

   This is not a product variant: the costing sheet keeps a line's price and
   colour identical, because a colour is the same spool at the same rate. Two
   ways of one line differ only in what to print, so a line is still
   qty x unit price and the ways say how that quantity divides. */

/* The colours of one way, keyed by part, in the order the parts are listed.
   A part whose colour was never chosen keeps an empty record so the row still
   names the part instead of silently vanishing. */
export function normalizeColorwayColors(raw) {
  if (!Array.isArray(raw)) return [];
  var out = [];
  raw.forEach(function (c) {
    if (!c || typeof c !== "object") return;
    var hex = normalizeHex(c.hex);
    /* A record with no hex is a part with no colour yet: it has to survive so
       the quote still knows the part exists and the shop can see it is unset. */
    out.push({
      part: typeof c.part === "string" ? c.part : "",
      materialId: typeof c.materialId === "string" ? c.materialId : "",
      colorId: typeof c.colorId === "string" ? c.colorId : "",
      name: typeof c.name === "string" && c.name.trim() ? c.name.trim() : "",
      hex: hex,
    });
  });
  return out;
}

/* One colour way. The quantity is a whole number of pieces because it is a
   count of objects being made, and a way with no quantity is still kept: it is
   how a half-built way looks while the shop is choosing, and dropping it would
   close the row they are typing in. */
export function normalizeColorway(raw, index) {
  if (!raw || typeof raw !== "object") return null;
  var qty = Math.max(0, Math.round(num(raw.qty, 0)));
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : "cw" + (index + 1),
    qty: qty,
    colors: normalizeColorwayColors(raw.colors),
  };
}

/* The ways of one line, in the order they were added. A line with no ways is a
   plain order of one colour, so an empty list means "not split" rather than
   "nothing wanted". Ids are made unique because a duplicated way arrives with
   the id it was copied from. */
export function normalizeColorways(raw) {
  if (!Array.isArray(raw)) return [];
  var seen = {};
  var out = [];
  raw.forEach(function (item, index) {
    var way = normalizeColorway(item, index);
    if (!way) return;
    if (seen[way.id]) way.id = way.id + "-" + (index + 1);
    seen[way.id] = true;
    out.push(way);
  });
  return out;
}

/* What the line's own quantity means once ways exist. The line's quantity is the
   order — how many pieces the buyer asked for — and the ways divide it. Their
   sum must therefore equal it, never exceed it. A line with no ways keeps
   whatever quantity it was given. */
export function colorwayTotalQty(ways) {
  if (!Array.isArray(ways) || !ways.length) return null;
  return ways.reduce(function (sum, w) { return sum + Math.max(0, Math.round(num(w && w.qty, 0))); }, 0);
}

/* How much is left for one way to take, given the line's total and the other
   ways' quantities. This is the ceiling the quantity box enforces.

   `own` is the way being edited: its current value is already counted in the
   line's total, so the ceiling adds it back before subtracting the others. */
export function colorwayQtyCeiling(totalQty, ways, ownId) {
  var total = Math.max(0, Math.round(num(totalQty, 0)));
  var others = 0;
  (Array.isArray(ways) ? ways : []).forEach(function (w) {
    if (!w || w.id === ownId) return;
    others += Math.max(0, Math.round(num(w.qty, 0)));
  });
  return Math.max(0, total - others);
}

/* A way's quantity, clamped to what the line has left for it. Typing 50 into a
   line of 10 pieces with 4 already spoken for stores 6, not 50: the stored number
   is always one the order can actually deliver. */
export function clampColorwayQty(totalQty, ways, ownId, wanted) {
  var want = Math.max(0, Math.round(num(wanted, 0)));
  return Math.min(want, colorwayQtyCeiling(totalQty, ways, ownId));
}

/* The ways' quantities against the line's quantity: is the order fully spoken
   for, over-committed, or still short.

   "over" cannot be reached through the quantity box, which clamps; it is what a
   stored quote looks like after its line quantity was lowered, or after a sync
   from a page built on different numbers. Reporting it is the only honest
   option, because silently rewriting a saved order would change what the buyer
   is getting. */
export function colorwayAllocation(totalQty, ways) {
  var total = Math.max(0, Math.round(num(totalQty, 0)));
  var allocated = colorwayTotalQty(ways) || 0;
  var remaining = total - allocated;
  return {
    total: total,
    allocated: allocated,
    remaining: remaining,
    isOver: remaining < 0,
    isShort: remaining > 0,
    isExact: remaining === 0,
  };
}

/* Copy for the allocation line under several color sets. Overflow (a refused
   type-in) outranks the running total. Callers only show this when there are
   two or more sets — one set is the line qty by definition.

   Raising the line qty leaves a short notice on purpose; adding a color set is
   what absorbs the remainder into the new last set. */
export function colorwayAllocationNotice(line, alloc) {
  if (!alloc) return null;
  var over = line && line.qtyOverflow ? line.qtyOverflow : null;
  if (over) {
    if (over.allowed === 0) {
      return {
        kind: "overflow",
        className: "colorway-alloc is-over",
        role: "alert",
        text:
          "All " + String(over.total) + " pieces are already assigned. "
          + "Reduce another set first to give this one " + String(over.wanted) + ".",
      };
    }
    return {
      kind: "overflow",
      className: "colorway-alloc is-over",
      role: "alert",
      text:
        "Only " + String(over.allowed) + " of " + String(over.total)
        + " left for these colors. " + String(over.wanted) + " was too many.",
    };
  }
  if (alloc.isExact) {
    return {
      kind: "ok",
      className: "colorway-alloc is-ok",
      role: "status",
      text: "All " + String(alloc.total) + " accounted for.",
    };
  }
  if (alloc.isOver) {
    return {
      kind: "over",
      className: "colorway-alloc is-over",
      role: "alert",
      text:
        "Colorways claim " + String(alloc.allocated) + " but the order is "
        + String(alloc.total) + ". Remove " + String(-alloc.remaining) + ".",
    };
  }
  return {
    kind: "short",
    className: "colorway-alloc is-short",
    role: "status",
    text: String(alloc.remaining) + " of " + String(alloc.total) + " still to assign.",
  };
}

/* The name a quote line is shown under. The catalog is the name of record: a
   line stores `name` when its product is picked, so after a Products rename the
   stored copy is the old title and every surface that printed it kept saying the
   old name. Resolving through `productId` at read time means one rename shows
   everywhere — editor, buyer paper, calendar, production — with no write to any
   quote, and so no write to lose when another device saves first.

   `findProduct` is injected because this module does not know the catalog. A
   deleted product (or a line that never picked one) falls back to the stored
   `name`, which is then the memorial title. A picked product whose own name is
   still blank reads "Untitled" so the label never empties a box that names a
   product; with nothing to resolve at all it returns "", and a caller printing a
   row supplies its own placeholder ("Item"). */
export function lineProductLabel(line, findProduct) {
  if (!line) return "";
  var product = line.productId && typeof findProduct === "function"
    ? findProduct(line.productId)
    : null;
  if (product) return String(product.name || "").trim() || "Untitled";
  return String(line.name || "").trim();
}

/* ---------------- what still needs attention ---------------- */

/* Everything left unfinished on one quote, as a flat list of short sentences.

   The Customer orders table shows one warning marker per row rather than a page
   of prose, so the problems are collected here and the caller decides how much
   to show. Each entry names the line it came from, because a quote with four
   lines and one uncoloured part needs to say which of the four.

   These are warnings, not errors: a quote can be saved with any of them, since
   the shop may be quoting before the buyer has decided. They exist so nothing is
   sent out with a blank colour, a blank print, or a split that does not add up. */
/* The list as sentences a person reads: the same text from two lines is one
   sentence, because it is one thing to fix. The count in the Orders badge keeps
   counting lines; this only says each thing once. */
export function issueSentences(issues) {
  var seen = {};
  return (Array.isArray(issues) ? issues : []).reduce(function (out, issue) {
    var text = String((issue && issue.text) || "").trim();
    if (!text || seen[text]) return out;
    seen[text] = true;
    out.push(text);
    return out;
  }, []);
}

export function quoteIssues(quote, partsForLine) {
  var out = [];
  var lines = quote && Array.isArray(quote.lines) ? quote.lines : [];
  if (!lines.length) {
    out.push({ kind: "empty", line: "", text: "No line items." });
    return out;
  }
  /* The delivery date is what the whole production schedule hangs from: the
     latest start, the calendar placement, and the "can it finish in time"
     warning are all derived from it. Without one the order is priced but not
     plannable, so it is reported before any per-line detail. Checked on the
     quote rather than a line because the date belongs to the order. */
  if (!isIsoDate(String(quote && quote.deliveryDate || "").trim())) {
    out.push({
      kind: "delivery",
      line: "",
      text: "No delivery date, so this order cannot be scheduled.",
    });
  }
  lines.forEach(function (line, index) {
    var name = String((line && line.name) || "").trim() || ("Line " + (index + 1));
    var parts = typeof partsForLine === "function" ? (partsForLine(line) || []) : [];
    var ways = line && Array.isArray(line.colorways) ? line.colorways : [];

    /* A line's quantity has to be a real count. Zero means nothing is being
       ordered, which prices to nothing and reads as a mistake. */
    var qty = Math.round(num(line && line.qty, 0));
    if (!(qty > 0)) {
      out.push({ kind: "qty", line: name, text: name + ": quantity is zero." });
      return;
    }

    /* Print text lives on the line, not on a colour set, so it is checked once
       here — before the colour branches, which return early. A part flagged as
       printed text with nothing written cannot go to the printer. */
    var missingPrint = missingPrintTextLabels(line, parts);
    if (missingPrint.length) {
      out.push({
        kind: "print", line: name,
        text: name + ": no print text for " + missingPrint.join(", ") + ".",
      });
    }

    /* Nothing selected yet: worth saying, but only once per line, and not on top
       of the per-part detail below. */
    if (ways.length > 1) {
      var alloc = colorwayAllocation(qty, ways);
      if (alloc.isOver) {
        out.push({
          kind: "over", line: name,
          text: name + ": color sets claim " + alloc.allocated + " of " + alloc.total + " pieces.",
        });
      } else if (alloc.isShort) {
        out.push({
          kind: "short", line: name,
          text: name + ": " + alloc.remaining + " of " + alloc.total + " pieces have no color set.",
        });
      }
      ways.forEach(function (way, i) {
        var missing = missingPartLabels(way, parts);
        if (missing.length) {
          out.push({
            kind: "color", line: name,
            text: name + ", set " + (i + 1) + ": no color for " + missing.join(", ") + ".",
          });
        }
        /* An empty set takes a share of the split without describing anything,
           which is how a zero row looks after a quantity is lowered. */
        var wayQty = Math.round(num(way && way.qty, 0));
        if (wayQty <= 0) {
          out.push({
            kind: "emptySet", line: name,
            text: name + ", set " + (i + 1) + ": makes no pieces.",
          });
        }
      });
      return;
    }

    /* One set, or none: the plain colour case, one colour per part. */
    var single = ways.length === 1 ? ways[0] : line;
    var missingSingle = missingPartLabels(single, parts);
    if (missingSingle.length) {
      out.push({
        kind: "color", line: name,
        text: name + ": no color for " + missingSingle.join(", ") + ".",
      });
    }
  });
  return out;
}

/* A spool's colour the picker can still offer. The picker disables a colour that
   is out of stock and every write refuses one, so it does not count here. */
export function filamentHasPickableColor(fil) {
  var list = fil && Array.isArray(fil.colors) ? fil.colors : [];
  return list.some(function (c) {
    return !!c && c.inStock !== false;
  });
}

/* The library lists colours for this spool and every one is out of stock: the
   one case where "nothing to pick" is not the same as "no palette". */
export function filamentColorsAllOut(fil) {
  var list = fil && Array.isArray(fil.colors) ? fil.colors : [];
  return list.length > 0 && !filamentHasPickableColor(fil);
}

/* The colours a quote cannot be saved without. `quoteIssues` above reports gaps
   as warnings; this is the narrower list the Save and Update buttons refuse on.
   Both read `missingPartLabels` and `colorwayAllocation`, but they do not always
   agree: `quoteIssues` ignores the palette and also flags a set that makes no
   pieces, and this does neither.

   Only a missing colour blocks. A delivery date, print text, an over-committed
   split and an empty set stay warnings, because none of them leaves a piece
   with no colour. Two things are deliberately not gaps:
   - a set that makes no pieces, because it is not part of the order;
   - a part whose material offers nothing to pick (`hasPalette` answers false:
     no colours in the library, or every one out of stock), because a block
     there could never be cleared.

   Each entry carries the line's id so the caller can open that line. */
export function quoteColorGaps(quote, partsForLine, hasPalette) {
  var out = [];
  var lines = quote && Array.isArray(quote.lines) ? quote.lines : [];
  var pickable = typeof hasPalette === "function"
    ? function (part) { return !!part && hasPalette(part.materialId); }
    : function (part) { return !!part; };
  lines.forEach(function (line, index) {
    var lineId = line && typeof line.id === "string" ? line.id : "";
    var name = String((line && line.name) || "").trim() || ("Line " + (index + 1));
    var all = typeof partsForLine === "function" ? (partsForLine(line) || []) : [];
    var parts = all.filter(pickable);
    if (!parts.length) return;
    var qty = Math.round(num(line && line.qty, 0));
    if (!(qty > 0)) return;
    var ways = line && Array.isArray(line.colorways) ? line.colorways : [];

    if (ways.length > 1) {
      var alloc = colorwayAllocation(qty, ways);
      if (alloc.isShort) {
        out.push({
          lineId: lineId, line: name, kind: "short",
          text: name + ": " + alloc.remaining + " of " + alloc.total + " pieces have no color set.",
        });
      }
      ways.forEach(function (way, i) {
        if (!(Math.round(num(way && way.qty, 0)) > 0)) return;
        var missing = missingPartLabels(way, parts);
        if (missing.length) {
          out.push({
            lineId: lineId, line: name, kind: "color",
            text: name + ", set " + (i + 1) + ": no color for " + missing.join(", ") + ".",
          });
        }
      });
      return;
    }

    var single = ways.length === 1 ? ways[0] : line;
    var missingSingle = missingPartLabels(single, parts);
    if (missingSingle.length) {
      out.push({
        lineId: lineId, line: name, kind: "color",
        text: name + ": no color for " + missingSingle.join(", ") + ".",
      });
    }
  });
  return out;
}

/* The print text a quote cannot be saved without. Sibling of `quoteColorGaps`,
   narrowed the same way: `quoteIssues` already reports a missing print as a
   warning, and this is the list the Save button refuses on.

   Print text lives on the line, not on a colour set — `missingPrintTextLabels`
   reads `line.printTexts`, and `quoteIssues` calls it once per line before the
   colour-set branch — so the only two conditions are the line's own quantity and
   a print-enabled part with nothing written for it. A set that makes no pieces
   needs no text: it makes nothing, and it is already a warning of its own.

   Each entry carries the line's id so the caller can open that line. */
export function quotePrintTextGaps(quote, partsForLine) {
  var out = [];
  var lines = quote && Array.isArray(quote.lines) ? quote.lines : [];
  lines.forEach(function (line, index) {
    var qty = Math.round(num(line && line.qty, 0));
    if (!(qty > 0)) return;
    var parts = typeof partsForLine === "function" ? (partsForLine(line) || []) : [];
    var missing = missingPrintTextLabels(line, parts);
    if (!missing.length) return;
    var lineId = line && typeof line.id === "string" ? line.id : "";
    var name = String((line && line.name) || "").trim() || ("Line " + (index + 1));
    out.push({
      lineId: lineId, line: name, kind: "print",
      text: name + ": no print text for " + missing.join(", ") + ".",
    });
  });
  return out;
}

/* Which flagged print parts still have no words. The quotation stores the text
   under the product part's id (see `alignLinePrintParts`); the label returned
   here is still the name a person reads. A blank or whitespace-only entry counts
   as missing. An older line that still keeps one printText string counts as
   filled when exactly one part is flagged, the same rule the editor uses when it
   migrates that string. */
export function missingPrintTextLabels(line, parts) {
  var flagged = [];
  (Array.isArray(parts) ? parts : []).forEach(function (part) {
    var ref = printTextPartRef(part);
    if (ref) flagged.push(ref);
  });
  if (!flagged.length) return [];
  alignLinePrintParts(line, flagged);
  var filled = {};
  var rows = Array.isArray(line && line.printTexts) ? line.printTexts : [];
  var anyText = false;
  rows.forEach(function (row) {
    if (!row || typeof row !== "object") return;
    var text = String(row.text == null ? "" : row.text).replace(/\r\n/g, "\n").trim();
    if (!text) return;
    anyText = true;
    var key = typeof row.part === "string" ? row.part.trim() : "";
    if (key) filled[key] = true;
  });
  if (!anyText && line && typeof line.printText === "string" && flagged.length === 1) {
    var legacy = String(line.printText).replace(/\r\n/g, "\n").trim();
    if (legacy) filled[flagged[0].storageKey] = true;
  }
  var missing = [];
  flagged.forEach(function (ref) {
    if (!filled[ref.storageKey]) missing.push(ref.name);
  });
  return missing;
}

function printTextPartRef(part) {
  var source = part && part.printPart;
  if (!source || source.isPrintText !== true) return null;
  var id = typeof source.id === "string" ? source.id.trim() : "";
  var name = typeof source.name === "string" ? source.name.trim() : "";
  if (!name) name = "Part";
  return { id: id, name: name, storageKey: id || name };
}

/* Which of a set's parts have no colour, by the label a person reads. Shared by
   the line panel and the issue list so the two cannot disagree about what
   counts as uncoloured. */
export function missingPartLabels(way, parts) {
  var out = [];
  (Array.isArray(parts) ? parts : []).forEach(function (part) {
    if (!part) return;
    var found = null;
    (Array.isArray(way && way.colors) ? way.colors : []).forEach(function (c) {
      if (c && c.part === part.key && normalizeHex(c.hex)) found = c;
    });
    if (!found) out.push(String(part.label || part.key || "this part"));
  });
  return out;
}

/* A public order used to record a colour under the part's name. The quotation
   addresses a part by its key, which is the material requirement id, so those
   colours sat on the line while every picker still said "Choose color".

   When a stored part is not already a key, and it names exactly one part by
   its label or its print name, it is rewritten onto that key. A name that
   matches two parts is left alone: guessing would put the colour on the wrong
   one. Running this again changes nothing, because a key already matches. */
export function alignLineColorParts(line, parts) {
  if (!line || !Array.isArray(parts) || !parts.length) return;
  var keys = {};
  parts.forEach(function (p) {
    if (p && typeof p.key === "string" && p.key) keys[p.key] = true;
  });
  function keyFor(stored) {
    if (typeof stored !== "string" || !stored || keys[stored]) return stored;
    var hits = [];
    parts.forEach(function (p) {
      if (!p || typeof p.key !== "string" || !p.key) return;
      if (hits.indexOf(p.key) >= 0) return;
      var label = typeof p.label === "string" ? p.label : "";
      var named = p.printPart && typeof p.printPart.name === "string" ? p.printPart.name.trim() : "";
      if (stored === label || (named && stored === named)) hits.push(p.key);
    });
    return hits.length === 1 ? hits[0] : stored;
  }
  function rewrite(list) {
    if (!Array.isArray(list)) return;
    list.forEach(function (c) {
      if (!c || typeof c !== "object") return;
      var next = keyFor(c.part);
      if (typeof next === "string" && next && next !== c.part) c.part = next;
    });
  }
  rewrite(line.colors);
  (Array.isArray(line.colorways) ? line.colorways : []).forEach(function (way) {
    if (way) rewrite(way.colors);
  });
}

/* Print text used to be stored under the part's display name. Renaming the part
   ("Curve" → "Curved Text") left half the book on the old label while the editor
   looked up the new one, so the fold showed empty Custom text and the words sat
   on an orphaned key.

   New rows store the product part's id. When a stored key is not already an id,
   and it names exactly one print-flagged part, it is rewritten onto that id. A
   product with exactly one print-flagged part also absorbs any leftover name key
   onto that id — that is what heals a rename when the old label is gone from the
   product. Two flagged parts and an ambiguous name are left alone. Running this
   again changes nothing, because an id already matches. */
export function alignLinePrintParts(line, printParts) {
  if (!line || !Array.isArray(printParts) || !printParts.length) return;
  if (!Array.isArray(line.printTexts) || !line.printTexts.length) return;
  var byId = {};
  var named = [];
  printParts.forEach(function (p) {
    if (!p || typeof p.id !== "string" || !p.id) return;
    byId[p.id] = true;
    named.push({
      id: p.id,
      name: typeof p.name === "string" ? p.name.trim() : "",
    });
  });
  if (!named.length) return;
  function keyFor(stored) {
    if (typeof stored !== "string" || !stored) return stored;
    if (byId[stored]) return stored;
    var hits = [];
    named.forEach(function (p) {
      if (!p.name || hits.indexOf(p.id) >= 0) return;
      if (stored === p.name) hits.push(p.id);
    });
    if (hits.length === 1) return hits[0];
    if (named.length === 1) return named[0].id;
    return stored;
  }
  line.printTexts.forEach(function (row) {
    if (!row || typeof row !== "object") return;
    var stored = typeof row.part === "string" ? row.part.trim() : "";
    var next = keyFor(stored);
    if (typeof next === "string" && next && next !== row.part) row.part = next;
  });
}


/* Makes the ways add up to the line's quantity by moving the shortfall onto the
   last way, which is the one just added and therefore the one still being
   filled in. Used when a way is added: the line already says how many pieces
   are wanted, so a new way starts with whatever the others left, not with zero
   demanding the user re-total the order by hand.

   Nothing is taken from an earlier way: a way the shop already set up is left
   exactly as it was, even if that means the last way gets nothing. */
export function absorbRemainderIntoLastWay(totalQty, ways) {
  var list = Array.isArray(ways) ? ways : [];
  if (!list.length) return list;
  var last = list[list.length - 1];
  var ceiling = colorwayQtyCeiling(totalQty, list, last.id);
  last.qty = ceiling;
  return list;
}

/* Whether every way is ready: a quantity above zero and a colour for each part
   the product has. An unfinished way is not an error to block the whole quote
   with, but it is what the line has to report, so the shop can see the one row
   still needs attention. */
export function colorwayIsComplete(way, parts) {
  if (!way || !(num(way.qty, 0) > 0)) return false;
  var list = Array.isArray(parts) ? parts : [];
  if (!list.length) return true;
  var byPart = {};
  (Array.isArray(way.colors) ? way.colors : []).forEach(function (c) {
    if (c && typeof c.part === "string" && normalizeHex(c.hex)) byPart[c.part] = true;
  });
  return list.every(function (p) { return !!(p && byPart[p.key]); });
}

/* The name and hex a stored line colour still points at: the live library's
   record for the same material and `colorId`, else the stored copy.

   Display only. `piecePrintKey` is built from the stored record, so a rename
   never moves a tick, a `completedPrints` key or a stock movement id. A record
   with no `colorId` (saved before ids were stored) or a colour the library no
   longer has keeps its stored copy.

   `findFilament(id)` is the caller's own library lookup, so a read never builds
   the spool list. No lookup (an older caller) or no such colour: stored copy. */
export function liveColorRecord(findFilament, record) {
  if (!record || typeof record !== "object") return record;
  var colorId = typeof record.colorId === "string" ? record.colorId : "";
  /* No stored hex means the part was never painted; the library must not paint
     it now. */
  if (!colorId || !normalizeHex(record.hex)) return record;
  var fil = typeof findFilament === "function" ? findFilament(record.materialId) : null;
  var colors = fil && Array.isArray(fil.colors) ? fil.colors : [];
  for (var j = 0; j < colors.length; j++) {
    var live = colors[j];
    if (!live || live.id !== colorId) continue;
    return Object.assign({}, record, {
      name: typeof live.name === "string" && live.name ? live.name : record.name,
      hex: normalizeHex(live.hex) || record.hex,
    });
  }
  return record;
}

/* The colour names of one way, joined, for the flat surfaces a colourway has to
   survive: the preview, the PNG, and a pasted chat message. Parts are named only
   when there is more than one, because "Black" reads better than "Case Black"
   on a single-part product.

   `parts` is the same list the picker uses, so a stored part key can be shown
   with the label a person reads ("Case") rather than the key it is stored under
   ("case"). A key with no matching part falls back to itself. */
export function colorwayColorText(way, parts, findFilament) {
  /* The name and hex come from the live library when the record still names a
     colour (`liveColorRecord`), so a rename shows on every read surface. */
  var list = normalizeColorwayColors(way && way.colors).map(function (c) {
    return liveColorRecord(findFilament, c);
  });
  var chosen = list.filter(function (c) { return !!c.hex; });
  var labelFor = {};
  (Array.isArray(parts) ? parts : []).forEach(function (p) {
    if (p && typeof p.key === "string" && p.key) labelFor[p.key] = String(p.label || p.key);
  });
  var multi = chosen.length > 1;
  return chosen
    .map(function (c) {
      if (!multi) return c.name;
      return (labelFor[c.part] || c.part) + " " + c.name;
    })
    .join(", ");
}


export function defaultPlaFilament(pricePerKg) {  var price = 1000;
  if (pricePerKg != null && pricePerKg !== "" && isFinite(Number(pricePerKg))) price = nonNeg(pricePerKg);
  return { id: "pla", name: "PLA", spoolPrice: price, netGrams: 1000 };
}

export function normalizeFilament(raw, fallbackPrice) {
  var fallback = defaultPlaFilament(fallbackPrice);
  if (!raw || typeof raw !== "object") return fallback;
  var name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : fallback.name;
  var net = nonNeg(raw.netGrams);
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : "",
    name: name,
    spoolPrice: raw.spoolPrice == null || raw.spoolPrice === "" ? fallback.spoolPrice : nonNeg(raw.spoolPrice),
    netGrams: net > 0 ? net : fallback.netGrams,
    colors: normalizeColorList(raw.colors)
  };
}

/* A machine that already knows the material library must not lose it to a save
   from an older page that has no filaments list. A real list, including a
   reset back to PLA, is kept as sent.

   The same rule applies one level down, to each spool's colours: a page built
   before colours existed sends spools without the key, and writing that
   verbatim would empty every palette. A row that omits the key keeps the stored
   colours; a row that sends one — even an empty list, which is how the shop
   clears a palette — always wins. */
export function mergeSharedFilaments(incomingInputs, storedInputs) {
  var incomingList = incomingInputs && incomingInputs.filaments;
  if (Array.isArray(incomingList) && incomingList.length > 0) {
    return Object.assign({}, incomingInputs || {}, {
      filaments: keepSpoolColors(incomingList, storedInputs && storedInputs.filaments),
    });
  }
  var storedList = storedInputs && storedInputs.filaments;
  if (!Array.isArray(storedList) || storedList.length === 0) return incomingInputs || {};
  var next = Object.assign({}, incomingInputs || {});
  next.filaments = storedList;
  return next;
}

function keepSpoolColors(incomingList, storedList) {
  if (!Array.isArray(storedList) || storedList.length === 0) return incomingList;
  var storedById = {};
  storedList.forEach(function (fil) {
    if (fil && typeof fil.id === "string" && fil.id) storedById[fil.id] = fil;
  });
  return incomingList.map(function (fil) {
    if (!fil || typeof fil !== "object" || !fil.id) return fil;
    if (Object.prototype.hasOwnProperty.call(fil, "colors")) return fil;
    var prior = storedById[fil.id];
    if (!prior || !Array.isArray(prior.colors)) return fil;
    return Object.assign({}, fil, { colors: prior.colors });
  });
}

export function filamentsFromInputs(src) {
  var price = src && src.pricePerKg;
  var list = src && src.filaments;
  if (!Array.isArray(list) || list.length === 0) return [defaultPlaFilament(price)];
  var seen = {};
  return list.map(function (item, index) {
    var fil = normalizeFilament(item, price);
    /* A missing or repeated id is not the PLA spool. PLA is only the spool that
       actually carries that id. A stand-in is numbered past every id already
       used, so inserting a spool cannot rename the one beside it. */
    var id = fil.id;
    if (!id || seen[id]) {
      var n = index + 1;
      do { id = "fil" + n; n += 1; } while (seen[id]);
      fil = Object.assign({}, fil, { id: id });
    }
    seen[id] = true;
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
    /* Kept blank when nobody measured one: the draw then follows the nameplate. */
    avgWatts: raw.avgWatts == null || raw.avgWatts === "" ? "" : nonNeg(raw.avgWatts),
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

/* Shop settings are single values, and the same rule the two lists above follow
   applies to them: a page built before a setting existed sends no key for it,
   and writing that payload verbatim would erase the setting for every machine.
   A key the incoming payload omits is restored from the stored record. A key it
   does send always wins, so a real change — including a deliberate zero — is
   never mistaken for a page that has not learned the setting yet.

   The two lists are excluded here because they have their own rules above; a
   list key must be handled as a list, not copied as an opaque value. */
export var SHARED_INPUT_LISTS = ["filaments", "printers"];

export function mergeSharedInputs(incomingInputs, storedInputs) {
  var incoming = incomingInputs && typeof incomingInputs === "object" ? incomingInputs : {};
  var stored = storedInputs && typeof storedInputs === "object" ? storedInputs : {};
  var next = Object.assign({}, incoming);
  Object.keys(stored).forEach(function (key) {
    if (SHARED_INPUT_LISTS.indexOf(key) >= 0) return;
    if (Object.prototype.hasOwnProperty.call(incoming, key)) return;
    next[key] = stored[key];
  });
  return next;
}

/* What a page has seen of the filament and printer libraries: spool ids, color
   ids keyed "spoolId:colorId", printer ids. A conflict retry needs it to tell a
   row another device added (never seen) from a row this page deleted (seen, now
   gone). Returns a fresh `{ spools, colors, printers }` when `into` is omitted,
   else adds to `into`. */
export function noteLibraryRead(inputs, into) {
  var read = into || { spools: {}, colors: {}, printers: {} };
  var spools = inputs && Array.isArray(inputs.filaments) ? inputs.filaments : [];
  spools.forEach(function (spool) {
    if (!spool || !spool.id) return;
    read.spools[spool.id] = true;
    (Array.isArray(spool.colors) ? spool.colors : []).forEach(function (color) {
      if (color && color.id) read.colors[spool.id + ":" + color.id] = true;
    });
  });
  var printers = inputs && Array.isArray(inputs.printers) ? inputs.printers : [];
  printers.forEach(function (printer) {
    if (printer && printer.id) read.printers[printer.id] = true;
  });
  return read;
}

/* A write that came back 409 is retried with this page's own `inputs` over the
   fresh server copy. This page's library is only as new as its last pull, so that
   would drop a spool, color or printer another device added since. Put those back:
   every row the server has that this page lacks AND has never read. A row the page
   did read and no longer has is a deliberate delete and stays deleted; a row both
   have keeps this page's version (its own edit wins). Pure: returns
   `{ inputs, added }` and leaves both arguments alone. */
export function keepUnreadLibraryRows(mineInputs, serverInputs, read) {
  var seen = read || { spools: {}, colors: {}, printers: {} };
  var mine = mineInputs && typeof mineInputs === "object" ? mineInputs : {};
  var server = serverInputs && typeof serverInputs === "object" ? serverInputs : {};
  var added = false;
  var next = Object.assign({}, mine);

  if (Array.isArray(server.filaments) && Array.isArray(mine.filaments)) {
    var byId = {};
    mine.filaments.forEach(function (spool) { if (spool && spool.id) byId[spool.id] = true; });
    var spools = mine.filaments.map(function (spool) {
      if (!spool || !spool.id || !Array.isArray(spool.colors)) return spool;
      var theirs = server.filaments.filter(function (s) { return s && s.id === spool.id; })[0];
      if (!theirs || !Array.isArray(theirs.colors)) return spool;
      var have = {};
      spool.colors.forEach(function (c) { if (c && c.id) have[c.id] = true; });
      var extra = theirs.colors.filter(function (c) {
        return c && c.id && !have[c.id] && !seen.colors[spool.id + ":" + c.id];
      });
      if (!extra.length) return spool;
      added = true;
      return Object.assign({}, spool, { colors: spool.colors.concat(extra) });
    });
    server.filaments.forEach(function (spool) {
      if (!spool || !spool.id || byId[spool.id] || seen.spools[spool.id]) return;
      spools.push(spool);
      byId[spool.id] = true;
      added = true;
    });
    next.filaments = spools;
  }

  if (Array.isArray(server.printers) && Array.isArray(mine.printers)) {
    var havePrinter = {};
    mine.printers.forEach(function (p) { if (p && p.id) havePrinter[p.id] = true; });
    var printers = mine.printers.slice();
    server.printers.forEach(function (p) {
      if (!p || !p.id || havePrinter[p.id] || seen.printers[p.id]) return;
      printers.push(p);
      havePrinter[p.id] = true;
      added = true;
    });
    next.printers = printers;
  }

  return { inputs: next, added: added };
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

/* The watts a printer actually pulls while printing. A measured average wins;
   blank (or an explicit 0, which no printer draws) falls back to the nameplate
   `watts`, so a shop that never measures one sees the figure it always saw and
   changing the nameplate still moves an unmeasured printer's draw with it. */
export function printerDrawWatts(printer) {
  var measured = nonNeg(printer && printer.avgWatts);
  return measured > 0 ? measured : nonNeg(printer && printer.watts);
}

export function printerHourlySplit(printer, kwh) {
  var life = num(printer && printer.lifeHours, 1);
  if (!isFinite(life) || life < 1) life = 1;
  var drawWatts = printerDrawWatts(printer);
  /* kWh per hour is the quantity; the tariff is the only price input, so a new
     electricity rate moves the pesos and never the energy. */
  var kwhPerHour = drawWatts / 1000;
  var electricityPerHour = kwhPerHour * nonNeg(kwh);
  var machineCostPerHour = nonNeg(printer && printer.purchasePrice) / life
    + nonNeg(printer && printer.maintPerHour);
  return {
    drawWatts: drawWatts,
    kwhPerHour: kwhPerHour,
    electricityPerHour: electricityPerHour,
    machineCostPerHour: machineCostPerHour,
    perHour: electricityPerHour + machineCostPerHour,
  };
}

export function printerPerHour(printer, kwh) {
  return printerHourlySplit(printer, kwh).perHour;
}

export function printerRates(src) {
  var kwh = nonNeg(src && src.kwh);
  return printersFromInputs(src).map(function (printer) {
    var split = printerHourlySplit(printer, kwh);
    return {
      id: printer.id,
      name: printer.name,
      watts: printer.watts,
      avgWatts: printer.avgWatts === undefined ? "" : printer.avgWatts,
      drawWatts: split.drawWatts,
      purchasePrice: printer.purchasePrice,
      lifeHours: printer.lifeHours,
      maintPerHour: printer.maintPerHour,
      electricityPerHour: split.electricityPerHour,
      machineCostPerHour: split.machineCostPerHour,
      perHour: split.perHour,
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

function printerRateSplitFor(product, rates) {
  var list = rates && Array.isArray(rates.printers) ? rates.printers : [];
  if (!list.length) {
    var combined = nonNeg(rates && rates.perHour);
    return { kwhPerHour: 0, electricityPerHour: 0, machineCostPerHour: combined, perHour: combined };
  }
  var id = resolvePrinterId(product && product.printerId, list);
  var printer = list[0];
  for (var i = 0; i < list.length; i++) {
    if (list[i].id === id) { printer = list[i]; break; }
  }
  var hasParts = printer
    && (printer.watts != null || printer.avgWatts != null || printer.purchasePrice != null
      || printer.maintPerHour != null || printer.electricityPerHour != null
      || printer.machineCostPerHour != null);
  if (!hasParts) {
    var ph = nonNeg(printer && printer.perHour);
    return { kwhPerHour: 0, electricityPerHour: 0, machineCostPerHour: ph, perHour: ph };
  }
  if (printer.electricityPerHour != null && printer.machineCostPerHour != null) {
    var tariff = nonNeg(rates && rates.kwh);
    var cash = nonNeg(printer.electricityPerHour);
    var draw = printerDrawWatts(printer);
    /* A stored split that carries only pesos still knows its energy: the draw
       divided by 1000, or the pesos over the tariff when the draw is unknown. */
    var kwhPerHour = draw > 0 ? draw / 1000 : (tariff > 0 ? cash / tariff : 0);
    return {
      kwhPerHour: kwhPerHour,
      electricityPerHour: cash,
      machineCostPerHour: nonNeg(printer.machineCostPerHour),
      perHour: cash + nonNeg(printer.machineCostPerHour),
    };
  }
  return printerHourlySplit(printer, nonNeg(rates && rates.kwh));
}

function printerRateFor(product, rates) {
  return printerRateSplitFor(product, rates).perHour;
}

/* ---------------- saved rate sets ----------------

   The shop's rates change with electricity and with what a spool costs. A quote
   has to keep the figures it was priced against, and an old order sometimes has
   to be re-costed deliberately at a rate that is no longer current.

   A rate set is a named copy of `inputs` — the Calculator fields and the material
   library together, because both feed what a piece costs. Quotes point at a set;
   nothing reads the live Calculator to decide what an old order cost.

   Stored on the shared record as `state.rateSets`, so every device sees the same
   list and a quote's chosen set survives a reload. */

export var RATE_SET_LIMIT = 60;

/* A set is everything that feeds costing. Colours are excluded on purpose: they
   are a palette for the order form, not a rate, and copying them would make each
   set large and make a renamed colour look like a rate change. */
export function rateSetInputs(inputs) {
  var raw = inputs && typeof inputs === "object" ? inputs : {};
  var src = normalizePricingInputs(raw);
  var copy = {};
  Object.keys(src).forEach(function (k) {
    if (k === "filaments" || k === "printers") return;
    /* `pricePerKg` is an alias for the first spool's price that the live state
       keeps in step and a stored copy cannot. `filamentsFromInputs` falls back to
       it when the list is empty, so a stale one would become the rate: a slot
       whose spool says 800 would price PLA at 5.00 a gram from a leftover 5000. */
    if (k === "pricePerKg") return;
    copy[k] = src[k];
  });
  copy.filaments = filamentsFromInputs(raw).map(function (f) {
    return { id: f.id, name: f.name, spoolPrice: f.spoolPrice, netGrams: f.netGrams };
  });
  copy.printers = printersFromInputs(raw).map(function (p) {
    return {
      id: p.id, name: p.name, watts: p.watts, avgWatts: p.avgWatts,
      purchasePrice: p.purchasePrice, lifeHours: p.lifeHours, maintPerHour: p.maintPerHour
    };
  });
  return copy;
}

/* Two rate sets are the same when they would cost a piece the same. Compared on
   the values that are used, not on object identity, so re-saving an unchanged
   set does not create a duplicate. */
export function rateSetFingerprint(inputs) {
  var i = rateSetInputs(inputs);
  var keys = Object.keys(i).sort();
  var out = {};
  keys.forEach(function (k) {
    if (k === "filaments" || k === "printers") return;
    var v = i[k];
    if (typeof v === "number" || typeof v === "string" || typeof v === "boolean") out[k] = v;
  });
  out.filaments = i.filaments.map(function (f) {
    return [f.id, nonNeg(f.spoolPrice), nonNeg(f.netGrams)];
  });
  out.printers = i.printers.map(function (p) {
    return [
      p.id, nonNeg(p.watts), nonNeg(p.avgWatts), nonNeg(p.purchasePrice),
      nonNeg(p.lifeHours), nonNeg(p.maintPerHour),
    ];
  });
  return JSON.stringify(out);
}

/* ---------------- the product half of a rate set ----------------

   A piece's cost needs the shop rates AND the product's own figures: labour,
   design, hardware, finishing, packaging, other lines, the batch, grams, minutes,
   and which printer. A set that restored only electricity and spool prices would
   restore a suggested price that never existed.

   Only what a price reads is copied. A product's name, print-text flag, palette,
   Show on order form and round price are its definition, not its rate, and a
   stored name would rename a product on the way back. */

/* The costing fields of one product, keyed by id, with a display `label` that is
   read only when the live product cannot be found. */
export function productRateSet(product) {
  var p = product && typeof product === "object" ? product : {};
  var reqs = Array.isArray(p.materialRequirements) ? p.materialRequirements : [];
  var parts = Array.isArray(p.parts) ? p.parts : [];
  var other = Array.isArray(p.otherCosts) ? p.otherCosts : [];
  return {
    id: typeof p.id === "string" ? p.id : "",
    /* For a row whose product was deleted. Never applied, never fingerprinted. */
    label: typeof p.name === "string" ? p.name : "",
    laborCost: nonNeg(p.laborCost),
    laborBasis: laborBasis(p),
    design: nonNeg(p.design),
    hardware: nonNeg(p.hardware),
    finishing: nonNeg(p.finishing),
    packaging: nonNeg(p.packaging),
    /* The amount is the money. The name is not read by any figure, so a slot
       carries none: storing it would rename the shop's rows on the way back. */
    otherCosts: other.map(function (line) {
      return {
        id: line && typeof line.id === "string" ? line.id : "",
        amount: nonNeg(line && line.amount)
      };
    }),
    batchQuantity: batchPlan(p).planned,
    successfulQuantity: batchPlan(p).successful,
    printerId: typeof p.printerId === "string" ? p.printerId : "",
    materials: reqs.map(function (req) {
      return {
        id: req && typeof req.id === "string" ? req.id : "",
        materialId: partMaterialId(req),
        grams: nonNeg(req && req.grams),
        basis: measurementBasis(req)
      };
    }),
    parts: parts.map(function (part) {
      return {
        id: part && typeof part.id === "string" ? part.id : "",
        minutes: nonNeg(part && part.minutes),
        basis: measurementBasis(part)
      };
    })
  };
}

/* Every product's costing figures, for storing in a set. */
export function rateSetProducts(products) {
  return (Array.isArray(products) ? products : [])
    .filter(function (p) { return p && typeof p.id === "string" && p.id; })
    .map(productRateSet);
}

/* The product half folded into a fingerprint. `label` is left out on purpose: a
   rename is not a rate change, and a set's figures must not look different
   because someone retyped a name. */
export function productRateSetFingerprint(rows) {
  return (Array.isArray(rows) ? rows : []).map(function (r) {
    return [
      String(r && r.id || ""),
      nonNeg(r && r.laborCost), String(r && r.laborBasis || "per_unit"),
      nonNeg(r && r.design), nonNeg(r && r.hardware),
      nonNeg(r && r.finishing), nonNeg(r && r.packaging),
      (Array.isArray(r && r.otherCosts) ? r.otherCosts : []).map(function (l) {
        return [String(l && l.id || ""), nonNeg(l && l.amount)];
      }),
      nonNeg(r && r.batchQuantity), nonNeg(r && r.successfulQuantity),
      String(r && r.printerId || ""),
      (Array.isArray(r && r.materials) ? r.materials : []).map(function (m) {
        return [String(m && m.id || ""), String(m && m.materialId || ""), nonNeg(m && m.grams), String(m && m.basis || "per_unit")];
      }),
      (Array.isArray(r && r.parts) ? r.parts : []).map(function (x) {
        return [String(x && x.id || ""), nonNeg(x && x.minutes), String(x && x.basis || "per_unit")];
      })
    ];
  });
}

/* A set's stored figures, as `inputs` objects the tabs can render. Spools and
   printers in the library that the set does not name are LEFT ALONE: a spool's
   colours live inside its own row, so dropping it to match a set would delete a
   palette as a side effect of restoring a price. */
export function inputsWithRateSet(inputs, slotInputs) {
  var live = inputs && typeof inputs === "object" ? inputs : {};
  var slot = slotInputs && typeof slotInputs === "object" ? slotInputs : {};
  var next = Object.assign({}, live);
  Object.keys(slot).forEach(function (k) {
    if (k === "filaments" || k === "printers") return;
    next[k] = slot[k];
  });

  var slotFils = Array.isArray(slot.filaments) ? slot.filaments : [];
  var liveFils = filamentsFromInputs(live).map(function (f) { return Object.assign({}, f); });
  var liveHasLibrary = Array.isArray(live.filaments) && live.filaments.length > 0;
  var byFil = {};
  liveFils.forEach(function (f) { byFil[f.id] = f; });
  slotFils.forEach(function (saved) {
    if (!saved || typeof saved.id !== "string" || !saved.id) return;
    var row = byFil[saved.id];
    if (!row) {
      /* A rate row the library does not have is a rate, not a spool. Adding it
         here made a spool with an empty palette, and the next save wrote that
         over the shop's colours (`fil-e2e:0`). A book with no library at all
         still gets the rows, so a fresh shop starts from its slot. */
      if (liveHasLibrary) return;
      liveFils.push({
        id: saved.id,
        name: typeof saved.name === "string" && saved.name ? saved.name : saved.id,
        spoolPrice: nonNeg(saved.spoolPrice),
        netGrams: nonNeg(saved.netGrams) > 0 ? nonNeg(saved.netGrams) : 1000,
        colors: []
      });
      byFil[saved.id] = liveFils[liveFils.length - 1];
      return;
    }
    /* The palette stays: it is the Materials tab's, not a rate's. */
    row.spoolPrice = nonNeg(saved.spoolPrice);
    row.netGrams = nonNeg(saved.netGrams) > 0 ? nonNeg(saved.netGrams) : row.netGrams;
  });
  next.filaments = liveFils;

  var slotPrs = Array.isArray(slot.printers) ? slot.printers : [];
  var livePrs = printersFromInputs(live).map(function (p) { return Object.assign({}, p); });
  var byPrn = {};
  livePrs.forEach(function (p) { byPrn[p.id] = p; });
  slotPrs.forEach(function (saved) {
    if (!saved || typeof saved.id !== "string" || !saved.id) return;
    var row = byPrn[saved.id];
    if (row) {
      row.watts = nonNeg(saved.watts);
      row.purchasePrice = nonNeg(saved.purchasePrice);
      row.lifeHours = num(saved.lifeHours, 1) >= 1 ? num(saved.lifeHours, 1) : 1;
      row.maintPerHour = nonNeg(saved.maintPerHour);
      return;
    }
    livePrs.push({
      id: saved.id,
      name: typeof saved.name === "string" && saved.name ? saved.name : saved.id,
      watts: nonNeg(saved.watts),
      purchasePrice: nonNeg(saved.purchasePrice),
      lifeHours: num(saved.lifeHours, 1) >= 1 ? num(saved.lifeHours, 1) : 1,
      maintPerHour: nonNeg(saved.maintPerHour)
    });
  });
  next.printers = livePrs;

  /* The alias the live state keeps in step. Derived here rather than copied, or a
     set's stale copy would become the rate when the spool list is empty. */
  next.pricePerKg = spoolPerGram(next.filaments[0]) * 1000;
  return next;
}

/* A set's product figures folded into the live list.

   Per product id: one in both takes the set's figures; one only live is left at
   its own, because it did not exist when the set was saved; one only in the set is
   skipped, because the shop deleted it and a set is not a backup of the catalogue.

   Name, flags, palette and round price are never touched. `label` is read only to
   name a product whose live row is gone. */
/* Other-line names are product data, not rates. Slots store amounts only, and
   applying a slot replaces the live otherCosts list, so a name would be lost for
   any line the destination slot omits. Park every known name by id on the
   product: visible rows refresh the map, omitted rows keep the last name the
   shop typed, and a reload must keep this map or Dec→Nov→Dec blanks again. */
export function otherCostNamesFrom(product) {
  var names = {};
  var prior = product && product.otherCostNames;
  if (prior && typeof prior === "object") {
    Object.keys(prior).forEach(function (id) {
      if (typeof prior[id] === "string") names[id] = prior[id];
    });
  }
  (Array.isArray(product && product.otherCosts) ? product.otherCosts : []).forEach(function (line) {
    if (!line || typeof line.id !== "string" || !line.id) return;
    names[line.id] = typeof line.name === "string" ? line.name : "";
  });
  return names;
}

/* A slot saved before the product half existed has no `products` list, so opening
   it would leave whatever the previous slot put on the tabs — including Other
   lines that belong only to that other slot. Snapshot the live catalogue into
   the slot once, so later opens can replace those lines the same way a normal
   load does. A slot that already has rows is left alone. */
export function withProductBaseline(set, products) {
  if (!set || typeof set !== "object") return set;
  if (Array.isArray(set.products) && set.products.length) return set;
  return Object.assign({}, set, { products: rateSetProducts(products) });
}

function cloneRateSetProducts(rows) {
  return JSON.parse(JSON.stringify(Array.isArray(rows) ? rows : []));
}

export function productsWithRateSet(products, slotProducts) {
  var rows = Array.isArray(slotProducts) ? slotProducts : [];
  if (!rows.length) return Array.isArray(products) ? products : [];
  var byId = {};
  rows.forEach(function (r) { if (r && typeof r.id === "string" && r.id) byId[r.id] = r; });

  return (Array.isArray(products) ? products : []).map(function (p) {
    if (!p || typeof p.id !== "string" || !p.id) return p;
    var saved = byId[p.id];
    if (!saved) return p;
    var next = Object.assign({}, p);
    next.laborCost = nonNeg(saved.laborCost);
    next.laborBasis = saved.laborBasis === "per_batch" ? "per_batch" : "per_unit";
    next.design = nonNeg(saved.design);
    next.hardware = nonNeg(saved.hardware);
    next.finishing = nonNeg(saved.finishing);
    next.packaging = nonNeg(saved.packaging);
    next.batchQuantity = Math.max(1, Math.round(num(saved.batchQuantity, DEFAULT_BATCH_QUANTITY)));
    next.successfulQuantity = Math.max(0, Math.min(next.batchQuantity, Math.round(num(saved.successfulQuantity, next.batchQuantity))));
    if (typeof saved.printerId === "string" && saved.printerId) next.printerId = saved.printerId;

    /* Other lines replace the list rather than merging by id: removal moves the
       piece cost (measured, ₱58.05 to ₱48.05), and a merge could never express a
       line the set says is gone. Names stay on the live product: the slot stores
       amounts only. Visible rows update `otherCostNames`; rows a slot omits keep
       their parked name there so opening that slot again does not blank them. A
       line id the product has never seen still arrives blank. */
    var nameById = otherCostNamesFrom(p);
    next.otherCostNames = nameById;
    next.otherCosts = (Array.isArray(saved.otherCosts) ? saved.otherCosts : []).map(function (line) {
      var id = line && typeof line.id === "string" && line.id ? line.id : "";
      return {
        id: id,
        name: id && Object.prototype.hasOwnProperty.call(nameById, id) ? nameById[id] : "",
        amount: nonNeg(line && line.amount)
      };
    });
    next.other = next.otherCosts.reduce(function (sum, line) { return sum + line.amount; }, 0);

    var savedMaterials = Array.isArray(saved.materials) ? saved.materials : [];
    if (savedMaterials.length && Array.isArray(next.materialRequirements)) {
      var byReq = {};
      savedMaterials.forEach(function (m) { if (m && m.id) byReq[m.id] = m; });
      next.materialRequirements = next.materialRequirements.map(function (req) {
        var savedReq = req && byReq[req.id];
        if (!savedReq) return req;
        return Object.assign({}, req, {
          grams: nonNeg(savedReq.grams),
          materialId: partMaterialId(savedReq),
          measurementBasis: savedReq.basis === "per_batch" ? "per_batch" : "per_unit"
        });
      });
    }

    var savedParts = Array.isArray(saved.parts) ? saved.parts : [];
    if (savedParts.length && Array.isArray(next.parts)) {
      var byPart = {};
      savedParts.forEach(function (x) { if (x && x.id) byPart[x.id] = x; });
      next.parts = next.parts.map(function (part) {
        var savedPart = part && byPart[part.id];
        if (!savedPart) return part;
        /* `assemblyMin` is left alone: no price reads it. */
        return Object.assign({}, part, {
          minutes: nonNeg(savedPart.minutes),
          durationBasis: savedPart.basis === "per_batch" ? "per_batch" : "per_unit"
        });
      });
    }
    return next;
  });
}

/* How many saved orders cost at a set. A quote that names it, and is not a test
   quote, is one order. */
export function rateSetUsage(quotes, setId) {
  if (!setId) return 0;
  var n = 0;
  (Array.isArray(quotes) ? quotes : []).forEach(function (q) {
    if (!q || q.isTest === true) return;
    if (q.rateSetId === setId) n += 1;
  });
  return n;
}

/* How many products a set's figures would change, compared on the costing fields
   only, so a product whose name was edited is not counted. */
export function rateSetProductChanges(products, set) {
  var rows = set && Array.isArray(set.products) ? set.products : [];
  if (!rows.length) return 0;
  var live = rateSetProducts(products);
  var liveById = {};
  /* Stored as the JSON string, not the array: two identical arrays are never `===`,
     so comparing the array objects would report every product as changed. */
  live.forEach(function (r) { liveById[r.id] = JSON.stringify(productRateSetFingerprint([r])); });
  var n = 0;
  rows.forEach(function (r) {
    var id = r && r.id;
    if (!id || !liveById[id]) return;
    if (liveById[id] !== JSON.stringify(productRateSetFingerprint([r]))) n += 1;
  });
  return n;
}

/* Everything a set holds, as data, so the View sheet can be tested without a
   renderer. Reads only: it takes the set as an argument and copies out of it. */
export function rateSetDigest(set) {
  var s = set && typeof set === "object" ? set : {};
  var inputs = rateSetInputs(s.inputs && typeof s.inputs === "object" ? s.inputs : {});
  var fils = Array.isArray(inputs.filaments) ? inputs.filaments : [];
  var prs = Array.isArray(inputs.printers) ? inputs.printers : [];
  var rows = Array.isArray(s.products) ? s.products : [];
  return {
    name: rateSetLabel(s),
    id: typeof s.id === "string" ? s.id : "",
    at: typeof s.at === "string" ? s.at : "",
    calculator: {
      kwh: nonNeg(inputs.kwh),
      wastePct: nonNeg(inputs.wastePct),
      failurePct: nonNeg(inputs.failurePct),
      targetMarkupPct: nonNeg(inputs.targetMarkupPct),
      taxPct: nonNeg(inputs.taxPct),
      platformFeePct: nonNeg(inputs.platformFeePct),
      platformFixedFee: nonNeg(inputs.platformFixedFee),
      promoPct: nonNeg(inputs.promoPct),
      wholesaleDiscountPct: nonNeg(inputs.wholesaleDiscountPct)
    },
    printers: prs.map(function (p) {
      return {
        name: String(p && p.name || ""),
        watts: nonNeg(p && p.watts),
        purchasePrice: nonNeg(p && p.purchasePrice),
        lifeHours: num(p && p.lifeHours, 1),
        maintPerHour: nonNeg(p && p.maintPerHour)
      };
    }),
    materials: fils.map(function (f) {
      return {
        name: String(f && f.name || f && f.id || ""),
        spoolPrice: nonNeg(f && f.spoolPrice),
        netGrams: nonNeg(f && f.netGrams),
        perGram: spoolPerGram(f)
      };
    }),
    products: rows.map(function (r) {
      var reqs = Array.isArray(r && r.materials) ? r.materials : [];
      var parts = Array.isArray(r && r.parts) ? r.parts : [];
      var grams = reqs.reduce(function (sum, m) { return sum + nonNeg(m && m.grams); }, 0);
      var minutes = parts.reduce(function (sum, x) { return sum + nonNeg(x && x.minutes); }, 0);
      var otherTotal = (Array.isArray(r && r.otherCosts) ? r.otherCosts : []).reduce(function (sum, l) {
        return sum + nonNeg(l && l.amount);
      }, 0);
      return {
        id: String(r && r.id || ""),
        label: String(r && r.label || ""),
        laborCost: nonNeg(r && r.laborCost),
        laborBasis: String(r && r.laborBasis || "per_unit"),
        grams: grams,
        minutes: minutes,
        otherTotal: otherTotal
      };
    }),
    /* A set saved before this change has no product half. The sheet says "not
       recorded" rather than showing an empty list that reads as "no products". */
    productsRecorded: rows.length > 0
  };
}

/* What 100 g of a spool costs, to the centavo, from its cost per gram.
   `perGram × 100`, not `perGram × 100000 / 100`: that extra factor of 100 was a
   rounding trick applied to a value already in pesos, so it read ten times too
   high — ₱600/kg showed as ₱600/100 g instead of ₱60. */
export function perHundredGrams(perGram) {
  var g = nonNeg(perGram);
  return Math.round(g * 100 * 100) / 100;
}

/* What a reader calls this set. Derived from the rates that matter most, so the
   shop can tell "Electricity ₱17/kWh" from "Electricity ₱18/kWh" without opening
   anything. A name given by hand always wins. */
export function rateSetLabel(set) {
  if (!set) return "Rates";
  var given = typeof set.name === "string" ? set.name.trim() : "";
  if (given) return given;
  var bits = [];
  var kwh = num(set.inputs && set.inputs.kwh, NaN);
  if (isFinite(kwh)) bits.push("₱" + kwh + "/kWh");
  var fils = set.inputs && Array.isArray(set.inputs.filaments) ? set.inputs.filaments : [];
  /* The first spool is the one the shop prices everything with, so naming it is
     enough to tell two sets apart. */
  if (fils.length) {
    var g = spoolPerGram(fils[0]);
    if (g > 0) bits.push("₱" + perHundredGrams(g) + "/100g");
  }
  return bits.length ? bits.join(" · ") : "Rates";
}

/* The set a new quote starts on: the rate set that matches the live Calculator,
   if the shop has saved one. Null means "not saved yet", which is a real state —
   a shop that has never pressed Save rates has no library, and inventing one
   would put a set in the list nobody chose. */
export function findRateSetFor(rateSets, inputs) {
  var want = rateSetFingerprint(inputs);
  var list = Array.isArray(rateSets) ? rateSets : [];
  for (var i = list.length - 1; i >= 0; i--) {
    if (list[i] && rateSetFingerprint(list[i].inputs) === want) return list[i];
  }
  return null;
}

/* Saving a set, in two modes.

   With no `slotId` this keeps its old job: match identical figures, else append,
   so pressing save twice does not duplicate.

   With a `slotId` it writes into that slot — which is what the flow's `Update`
   does. The id is kept (quotes may point at it) and `at` moves forward, because a
   date that stayed put would claim the old figures. A name is left alone unless
   one is given, so updating figures never silently drops a name the shop chose.

   `products` is the set's product half; an omitted one keeps what the slot already
   had, so an older caller cannot empty it. */
export function upsertRateSet(rateSets, inputs, name, slotId, products) {
  var list = (Array.isArray(rateSets) ? rateSets : []).filter(function (s) {
    return s && typeof s === "object";
  });
  var given = typeof name === "string" ? name.trim() : "";
  var rows = Array.isArray(products) ? products : null;
  var slot = typeof slotId === "string" && slotId ? slotId : "";

  if (slot) {
    var at = -1;
    for (var k = 0; k < list.length; k++) if (list[k].id === slot) { at = k; break; }
    var existing = at >= 0 ? list[at] : null;
    var written = {
      id: slot,
      name: given || (existing && typeof existing.name === "string" ? existing.name : ""),
      at: new Date().toISOString(),
      inputs: rateSetInputs(inputs),
      products: rows
        ? cloneRateSetProducts(rows)
        : cloneRateSetProducts(existing && Array.isArray(existing.products) ? existing.products : [])
    };
    var next = list.slice();
    if (at >= 0) next[at] = written;
    else next.push(written);
    /* The slot just written is never the one dropped. Everything else waits for
       `mergeRateSets`, which is the only place that knows which slots a quote
       points at — evicting here could discard a basis an order depends on. */
    return { rateSets: keepSlotAndTrim(next, slot), set: written, added: at < 0 };
  }

  var want = rateSetFingerprint(inputs);
  var wantProducts = rows ? productRateSetFingerprint(rows) : null;
  for (var i = 0; i < list.length; i++) {
    if (rateSetFingerprint(list[i].inputs) !== want) continue;
    /* Two sets are the same only when both halves match. Two saves with the same
       electricity but different labour are different sets. */
    if (wantProducts && productRateSetFingerprint(list[i].products) !== wantProducts) continue;
    var existingName = typeof list[i].name === "string" ? list[i].name.trim() : "";
    /* The same figures under a *different* name is a second set: the name is part
       of what identifies one in the library, and a shop that wanted one row should
       delete the other. Same name, or no name given, is the same set. */
    if (given && existingName && given !== existingName) continue;
    if (!given) return { rateSets: list, set: list[i], added: false };
    var named = Object.assign({}, list[i], { name: given });
    if (rows) named.products = cloneRateSetProducts(rows);
    var withName = list.slice();
    withName[i] = named;
    return { rateSets: withName, set: named, added: false };
  }
  var set = {
    id: "rs" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    name: given,
    at: new Date().toISOString(),
    inputs: rateSetInputs(inputs)
  };
  if (rows) set.products = cloneRateSetProducts(rows);
  var withNew = list.concat([set]);
  return { rateSets: keepSlotAndTrim(withNew, set.id), set: set, added: true };
}

/* The local trim after a save: keep the slot just written and drop the oldest
   others down to the cap. This is a bound, not a policy — the merge is where a
   referenced slot is protected, and it runs on every write. A page that has only
   this to go on therefore trims the oldest, which is the one least likely to be
   quoted. */
function keepSlotAndTrim(list, keepId) {
  var rows = Array.isArray(list) ? list.slice() : [];
  if (rows.length <= RATE_SET_LIMIT) return rows;
  var keep = {};
  if (keepId) keep[keepId] = true;
  var out = rows.slice();
  var over = out.length - RATE_SET_LIMIT;
  for (var i = 0; i < out.length && over > 0;) {
    if (out[i] && out[i].id && keep[out[i].id]) { i += 1; continue; }
    out.splice(i, 1);
    over -= 1;
  }
  return out;
}

/* Oldest first, so the newest is what a reader meets last. The cap itself is
   applied by `capRateSetLibrary`, which can see which slots quotes still point at. */
function capRateSets(list) {
  return list.slice().sort(function (a, b) {
    var as = Date.parse(String(a && a.at || ""));
    var bs = Date.parse(String(b && b.at || ""));
    if (!isFinite(as) && !isFinite(bs)) return 0;
    if (!isFinite(as)) return -1;
    if (!isFinite(bs)) return 1;
    return as - bs;
  });
}

/* The set that produced a figure, for a quote that has one. */
export function findRateSetById(rateSets, id) {
  var list = Array.isArray(rateSets) ? rateSets : [];
  for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i];
  return null;
}

/* A rate set as the `rates` object `pieceCost` expects. */
export function ratesFromSet(set) {
  return deriveRates(set && set.inputs ? set.inputs : {});
}

/* ---------------- preset printed texts ----------------

   The words this shop prints most often — a name, a short dedication, a logo
   line — kept once so a quotation does not retype them. The list is shop-wide
   (`state.texts`), because the same phrases are offered whichever product asked
   for printed words.

   A quotation line copies the chosen text onto itself rather than pointing at
   this list. That is the same rule the colour palette follows: renaming or
   deleting a preset later must never rewrite an order already saved. */

export var TEXT_PRESET_LIMIT = 100;

/* One preset. An entry with no words is dropped rather than repaired: unlike a
   colour, which can fall back to its hex, an empty preset is indistinguishable
   from one that was never typed. */
export function normalizeTextPreset(raw) {
  if (!raw || typeof raw !== "object") return null;
  var text = typeof raw.text === "string" ? raw.text.replace(/\r\n/g, "\n").trim() : "";
  if (!text) return null;
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : "",
    text: text,
  };
}

/* The library as it is stored: the order it was saved in. That order is the
   record's, not the screen's — the panel and the dropdown both sort on read
   (`textPresetsByName`), so a phrase added today appears where it belongs
   alphabetically instead of at the bottom, and the stored list is never
   rewritten to say so. */
export function normalizeTextPresets(raw) {
  if (!Array.isArray(raw)) return [];
  var seen = {};
  var out = [];
  raw.forEach(function (item, index) {
    var preset = normalizeTextPreset(item);
    if (!preset) return;
    /* A missing or repeated id would let two rows be edited as one. */
    if (!preset.id || seen[preset.id]) preset.id = "tx" + (index + 1) + "-" + out.length;
    seen[preset.id] = true;
    out.push(preset);
  });
  return out.slice(0, TEXT_PRESET_LIMIT);
}

/* Presets as they are read: A to Z, so a long list can be scanned for the
   phrase rather than read top to bottom. The panel that manages them uses the
   same order, so a phrase does not sit in one place in the list and another in
   the dropdown. A copy is returned; the stored order is untouched. */
export function textPresetsByName(presets) {
  if (!Array.isArray(presets)) return [];
  return presets.slice().sort(function (a, b) {
    var cmp = String((a && a.text) || "").trim()
      .localeCompare(String((b && b.text) || "").trim(), undefined, { sensitivity: "base", numeric: true });
    if (cmp) return cmp;
    return String((a && a.id) || "").localeCompare(String((b && b.id) || ""));
  });
}

/* The form two sets of print words are compared in: line endings unified, the
   ends trimmed, every run of whitespace inside collapsed to one space, and case
   folded. So "  Keri  Pa Ba? ", "keri pa ba?" and "Keri Pa Ba?" are one phrase.

   Used only to decide whether words ARE a preset. What a quote stores is left
   exactly as typed — the printed words are the shop's, and this function's job is
   the comparison, not a rewrite. A row holding "Stress  Malala" is the
   "Stress Malala" preset and keeps its own spacing on the paper. */
export function printWordsKey(text) {
  return String(text == null ? "" : text)
    .replace(/\r\n/g, "\n")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/* The preset a line's words already are, so the dropdown can show which one was
   chosen. Matched on the words, not on any stored id: the line holds a copy, and
   an order written before this list existed still matches by its text.

   Compared **without case and without whitespace noise** (revised 2026-12-13):
   "Keri Pa Ba?" is the preset "Keri pa ba?", and "Stress  Malala" — typed with a
   doubled space — is "Stress Malala". Both are the library's phrase, not custom
   work, so neither carries a custom fee. Case and stray spaces used to be part of
   the comparison, and a copy of a stored phrase silently became a ₱15 custom print.

   This is safe because the library cannot hold two spellings of one phrase:
   `textPresetClash` refuses a second row that differs only by case, and
   `presetTextProblem` refuses a stored phrase with a doubled space. So at most one
   preset answers any text and the comparison is never ambiguous. A match returns
   the preset as stored; the line keeps its own spelling. */
export function findTextPreset(presets, text) {
  var want = printWordsKey(text);
  if (!want) return null;
  var list = Array.isArray(presets) ? presets : [];
  for (var i = 0; i < list.length; i++) {
    if (list[i] && printWordsKey(list[i].text) === want) return list[i];
  }
  return null;
}

/* The words a preset may hold. Trimmed at both ends, and no run of two or more
   spaces inside: a phrase is read in a dropdown, where "h  e l l o" is a typo
   the shop did not mean to keep. One space is fine ("h e l l o").

   The rule rejects rather than repairs. Squeezing the spaces silently would
   hide that a mistake was made, and the same phrase would come back looking
   correct with no sign it had been changed. */
export function presetTextProblem(text) {
  var words = typeof text === "string" ? text.replace(/\r\n/g, "\n").trim() : "";
  if (!words) return "empty";
  if (/\s{2,}/.test(words)) return "spacing";
  return "";
}

/* The preset that already reads as these words, or null. Compared in the same
   normal form the line lookup uses (`printWordsKey`: case folded, whitespace
   collapsed, ends trimmed), so "Rowena", "rowena" and "  Rowena " are one phrase,
   and the library can never hold two rows that `findTextPreset` could not tell
   apart — which is what keeps that lookup unambiguous. `exceptId` is the row being
   renamed: it must not clash with itself.

   Kept apart from `findTextPreset`, which answers a different question: that one
   asks whether a quotation line's words ARE a preset. This one asks whether a NEW
   phrase would duplicate an existing row, so it must skip the row being renamed —
   a job a line lookup never has. */
export function textPresetClash(presets, text, exceptId) {
  var want = printWordsKey(text);
  if (!want) return null;
  var list = Array.isArray(presets) ? presets : [];
  for (var i = 0; i < list.length; i++) {
    var preset = list[i];
    if (!preset) continue;
    if (exceptId && preset.id === exceptId) continue;
    if (printWordsKey(preset.text) === want) return preset;
  }
  return null;
}

/* Adding a phrase is checked before it joins the library. When it is refused,
   `reason` says why ("empty", "spacing", "duplicate", "limit") and the list is
   returned untouched, so the caller can explain the refusal instead of leaving
   the shop wondering why Add did nothing. A duplicate still hands back the
   entry that is already there, so a caller may point at it. */
export function addTextPreset(presets, text) {
  var list = normalizeTextPresets(presets);
  var problem = presetTextProblem(text);
  if (problem) return { texts: list, preset: null, added: false, reason: problem };
  var words = text.replace(/\r\n/g, "\n").trim();
  var existing = textPresetClash(list, words, "");
  if (existing) return { texts: list, preset: existing, added: false, reason: "duplicate" };
  if (list.length >= TEXT_PRESET_LIMIT) return { texts: list, preset: null, added: false, reason: "limit" };
  var preset = {
    id: "tx" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    text: words,
  };
  return { texts: list.concat([preset]), preset: preset, added: true, reason: "" };
}

/* A library that only grows. A page built before this list existed sends no key
   for it, and writing that payload verbatim would erase every preset — the same
   loss `mergeRateSets` and the two input lists are protected from.

   Unlike the rate sets, a removed preset must actually disappear: the shop
   deleting a phrase it no longer uses is a real change, and a union that keeps
   every stored entry would make Remove do nothing on the next save. So the
   incoming list wins whenever it sends one, including an empty list, which is
   how the last preset is removed. Only a payload with no key at all falls back
   to what is stored. */
export function mergeTextPresets(stored, incoming) {
  if (Array.isArray(incoming)) return normalizeTextPresets(incoming);
  return normalizeTextPresets(stored);
}

export function deriveRates(inp) {
  var src = normalizePricingInputs(inp || {});
  var perGram = materialPerGram(src) * (1 + nonNeg(src.wastePct) / 100);
  var printers = printerRates(src);
  var perHour = printers.length ? printers[0].perHour : 0;
  var laborRate = nonNeg(src.laborRate);
  var pricing = {
    markupPct: nonNeg(src.targetMarkupPct),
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
    /* The two inputs that are not already visible in `filaments` / `printers`,
       carried so a cost capture can say what produced it. */
    kwh: nonNeg(src.kwh),
    wastePct: nonNeg(src.wastePct),
    laborPerMinute: laborRate / 60,
    laborRate: laborRate,
    failurePct: nonNeg(src.failurePct),
    pricing: pricing,
    markupPct: flags.markupPct,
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
  var split = printerRateSplitFor(p, r);
  var hours = batchMinutes / 60;
  /* Energy is a quantity, so it is shown as well as priced: the batch's kWh, and
     the per-piece share of it, are what the tariff is multiplied by. */
  var batchKwh = hours * nonNeg(split.kwhPerHour);
  var batchElectricity = hours * split.electricityPerHour;
  var batchMachineCost = hours * split.machineCostPerHour;
  var batchMachine = batchElectricity + batchMachineCost;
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
    kwh: totalLoss ? batchKwh : batchKwh * share,
    batchKwh: batchKwh,
    material: totalLoss ? batchMaterial : batchMaterial * share,
    electricity: totalLoss ? batchElectricity : batchElectricity * share,
    machineCost: totalLoss ? batchMachineCost : batchMachineCost * share,
    machine: totalLoss ? batchMachine : batchMachine * share,
    labor: totalLoss ? batchLabor : batchLabor * share,
    design: design, hardware: hardware, finishing: finishing, packaging: packaging, other: other,
    otherLines: otherLines,
    failure: totalLoss ? 0 : batchFailure * share,
    cost: unit, unit: unit,
    batchQuantity: planned, successfulQuantity: successful,
    batchMaterial: batchMaterial, batchElectricity: batchElectricity,
    batchMachineCost: batchMachineCost, batchMachine: batchMachine, batchLabor: batchLabor,
    batchFailure: batchFailure, batchCost: batchCost, totalLoss: totalLoss,
    priceAtMargin: pr.priceAtMargin, rounded: pr.roundedPrice,
    promoPrice: pr.promoPrice, net: pr.net, profit: pr.profit,
    actualMargin: pr.actualMargin
  };
}

/* A quote-line discount comes off that line, after quantity times unit price.
   It is either a percent, which is the same per piece as for the line, or a
   peso amount. A peso amount is per piece unless the line says it covers the
   whole quantity. The stored unit price is not rewritten. Percent is what a
   line meant before a flat amount existed, so an absent mode reads as percent.

   Rush fee and special request live on the quote, with packing and shipping,
   not on the line. */
export function lineDiscountMode(l) {
  return l && l.discountMode === "amount" ? "amount" : "pct";
}
/* A peso amount beside the unit price is per piece. "total" is the other
   choice: one amount for the whole quantity. An old line that never chose is
   per piece, which is what that box means. */
export function lineDiscountScope(l) {
  return l && l.discountScope === "total" ? "total" : "piece";
}
/* A percent is between nothing off and the whole line, to one decimal — the
   precision that box has always taken. */
export function clampLineDiscount(v) {
  var n = Math.min(100, Math.max(0, num(v, 0)));
  return Math.round(n * 10) / 10;
}
/* A flat amount can swallow what it applies to but not turn the line negative,
   the same floor the percent clamp gives. */
export function clampLineDiscountAmount(v) {
  var n = Math.max(0, num(v, 0));
  return Math.round(n * 100) / 100;
}
/* Pesos actually taken off the line. Per piece, the amount cannot exceed one
   piece, and it is taken once for every piece. For the whole quantity, it is
   taken once. */
function lineDiscountPesos(l) {
  var qty = Math.max(0, num(l && l.qty, 0));
  var unit = Math.max(0, num(l && l.unitPrice, 0));
  var off = clampLineDiscountAmount(l && l.discountAmount);
  if (lineDiscountScope(l) === "piece") return Math.min(unit, off) * qty;
  return Math.min(qty * unit, off);
}
export function quoteLineTotal(l) {
  var qty = Math.max(0, num(l && l.qty, 0));
  var unit = Math.max(0, num(l && l.unitPrice, 0));
  var gross = qty * unit;
  if (lineDiscountMode(l) === "amount") return Math.max(0, gross - lineDiscountPesos(l));
  var pct = Math.min(100, Math.max(0, num(l && l.discountPct, 0)));
  return gross * (1 - pct / 100);
}

/* The unit price box, once a discount is written. The stored unit price stays
   the suggested or agreed price. This is what one piece comes to after the
   discount, so the box moves when the discount does and returns when it is
   cleared. No discount leaves the stored price untouched, including its
   rounding. */
export function discountedUnitPrice(line) {
  var unit = Math.max(0, num(line && line.unitPrice, 0));
  var qty = Math.max(0, num(line && line.qty, 0));
  if (!qty) return unit;
  var off = lineDiscountMode(line) === "amount"
    ? clampLineDiscountAmount(line && line.discountAmount)
    : Math.min(100, Math.max(0, num(line && line.discountPct, 0)));
  if (!off) return unit;
  return Math.round((quoteLineTotal(line) / qty) * 100) / 100;
}

/* Switching a line between percent and flat amount carries the money across
   instead of keeping the digits. A line already worth ₱1,000 with 10% off owes
   ₱100 off either way, so the switch changes how the discount is written and
   not what the buyer pays. Percent conversions keep one decimal, the same
   precision the percent field has always taken, so a round amount can land on
   a fraction of a centavo and the line total moves by that much. */
export function convertLineDiscount(l, mode) {
  var qty = Math.max(0, num(l && l.qty, 0));
  var unit = Math.max(0, num(l && l.unitPrice, 0));
  var gross = qty * unit;
  var to = mode === "amount" ? "amount" : "pct";
  if (to === lineDiscountMode(l)) return l;
  if (to === "amount") {
    var pct = Math.min(100, Math.max(0, num(l && l.discountPct, 0)));
    /* The pesos land per piece, so the switch does not multiply the discount
       by the quantity. The buyer pays the same amount either way. */
    l.discountAmount = clampLineDiscountAmount(unit * pct / 100);
    l.discountPct = 0;
    l.discountScope = "piece";
  } else {
    var pesos = lineDiscountPesos(l);
    l.discountPct = gross > 0 ? Math.round(Math.min(100, (pesos / gross) * 100) * 10) / 10 : 0;
    l.discountAmount = 0;
  }
  l.discountMode = to;
  return l;
}

/* What one unit of a product costs to make, as a snapshot a quote line can keep.

   The rate at which this is taken is the whole point: a line stores the cost it
   was quoted at, so a later spool price or product edit cannot rewrite the
   margin on an order already sent. `qty` is deliberately not part of it, so
   changing the quantity of a saved quote still costs correctly.

   Built on `pieceCost` so the total-loss rule is inherited rather than
   re-derived: a batch where nothing sellable came out has no unit cost, only
   the batch it burned. */
export function captureLineCost(product, rates, opts) {
  if (!product || typeof product !== "object") return null;
  var cost = pieceCost(product, rates);
  if (!cost) return null;
  var totalLoss = cost.totalLoss === true;
  var unit = totalLoss ? null : num(cost.cost, NaN);
  if (!totalLoss && !isFinite(unit)) return null;
  var snap = {
    productId: typeof product.id === "string" ? product.id : "",
    unitCost: totalLoss ? null : unit,
    totalLoss: totalLoss,
    at: new Date().toISOString()
  };
  /* An order saved before costs were recorded has no figure of its own. Filling
     one in from today's rates is a guess, and saying so is what keeps the
     Customers totals honest: an estimate that admits it is an estimate is worth
     more than a number that looks like a fact. A capture taken while the line
     was being made is not a guess and carries no mark. */
  if (opts && opts.estimated === true) snap.estimated = true;
  /* Which saved rate set produced this figure, when it came from one. A set is
     the shop's own named copy of the rates, so naming it is what lets a later
     reader see exactly which rates applied. */
  var setId = opts && typeof opts.rateSetId === "string" ? opts.rateSetId : "";
  if (setId) snap.rateSetId = setId;
  /* Only a total-loss line is read from `batchCost`, so a normal line does not
     carry it. Every byte here is copied on every save, because the shop record
     is one JSONB value rewritten whole. */
  if (totalLoss) snap.batchCost = nonNeg(cost.batchCost);
  var basis = costBasisFor(product, rates);
  if (basis) snap.basis = basis;
  return snap;
}

/* Which rates produced a capture, so the history can say so later.

   A figure alone is unreadable: two captures an hour apart look identical and
   there is nothing to explain why one was ₱85.31 and the other ₱85.65. The
   answer was "electricity was ₱18 rather than ₱20", and it was not recorded
   anywhere.

   Only the rates this product actually uses are stored, and only those that
   differ from a plain default — a product that uses one spool does not carry the
   other seven. A few numbers per capture buys a history that explains itself. */
export function costBasisFor(product, rates) {
  if (!product || typeof product !== "object" || !rates || typeof rates !== "object") return null;
  var basis = {};
  /* Electricity and waste are shop-wide, so they apply to every product. */
  var kwh = num(rates.kwh, NaN);
  if (isFinite(kwh) && kwh > 0) basis.kwh = Math.round(kwh * 100) / 100;
  var waste = num(rates.wastePct, NaN);
  if (isFinite(waste) && waste !== 0) basis.wastePct = Math.round(waste * 10) / 10;
  /* The machine rate is what a printer's own figures add up to, so it is the one
     number that says what the run cost per hour. */
  var printers = Array.isArray(rates.printers) ? rates.printers : [];
  if (printers.length) {
    var pid = resolvePrinterId(product.printerId, printers);
    var chosen = printers.filter(function (p) { return p && p.id === pid; })[0] || printers[0];
    var perHour = num(chosen && chosen.perHour, NaN);
    if (isFinite(perHour)) basis.perHour = Math.round(perHour * 100) / 100;
  }
  /* Only the spools this product names, so an unused material does not attach
     itself to every capture in the shop. */
  var used = {};
  materialRequirementsFor(product).forEach(function (req) {
    var id = req && typeof req.materialId === "string" ? req.materialId : "";
    if (id) used[id] = true;
  });
  (Array.isArray(product.parts) ? product.parts : []).forEach(function (part) {
    var id = part && typeof part.materialId === "string" ? part.materialId : "";
    if (id) used[id] = true;
  });
  var filRates = Array.isArray(rates.filaments) ? rates.filaments : [];
  var grams = {};
  filRates.forEach(function (f) {
    if (!f || !used[f.id]) return;
    var g = num(f.perGram, NaN);
    if (isFinite(g) && g > 0) grams[f.id] = Math.round(g * 100000) / 100000;
  });
  if (Object.keys(grams).length) basis.perGram = grams;
  return Object.keys(basis).length ? basis : null;
}

/* A snapshot belongs to the line only while the line still points at the same
   product. Repointing a line leaves the old capture describing a different item,
   so it is ignored and the line re-captures on its next save. */
function snapshottedLineCost(l, qty) {
  var snap = l && l.costSnapshot;
  if (!snap || typeof snap !== "object") return null;
  var productId = typeof (l && l.productId) === "string" ? l.productId : "";
  if (!productId || snap.productId !== productId) return null;
  if (snap.totalLoss === true) {
    /* A total-loss capture with no batch figure is not usable: returning 0 would
       report the line as free, which is the very thing this feature prevents. */
    var burned = num(snap.batchCost, NaN);
    return isFinite(burned) && burned > 0 ? burned : null;
  }
  var unit = num(snap.unitCost, NaN);
  if (!isFinite(unit) || unit < 0) return null;
  return unit * qty;
}

/* A capture's rates as a person reads them, e.g.
   "electricity ₱18/kWh · machine ₱30.00/h · waste 5%".
   Empty for a capture taken before bases were recorded, which is the honest
   answer — there is nothing to claim about how that figure was produced. */
export function costBasisText(capture, materialName) {
  var b = capture && capture.basis;
  if (!b || typeof b !== "object") return "";
  var bits = [];
  var kwh = num(b.kwh, NaN);
  if (isFinite(kwh)) bits.push("electricity ₱" + trimNum(kwh) + "/kWh");
  var perHour = num(b.perHour, NaN);
  if (isFinite(perHour)) bits.push("machine ₱" + trimNum(perHour, 2) + "/h");
  var waste = num(b.wastePct, NaN);
  if (isFinite(waste)) bits.push("waste " + trimNum(waste) + "%");
  if (b.perGram && typeof b.perGram === "object") {
    Object.keys(b.perGram).forEach(function (id) {
      var g = num(b.perGram[id], NaN);
      if (!isFinite(g)) return;
      var name = typeof materialName === "function" ? materialName(id) : "";
      bits.push((name || "material") + " ₱" + g.toFixed(4) + "/g");
    });
  }
  return bits.join(" · ");
}

/* A number without trailing zeros, so "18" does not read as "18.00". */
function trimNum(n, decimals) {
  var d = decimals === undefined ? 2 : decimals;
  var s = Number(n).toFixed(d);
  return s.replace(/\.?0+$/, "");
}

/* What the shop spends to make the pieces on one quote line.

   A saved line carries `costSnapshot`, taken when it was first saved, and that
   is what history reports. A line saved before snapshots existed, or one whose
   product was deleted, falls back to today's recipe and rates the way this has
   always worked — which is why the Customers summary says how much of the book
   is still live rather than presenting every figure as recorded fact.

   A line with no product behind it (a custom item typed onto the quote) has no
   recipe, so it contributes no cost. Its price still counts as revenue, which
   is stated in the summary rather than hidden.

   The line discount comes off the pieces sold, not the pieces made, so cost is
   not reduced by it. */
export function quoteLineCost(l, product, rates) {
  var qty = Math.max(0, num(l && l.qty, 0));
  if (qty <= 0) return 0;
  /* Before the product check on purpose: a line whose product was deleted must
     keep the cost it was recorded at instead of dropping to nothing. */
  var snapped = snapshottedLineCost(l, qty);
  if (snapped !== null) return snapped;
  /* A deleted product has no recipe to cost against, but the line still carries
     the production text it was quoted with. Costing it from that text is better
     than calling it free: the work really was done and the filament really was
     spent, so a ₱0 would move the whole amount into profit. */
  if (!product) return deletedProductLineCost(l, rates, qty) * qty;
  var cost = pieceCost(product, rates);
  /* A total-loss batch has no unit cost to multiply: nothing sellable was made,
     so the line cost is the whole batch it burned. */
  if (!cost || cost.totalLoss) return nonNeg(cost && cost.batchCost);
  var unit = num(cost.cost, NaN);
  if (!isFinite(unit)) return 0;
  return unit * qty;
}

/* What one piece of a line whose product is gone cost to make, read from the
   production text the line kept. Returns only what the text proves: material at
   each segment's own spool rate, plus machine time at the shop printer rate.

   Labour and the per-piece extras are deliberately left out. The text records
   grams and minutes, not what was paid for assembly or packaging, and inventing
   those would be a worse error than omitting them — this figure is a floor on
   the cost, and the Customers card counts it apart from recorded and live
   figures so it is never mistaken for a captured one.

   Returns 0 when the line carries no readable text, which is the same answer a
   custom item with no recipe gets. */
function deletedProductLineParts(l, rates) {
  var parsed = parseMaterialText(l && l.production);
  if (!parsed.length) return null;
  var r = rates || deriveRates({});
  var spools = Array.isArray(r.filaments) ? r.filaments : [];
  var material = 0;
  var grams = 0;
  parsed.forEach(function (seg) {
    grams += nonNeg(seg.grams);
    material += seg.grams * deletedSegmentPerGram(seg, spools, r);
  });
  var minutes = parseDurationText(l && l.production);
  /* Floor machine time matches `deriveRates` / `rates.perHour`: first printer in
     the list, not resolvePrinterId("", list) preferring id "printer". */
  var printerList = Array.isArray(r.printers) ? r.printers : [];
  var split = printerRateSplitFor(
    printerList.length ? { printerId: printerList[0].id } : {},
    r
  );
  var hours = minutes / 60;
  var electricity = hours * split.electricityPerHour;
  var machineCost = hours * split.machineCostPerHour;
  var machine = electricity + machineCost;
  return {
    material: nonNeg(material),
    electricity: nonNeg(electricity),
    machineCost: nonNeg(machineCost),
    machine: nonNeg(machine),
    grams: nonNeg(grams),
    minutes: nonNeg(minutes),
  };
}

function deletedProductLineCost(l, rates, qty) {
  var parts = deletedProductLineParts(l, rates);
  if (!parts) return 0;
  return nonNeg(parts.material + parts.machine);
}

/* Which spool a segment's name refers to. The name is the one the quotation
   showed, so it is matched on name. A segment the text wrote without a name it
   recognizes falls back to the rates' own default.

   (`materialIds` is not consulted: this function only receives the segment and
   the rate table. A name that matches nothing therefore costs at the default
   rate rather than at whatever spool the line still lists.)

   The rate used is `perGram`, which already carries the shop waste allowance:
   the text records what the slicer consumed, and the allowance is the shop's
   margin against failed prints, which applies here the same way. */
function deletedSegmentPerGram(seg, spools, rates) {
  var name = String(seg && seg.material || "").trim().toLowerCase();
  if (name && spools.length) {
    /* A segment can carry a part label ("Case PLA"), so the longest spool name
       the text ends with is the material. "PLA" also matches "PLA Matte", so
       longest-first keeps the more specific spool from losing to the shorter. */
    var best = null;
    for (var i = 0; i < spools.length; i++) {
      var spoolName = String(spools[i] && spools[i].name || "").trim().toLowerCase();
      if (!spoolName) continue;
      if (name.indexOf(spoolName) < 0) continue;
      if (!best || spoolName.length > String(best.name || "").trim().length) best = spools[i];
    }
    if (best) return nonNeg(best.perGram);
  }
  return nonNeg(rates && rates.perGram);
}

/* How many past captures a line keeps. The newest are the ones anyone reads;
   the first is kept because it is what the order was originally costed at, which
   is the question a year later. Everything between is archaeology.

   This is a real bound, not a cosmetic one: the shop record is one JSONB value
   rewritten whole on every save, and each capture is ~96 bytes per line. */
export var COST_HISTORY_LIMIT = 10;

/* Appends a capture to a line's history, newest first, and trims.

   Two rules:

   - a capture identical in its figures to the one already newest is not stored
     again. Recalculating when nothing moved is the common accidental case, and
     it should cost nothing;
   - past the limit, the newest COST_HISTORY_LIMIT are kept plus the OLDEST
     capture, because that one is the order's original costing.

   History is a record of what a figure used to be. It never decides what a line
   costs today — `costSnapshot` does that, and this function does not touch it. */
export function appendCostHistory(line, capture) {
  if (!line || typeof line !== "object" || !capture || typeof capture !== "object") return line;
  var prior = Array.isArray(line.costHistory) ? line.costHistory.filter(function (c) {
    return c && typeof c === "object" && typeof c.at === "string" && c.at;
  }) : [];
  var figures = function (c) {
    return num(c && c.unitCost, NaN) + "|" + num(c && c.batchCost, NaN) + "|" + (c && c.totalLoss === true);
  };
  var newest = prior.length ? prior[0] : null;
  if (newest && figures(newest) === figures(capture) && newest.productId === capture.productId) {
    return line;
  }
  var next = [capture].concat(prior);
  if (next.length > COST_HISTORY_LIMIT + 1) {
    var oldest = next[next.length - 1];
    next = next.slice(0, COST_HISTORY_LIMIT).concat([oldest]);
  }
  line.costHistory = next;
  return line;
}

/* History as a reader sees it: newest first, and only entries that describe the
   product the line still points at. A capture from a product this line no longer
   names is not this line's history any more. */
export function costHistoryFor(line) {
  var productId = typeof (line && line.productId) === "string" ? line.productId : "";
  if (!productId) return [];
  return (Array.isArray(line && line.costHistory) ? line.costHistory : []).filter(function (c) {
    return c && typeof c === "object" && c.productId === productId && typeof c.at === "string" && c.at;
  });
}

/* The union of two histories, newest first. History only ever grows: a page that
   has been open since yesterday sends a shorter list, and honouring it would drop
   every capture made since — the same failure the product tombstones exist for. */
export function mergeCostHistory(stored, incoming) {
  var out = [];
  var seen = {};
  function add(list) {
    (Array.isArray(list) ? list : []).forEach(function (c) {
      if (!c || typeof c !== "object" || typeof c.at !== "string" || !c.at) return;
      var key = String(c.at) + "|" + String(c.productId || "");
      if (seen[key]) return;
      seen[key] = true;
      out.push(c);
    });
  }
  add(incoming);
  add(stored);
  out.sort(function (a, b) { return Date.parse(b.at) - Date.parse(a.at); });
  return out.length > COST_HISTORY_LIMIT + 1
    ? out.slice(0, COST_HISTORY_LIMIT).concat([out[out.length - 1]])
    : out;
}

/* Everything a save must not erase. A rate set is shop history in the same way a
   recorded cost is: a quote may point at it, so a page that has never heard of
   the set must not remove it.

   Union by name and, failing that, by the rates themselves: the same set saved
   on two devices has two ids but identical figures, and keeping both would show
   the shop two entries that cost a piece the same. The earlier id wins so a quote
   pointing at either still resolves. */
export function mergeRateSets(stored, incoming, opts) {
  var options = opts && typeof opts === "object" ? opts : {};
  /* Ids this request deleted. A union would otherwise write them straight back on
     the very next save from a page that still holds them. */
  var dropped = {};
  (Array.isArray(options.deletedIds) ? options.deletedIds : []).forEach(function (id) {
    if (typeof id === "string" && id) dropped[id] = true;
  });
  /* Ids a saved quote points at. Those are never evicted by the cap. */
  var referenced = {};
  (Array.isArray(options.referencedIds) ? options.referencedIds : []).forEach(function (id) {
    if (typeof id === "string" && id) referenced[id] = true;
  });

  var out = [];
  var at = {};
  function add(list, incomingWins) {
    (Array.isArray(list) ? list : []).forEach(function (s) {
      if (!s || typeof s !== "object" || !s.inputs) return;
      if (typeof s.id === "string" && dropped[s.id]) return;
      /* One entry per id, always. A rename or an overwrite arrives as the same id
         with different content, and adding it beside the stored copy is what put
         two entries sharing one id in the shop's record. */
      if (typeof s.id === "string" && s.id && Object.prototype.hasOwnProperty.call(at, s.id)) {
        if (!incomingWins) return;
        out[at[s.id]] = s;
        return;
      }
      var fp = (typeof s.name === "string" ? s.name.trim() : "") + "|" + rateSetFingerprint(s.inputs);
      if (incomingWins) {
        /* Same name and figures under a *different* id: two devices that each
           created the same set. One row is enough, and the stored one is kept. */
        var seen = false;
        for (var i = 0; i < out.length; i++) {
          if ((typeof out[i].name === "string" ? out[i].name.trim() : "") + "|"
            + rateSetFingerprint(out[i].inputs) === fp) { seen = true; break; }
        }
        if (seen) return;
      }
      if (typeof s.id === "string" && s.id) at[s.id] = out.length;
      out.push(s);
    });
  }
  /* Stored first so its ids and order survive; incoming replaces per id, because
     the incoming copy is what this save is trying to write. */
  add(stored, false);
  add(incoming, true);
  out.sort(function (a, b) {
    var as = Date.parse(String(a && a.at || ""));
    var bs = Date.parse(String(b && b.at || ""));
    if (!isFinite(as) && !isFinite(bs)) return 0;
    if (!isFinite(as)) return -1;
    if (!isFinite(bs)) return 1;
    return as - bs;
  });
  return capRateSetLibrary(out, referenced);
}

/* The cap, applied so it can never drop a basis something still points at.

   A quote naming a set means that set is history: recosting it later depends on
   the figures still being there. So the oldest *unreferenced* entries go first,
   and a referenced one is dropped only when there is no other candidate. That is
   the difference between a bounded record and silently losing a price an order was
   made at. */
export function capRateSetLibrary(list, referenced) {
  var rows = Array.isArray(list) ? list.slice() : [];
  if (rows.length <= RATE_SET_LIMIT) return rows;
  var keep = {};
  if (referenced && typeof referenced === "object") {
    Object.keys(referenced).forEach(function (id) { if (referenced[id]) keep[id] = true; });
  }
  var over = rows.length - RATE_SET_LIMIT;
  var out = rows.slice();
  /* Oldest first, skipping anything referenced while a candidate remains. */
  var candidates = [];
  for (var pass = 0; pass < 2 && over > 0; pass++) {
    candidates = [];
    for (var i = 0; i < out.length; i++) {
      var id = out[i] && out[i].id;
      var isKept = id && keep[id];
      if (pass === 0 && isKept) continue;
      candidates.push(i);
    }
    /* Remove from the oldest end. */
    while (over > 0 && candidates.length) {
      var victim = candidates.shift();
      out.splice(victim, 1);
      over -= 1;
      candidates = candidates.map(function (n) { return n > victim ? n - 1 : n; });
    }
  }
  return out;
}

/* Re-costs one quote at a chosen rate set. This is what the selector in the
   quote editor calls.

   Each line keeps the figure it had, in its history, before taking the new one —
   so choosing a rate is reversible in the only sense that matters: the previous
   figure is still there to read or pick again.

   The line's price and quantity are untouched. Only what it cost to make moves,
   which is why this never changes what the buyer pays. */
export function recostQuoteAtSet(quote, rateSet, findProduct) {
  if (!quote || !rateSet || !rateSet.inputs) return { quote: quote, changed: 0 };
  var rates = ratesFromSet(rateSet);
  var changed = 0;
  var lines = (Array.isArray(quote.lines) ? quote.lines : []).map(function (l) {
    if (!l || typeof l.productId !== "string" || !l.productId) return l;
    var product = typeof findProduct === "function" ? findProduct(l.productId) : null;
    /* A line whose product is gone cannot be re-costed from a recipe, so it keeps
       the figure it has rather than becoming free. */
    if (!product) return l;
    var capture = captureLineCost(product, rates, { rateSetId: rateSet.id });
    if (!capture) return l;
    /* The same pesos are not a new costing. Appending them would fill the
       ten-entry history on an Update that did not move this line. */
    if (sameCostCapture(l.costSnapshot, capture)) return l;
    var next = Object.assign({}, l);
    if (next.costSnapshot && typeof next.costSnapshot === "object") {
      appendCostHistory(next, next.costSnapshot);
    }
    next.costSnapshot = capture;
    changed += 1;
    return next;
  });
  return {
    quote: Object.assign({}, quote, {
      lines: lines,
      rateSetId: rateSet.id,
      rateSetAt: new Date().toISOString()
    }),
    changed: changed
  };
}

/* True when two captures name the same product and the same pesos. The
   timestamp is not part of it: a fresh capture of an unchanged cost is the
   same news. */
function sameCostCapture(a, b) {
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (a.productId !== b.productId) return false;
  if ((a.totalLoss === true) !== (b.totalLoss === true)) return false;
  return sameCostNumber(a.unitCost, b.unitCost) && sameCostNumber(a.batchCost, b.batchCost);
}

function sameCostNumber(a, b) {
  var x = num(a, NaN);
  var y = num(b, NaN);
  if (!isFinite(x) && !isFinite(y)) return true;
  return x === y;
}

/* Re-costs every saved order that already names this slot, after the slot's
   figures have been updated. An order on another slot is left alone, and so is
   an order whose cost did not move. The figure being replaced stays in the
   line's history. The price the buyer pays is not touched. */
export function recostQuotesNamedAtSet(quotes, rateSet, findProduct) {
  var id = rateSet && typeof rateSet.id === "string" ? rateSet.id : "";
  var list = Array.isArray(quotes) ? quotes : [];
  if (!id || !rateSet.inputs) return { quotes: list, recosted: 0 };
  var recosted = 0;
  var out = list.map(function (q) {
    if (!q || q.rateSetId !== id) return q;
    var result = recostQuoteAtSet(q, rateSet, findProduct);
    if (!result.changed) return q;
    recosted += 1;
    return result.quote;
  });
  return { quotes: out, recosted: recosted };
}

/* The suggested selling price. Whole pesos when the product asks to round;
   otherwise the margin price as calculated. A total loss has no per-piece
   price, so this is NaN rather than a made-up zero. */
export function sellingPrice(product, totals) {
  if (!totals || totals.totalLoss) return NaN;
  var n = Number(totals.priceAtMargin);
  if (!isFinite(n)) return NaN;
  if (product && product.roundPrice) n = Math.round(Math.round(n * 100) / 100);
  return n;
}

/* The unit price a line should show at one set of rates. Null when there is
   no product, the product is gone, or the batch is a total loss: those lines
   keep the price that was typed. Otherwise the suggested price, to the centavo. */
export function derivedUnitPriceFrom(line, product, rates) {
  if (!line || typeof line.productId !== "string" || !line.productId) return null;
  if (!product) return null;
  var totals = pieceCost(product, rates);
  if (!totals || totals.totalLoss) return null;
  var price = sellingPrice(product, totals);
  if (!isFinite(price)) return null;
  return Math.round(price * 100) / 100;
}

/* Writes those prices onto an open quote. A locked quote is left as agreed.
   A line the price function cannot price is left as typed. Returns how many
   lines actually changed, so a save can tell a real move from a redraw. */
export function applyDerivedUnitPrices(quote, locked, priceForLine) {
  if (!quote || locked) return 0;
  var lines = Array.isArray(quote.lines) ? quote.lines : [];
  var moved = 0;
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    if (!line) continue;
    var next = typeof priceForLine === "function" ? priceForLine(line) : null;
    if (next === null || next === undefined || !isFinite(Number(next))) continue;
    var rounded = Math.round(Number(next) * 100) / 100;
    if (Math.round(Number(line.unitPrice) * 100) === Math.round(rounded * 100)) continue;
    line.unitPrice = rounded;
    moved += 1;
  }
  return moved;
}

/* Whether this line's recorded cost is usable, i.e. the one history reports.

   "Present" is not enough: a capture naming another product, or a total-loss
   capture with no batch figure, cannot produce a cost. Such a line falls back to
   today's rates and is counted as live, rather than quietly costing nothing. */
export function lineCostIsSnapshotted(l) {
  var snap = l && l.costSnapshot;
  if (!snap || typeof snap !== "object") return false;
  var productId = typeof (l && l.productId) === "string" ? l.productId : "";
  if (!productId || snap.productId !== productId) return false;
  if (snap.totalLoss === true) {
    var burned = num(snap.batchCost, NaN);
    return isFinite(burned) && burned > 0;
  }
  var unit = num(snap.unitCost, NaN);
  return isFinite(unit) && unit >= 0;
}

/* Records what every saved order cost, using one set of rates, for the lines that
   have no capture of their own yet.

   This is the shop's deliberate action, not something a save does on its own:
   editing a rate is reversible until Save snapshot is pressed, and this is the
   moment a figure stops being an estimate and becomes history.

   `rates` is passed in rather than read from live state, because the caller
   captures the rates in force BEFORE the edit. Taking them after would record
   the new figures and file them under history.

   Returns the quotes and how many lines were newly captured. A line that already
   has a usable capture is left alone: it is already history, and this action is
   not a re-price. */
export function snapshotQuoteCosts(quotes, findProduct, rates, exceptSetId) {
  var captured = 0;
  var out = (Array.isArray(quotes) ? quotes : []).map(function (q) {
    if (!q || !Array.isArray(q.lines)) return q;
    /* An order already on the slot being updated is recosted at the new
       figures instead. Filling it here would record the rates being replaced
       and then immediately throw that capture away. */
    if (exceptSetId && q.rateSetId === exceptSetId) return q;
    var changed = false;
    var lines = q.lines.map(function (l) {
      if (!l || typeof l.productId !== "string" || !l.productId) return l;
      if (lineCostIsSnapshotted(l)) return l;
      var product = typeof findProduct === "function" ? findProduct(l.productId) : null;
      /* A line whose product is gone has no recipe to cost against. Inventing a
         capture for it would put a made-up figure in the shop's history. */
      if (!product) return l;
      var capture = captureLineCost(product, rates, { estimated: true });
      if (!capture) return l;
      captured += 1;
      changed = true;
      return Object.assign({}, l, { costSnapshot: capture });
    });
    return changed ? Object.assign({}, q, { lines: lines }) : q;
  });
  return { quotes: out, captured: captured };
}

/* Quotes that belong in the customer-book totals. A test quote is a real saved
   record — it keeps its number and can be reopened — but it is practice, so it
   must not move recorded orders, value, manufacturing cost, or profit.
   Absent means a normal quote: the flag defaults to off. */
export function quotesForCustomerBook(quotes) {
  return (Array.isArray(quotes) ? quotes : []).filter(function (q) {
    return q && q.isTest !== true;
  });
}

/* ---------------- customer identity ----------------

   A customer is a record the shop picks, not a spelling of a buyer name, so the
   id is minted when the pick is made and never derived from the name, the phone,
   or the address. Eight hex characters is a naming scheme, not an auth boundary:
   nothing scopes reads by it, and two quotes sharing one id are only as correct
   as the shop's pick. */
export function newCustomerId() {
  /* getRandomValues is in every browser this shop runs on, so there is no
     fallback to a weaker draw that would still call itself safe. */
  var bytes = new Uint8Array(4);
  globalThis.crypto.getRandomValues(bytes);
  var hex = "";
  for (var i = 0; i < bytes.length; i++) hex += ("0" + bytes[i].toString(16)).slice(-2);
  return "c-" + hex;
}

/* The only shapes a stored `customerId` may take: a minted id, or none at all.
   Kept beside the mint so the writer and the validator cannot drift apart. */
export function isCustomerId(value) {
  return /^c-[0-9a-f]{8}$/.test(String(value == null ? "" : value).trim());
}

/* A customer's name, stored once per id: `state.customerNames`.

   The name otherwise lives on quotes, and the newest quote's wins — but
   `renameCustomer` leaves a completed order's stored buyer alone, so a customer
   whose newest order is finished would read its old name forever. One small map is
   the exception that makes a rename reach every record without rewriting the
   finished ones. It is a display name only —
   `customerId` stays the identity — and `renameCustomer` writes it onto the open
   quotes of that customer in the same edit, so a fresh print carries it too. */
/** @returns {Record<string, string>} */
export function normalizeCustomerNames(raw) {
  var out = {};
  if (!raw || typeof raw !== "object") return out;
  Object.keys(raw).forEach(function (key) {
    var id = String(key == null ? "" : key).trim();
    var name = String(raw[key] == null ? "" : raw[key]).trim();
    if (!isCustomerId(id) || !name) return;
    out[id] = name;
  });
  return out;
}

/* A map this write names wins outright, like the category list: a rename has to
   stick, and there is no tombstone to keep because the value is always a name.

   `quotes` is the merged quote list where the caller has one, and an id it no
   longer carries names nobody, so it is dropped: a customer whose quotes were all
   deleted would otherwise hold an entry forever. It must be the merged list and
   never the payload's own — a stale page omits quotes it never held, and pruning
   against those would delete the name of a customer whose orders are all closed.
   Omit it (a shape-only read) and nothing is pruned. */
/** @returns {Record<string, string>} */
export function mergeCustomerNames(stored, incoming, quotes) {
  var names = incoming && typeof incoming === "object"
    ? normalizeCustomerNames(incoming)
    : normalizeCustomerNames(stored);
  if (!Array.isArray(quotes)) return names;
  var held = {};
  quotes.forEach(function (q) {
    var id = String(q && q.customerId || "").trim();
    if (id) held[id] = true;
  });
  var out = {};
  Object.keys(names).forEach(function (id) {
    if (held[id]) out[id] = names[id];
  });
  return out;
}

/* A buyer the shop never filed under a customer is a name-keyed row, and the
   join never rewrites a stored buyer, a closed order's included. So the join is a
   map entry read at grouping time instead:
   `state.customerAliases` sends one grouping key to the customer id it belongs
   to. No quote is rewritten, and the directory, the Orders filter and the card's
   picker all read it through `customerGroups`.

   A name key is what the form writes; a minted id is accepted as the source too,
   so joining two filed customers later is a write and a control rather than a
   reshape. The value must be a minted id, and never the entry's own key. */
export function normalizeCustomerAliases(raw) {
  var out = {};
  if (!raw || typeof raw !== "object") return out;
  Object.keys(raw).forEach(function (key) {
    var from = String(key == null ? "" : key).trim();
    var to = String(raw[key] == null ? "" : raw[key]).trim();
    if (!isCustomerId(to) || from === to) return;
    var name = /^name:(.*)$/.exec(from);
    if (name) {
      var spelled = normalizeBuyerName(name[1]);
      if (!spelled) return;
      out["name:" + spelled] = to;
      return;
    }
    if (isCustomerId(from)) out[from] = to;
  });
  return out;
}

/* Write-list-wins, like the name map, and pruned the same way: an alias whose
   customer the merged quote list no longer names points at nobody, so it is
   dropped. The merged list is the only side worth reading — a stale page's
   payload omits quotes it never held. Omit `quotes` (a shape-only read) and
   nothing is pruned. */
/** @returns {Record<string, string>} */
export function mergeCustomerAliases(stored, incoming, quotes) {
  var aliases = incoming && typeof incoming === "object"
    ? normalizeCustomerAliases(incoming)
    : normalizeCustomerAliases(stored);
  if (!Array.isArray(quotes)) return aliases;
  var held = {};
  quotes.forEach(function (q) {
    var id = String(q && q.customerId || "").trim();
    if (id) held[id] = true;
  });
  var out = {};
  Object.keys(aliases).forEach(function (from) {
    if (held[aliases[from]]) out[from] = aliases[from];
  });
  return out;
}

/* One hop, and a missing alias is the key itself, so a caller that never heard
   of the map reads exactly what it read before. */
export function aliasCustomerKey(key, aliases) {
  var from = String(key == null ? "" : key);
  var to = aliases && typeof aliases === "object" ? String(aliases[from] || "").trim() : "";
  return to || from;
}

/* The book key of one quote: the buyer's grouping key with the alias map
   resolved. One owner, so every list that filters or groups by customer reads
   the same key. */
export function bookCustomerKey(q, aliases) {
  return aliasCustomerKey(customerKeyOf(q), aliases);
}

/* File one name-keyed buyer under a customer that already holds a quote. Null
   for anything the map may not hold: the shape rule above, plus the one fact
   only the book knows — the target has to exist. */
export function fileCustomerByName(quotes, aliases, key, id) {
  var from = String(key == null ? "" : key).trim();
  var to = String(id == null ? "" : id).trim();
  var nameKey = Object.keys(normalizeCustomerAliases({ [from]: to }))[0] || "";
  if (!nameKey || !/^name:/.test(nameKey)) return null;
  var held = (quotes || []).some(function (q) {
    return String(q && q.customerId || "").trim() === to;
  });
  if (!held) return null;
  var next = normalizeCustomerAliases(aliases);
  next[nameKey] = to;
  return { aliases: next };
}

/* Undo one join: drop its entry from the map, so the quotes that were grouped
   under a customer read as the row they were before. A name row comes back as
   its own by-name row with no quote touched. A merged customer comes back as its
   own row too, but the buyers that were filed under it stay with the customer
   the merge re-pointed them to: that second edit has no history to walk back,
   and inventing one would mean a join log this product does not keep. */
export function unfileCustomer(aliases, key) {
  var from = String(key == null ? "" : key).trim();
  var next = normalizeCustomerAliases(aliases);
  if (!from || !Object.prototype.hasOwnProperty.call(next, from)) return null;
  delete next[from];
  return { aliases: next };
}

/* Merge one filed customer into another: every quote of `from` groups under `to`
   through the same map a filed name uses, so no stored quote is rewritten — a
   completed order could not be, and one rule says who a quote belongs to.

   Two edits, not one. `from` is joined to `to`, and every buyer already filed
   under `from` is re-pointed at `to` in the same write: the map is read one hop,
   and a child left pointing at a source with no row of its own would invent one.

   `to`'s name is pinned into `customerNames` when it has none, because a group's
   name is its newest quote's buyer and the source's newest order may be newer —
   the customer the shop merged into is the one that keeps its name. */
export function mergeCustomers(quotes, names, aliases, fromId, toId) {
  var from = String(fromId == null ? "" : fromId).trim();
  var to = String(toId == null ? "" : toId).trim();
  if (!isCustomerId(from) || !isCustomerId(to) || from === to) return null;
  var list = Array.isArray(quotes) ? quotes : [];
  var holds = function (id) {
    return list.some(function (q) { return String(q && q.customerId || "").trim() === id; });
  };
  if (!holds(from) || !holds(to)) return null;
  /* The name to keep, read before the join exists: after it, the newest quote of
     either customer decides, which is the flip this pin prevents. */
  var nextNames = normalizeCustomerNames(names);
  var target = customerGroups(list, nextNames, normalizeCustomerAliases(aliases))
    .filter(function (group) { return group.key === to; })[0];
  var label = target ? String(target.displayName || "").trim() : "";
  if (label && !nextNames[to]) nextNames[to] = label;
  var next = normalizeCustomerAliases(aliases);
  Object.keys(next).forEach(function (key) {
    if (next[key] === from) next[key] = to;
  });
  next[from] = to;
  /* Normalized again so a map that already pointed the target elsewhere cannot
     end up mapping a key to itself through the re-point. */
  return { aliases: normalizeCustomerAliases(next), names: nextNames };
}

/* Rename one customer: the map entry, plus the buyer name on each open quote of
   that id. A completed order keeps the name it was closed with — the server
   would refuse the change anyway — and the map is what the directory reads. */
export function renameCustomer(quotes, names, id, name) {
  var key = String(id == null ? "" : id).trim();
  var label = String(name == null ? "" : name).trim();
  if (!isCustomerId(key) || !label) return null;
  var nextNames = Object.assign({}, normalizeCustomerNames(names));
  nextNames[key] = label;
  var nextQuotes = (quotes || []).map(function (q) {
    if (!q || String(q.customerId || "").trim() !== key) return q;
    if (quoteIsCompleted(q)) return q;
    return Object.assign({}, q, { buyer: label });
  });
  return { names: nextNames, quotes: nextQuotes };
}

/* The buyer-name fallback key: accents come off (NFD), case and punctuation go,
   spaces collapse, so "Kristelle  Sumbilon" and "KRISTELLE-SUMBILON" reach one
   key. A heuristic, not identity: "Lance" and "Lance Cruz" never merge, and only
   a stored id can join two spellings of one person. */
export function normalizeBuyerName(value) {
  var text = String(value == null ? "" : value).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim();
}

/* One key per customer: the stored id when there is one, otherwise the buyer's
   normalized name. A quote with neither still gets a key, so a grouping never
   silently drops a record. Any non-empty id is trusted on purpose: mint shape is
   checked where ids are written (`isCustomerId` in the editor, in `fileCustomer`),
   so a read never demotes a stored id to a name key and splits one customer in
   two — a format change would do exactly that, silently. */
export function customerKeyOf(q) {
  var id = String(q && q.customerId || "").trim();
  if (id) return id;
  return "name:" + normalizeBuyerName(q && q.buyer);
}

/* Socials as the quote stored them. This module is injected into the shop script
   and imports nothing, so it does not reach for `quoteSocialList` here; the
   editor already stored normalized rows, and the legacy single handle is still
   readable (that string was always saved as the default platform). */
function socialRowsOf(q) {
  var rows = [];
  if (q && Array.isArray(q.socials)) {
    q.socials.forEach(function (row) {
      var handle = String(row && row.handle || "").trim();
      if (!handle) return;
      rows.push({ platform: String(row && row.platform || ""), handle: handle });
    });
  } else if (q && typeof q.socialHandle === "string" && q.socialHandle.trim()) {
    /* `SOCIAL_PLATFORMS[0]` in quotation-social.mjs — the platform a bare handle
       was always saved as. Spelled out because this module cannot import it;
       a test pins the two together. */
    rows.push({ platform: "Facebook", handle: q.socialHandle.trim() });
  }
  return rows;
}

/* Customer rows: one entry per key, each carrying that key's quotes and the
   fields a directory would read — name, numbers, socials and address — so those
   never exist as a second stored copy that can drift from the quotes. Values
   come from the newest quote; a blank field on it is not a value, so it does not
   erase what an earlier quote of the same customer already holds.

   Sorted by name, the way the Buyer card's picker shows them. `compareCustomers`
   is not used: it orders quote rows by a UI-chosen mode, and it lives in
   `presentation-state.mjs`, which already imports this module — calling it here
   would be a circular import for a list of customers. */
export function customerGroups(quotes, names, aliases) {
  var seen = {};
  var list = [];
  quotesForCustomerBook(quotes).forEach(function (q) {
    /* A filed alias joins a buyer to the customer without touching the quote: the
       key resolves before grouping, so a buyer's closed orders and the
       customer's own quotes are one row. */
    var key = bookCustomerKey(q, aliases);
    var group = seen[key];
    if (!group) {
      group = seen[key] = {
        key: key,
        customerId: String(q && q.customerId || "").trim() || (isCustomerId(key) ? key : ""),
        displayName: "",
        contact: "",
        contacts: [],
        socials: [],
        address: "",
        quotes: [],
      };
      group.nameAt = "";
      group.contactAt = "";
      group.addressAt = "";
      group.socialsAt = "";
      group.joinAt = {};
      list.push(group);
    }
    group.quotes.push(q);
    var buyer = String(q && q.buyer || "").trim();
    var address = String(q && q.address || "").trim();
    var socials = socialRowsOf(q);
    /* Each field is carried by the newest quote that actually has one, so a
       blank box on a newer quote cannot erase what is already known. */
    var at = String(q && q.savedAt || "");
    /* The row this quote would have had on its own: when it is not the row it
       landed in, an alias joined it, and the join is named here so the screen
       that holds it can offer to undo it. A merge of two filed customers is the
       same shape — its quotes arrive under a key that is not their own — so one
       read names both kinds of join. */
    var own = customerKeyOf(q);
    if (own !== key) {
      var join = group.joinAt[own] || (group.joinAt[own] = {
        key: own,
        kind: isCustomerId(own) ? "customer" : "name",
        name: "",
        quotes: 0,
        at: "",
      });
      join.quotes += 1;
      if (buyer && at >= join.at) {
        join.name = buyer;
        join.at = at;
      }
    }
    if (buyer && at >= group.nameAt) {
      group.displayName = buyer;
      group.nameAt = at;
    }
    if (address && at >= group.addressAt) {
      group.address = address;
      group.addressAt = at;
    }
    if (socials.length && at >= group.socialsAt) {
      group.socials = socials;
      group.socialsAt = at;
    }
    var contact = String(q && q.contact || "").trim();
    if (contact && group.contacts.indexOf(contact) < 0) group.contacts.push(contact);
    /* The number a pick loads is the one the buyer card means by "this
       customer's": the newest one any of its quotes carries. `contacts` keeps
       every number for the directory; this one is the current. */
    if (contact && at >= group.contactAt) {
      group.contact = contact;
      group.contactAt = at;
    }
  });
  /* A rename (`state.customerNames`) wins over whatever name the quotes carry,
     because a completed order cannot be rewritten and would otherwise keep an
     old spelling in front of the shop. */
  var over = names && typeof names === "object" ? names : {};
  return list.map(function (group) {
    delete group.nameAt;
    delete group.contactAt;
    delete group.addressAt;
    delete group.socialsAt;
    /* The joins this row holds, named from the quotes that were merged into it:
       a screen can offer to undo one only if it can say whose row comes back. A
       key no quote carries never reaches here, so a dangling alias is nothing
       to undo. */
    group.joins = Object.keys(group.joinAt).map(function (own) {
      var join = group.joinAt[own];
      delete join.at;
      return join;
    }).sort(function (a, b) {
      var cmp = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
      return cmp || a.key.localeCompare(b.key);
    });
    delete group.joinAt;
    var renamed = String(over[group.customerId] || "").trim();
    if (group.customerId && renamed) group.displayName = renamed;
    return group;
  }).sort(function (a, b) {
    var cmp = a.displayName.localeCompare(b.displayName, undefined, { sensitivity: "base" });
    return cmp || a.key.localeCompare(b.key);
  });
}

/* The cells one customer answers a search box with: the name, the id when it has
   one, every number the group holds, the address, each handle as "platform
   handle" (either word can be typed, and with the space between them) and every
   quote number that customer has.

   One haystack, because the question is one question: All Customers and the
   Buyer card's pick list draw the same `customerGroups` rows and a shop looking
   up a number, a handle or a quote number should not get a different answer from
   the screen it happens to be on. It sits here rather than in a view because both views reach
   it and `customerGroups` is the shape it reads. Lowercased once; callers pass a
   term they already trimmed and lowercased, the way `customersView` does. */
export function customerSearchText(group) {
  var g = group || {};
  var parts = [g.displayName, g.customerId, g.address];
  (Array.isArray(g.contacts) ? g.contacts : []).forEach(function (contact) {
    parts.push(contact);
  });
  (Array.isArray(g.socials) ? g.socials : []).forEach(function (social) {
    parts.push(String(social && social.platform || "") + " " + String(social && social.handle || ""));
  });
  /* Every quote number this customer has, in both the stored spelling and the
     one the shop reads: the number is the reference the shop quotes to someone,
     so "that order KM00456" has to find the person it belongs to. A quote with
     no number adds nothing — `migrateQuoteNumber("")` would answer KM00001,
     which no quote holds. */
  (Array.isArray(g.quotes) ? g.quotes : []).forEach(function (q) {
    var number = String(q && q.number || "").trim();
    if (!number) return;
    parts.push(number, migrateQuoteNumber(number));
  });
  return parts
    .map(function (value) { return String(value == null ? "" : value); })
    .join("\n")
    .toLowerCase();
}

/* Add Customer's duplicate guard: a second id for one person is the one split
   the directory cannot repair, because a customer is only the id a quote
   carries. Nothing is stored to prevent it — the book already groups ids and
   names, so this reads those groups against the fields being typed. The number
   decides over the name: a number belongs to one person, a spelling is shared.
   `quoteId` is that customer's newest quote, so the form can open it instead of
   minting a second id. `null` means nothing in the book answers to these.

   `customerId` is empty when the only thing that answers is a by-name row — a
   spelling no record ever filed. That is not a customer, so the form adds the
   buyer as one instead of warning about a duplicate; `quoteId` is still that
   row's newest quote (possibly closed), which is why the form must not open it
   from this branch. */
export function findCustomerMatch(quotes, names, fields, aliases) {
  var typed = fields || {};
  var contact = String(typed.contact == null ? "" : typed.contact).trim();
  var wanted = normalizeBuyerName(typed.buyer);
  if (!contact && !wanted) return null;
  var byContact = null;
  var byName = null;
  /* A filed customer is the customer; a by-name row is a spelling that was never
     filed. Both can answer one number, and the groups arrive in name order, so
     without this the row could win and the form would offer to add a second id
     for a person it already holds. The row still answers when nothing is filed —
     that is the case the form adds the buyer for. */
  var preferFiled = function (current, group) {
    if (!current) return group;
    if (!current.customerId && group.customerId) return group;
    return current;
  };
  customerGroups(quotes, names, aliases).forEach(function (group) {
    if (contact && group.contacts.indexOf(contact) >= 0) byContact = preferFiled(byContact, group);
    if (wanted && normalizeBuyerName(group.displayName) === wanted) byName = preferFiled(byName, group);
  });
  var group = byContact || byName;
  if (!group) return null;
  /* The quote to open: the newest one still open, because that is what the way
     out is for — writing the order against the customer the shop already has.
     A customer whose orders are all closed falls back to the newest closed
     order, which opens like any other record: nothing locks a closed order since
     2026-12-13. */
  var newest = null;
  var newestOpen = null;
  group.quotes.forEach(function (q) {
    if (!q || !q.id) return;
    var at = String(q.savedAt || "");
    if (!newest || at >= String(newest.savedAt || "")) newest = q;
    if (quoteIsCompleted(q)) return;
    if (!newestOpen || at >= String(newestOpen.savedAt || "")) newestOpen = q;
  });
  var offered = newestOpen || newest;
  return {
    key: group.key,
    customerId: group.customerId,
    name: group.displayName || group.customerId || "",
    quoteCount: group.quotes.length,
    matchedBy: byContact ? "contact" : "name",
    quoteId: offered ? String(offered.id) : "",
  };
}

/* Piece counts for the recorded-orders card. The three groups are the
   Production column: still waiting, currently printing, and marked done.
   A line's colours and printed words are not part of this — two orders for
   the same product add together even when the colour sets differ. Names are
   matched without case so "Keychain" and "keychain" are one row. A test quote
   stays out, the same way it stays out of the recorded-orders total. */
export function recordedOrderProductSummary(quotes) {
  var book = quotesForCustomerBook(quotes);
  var buckets = {
    Pending: { id: "pending", label: "Pending", orders: 0, pieces: 0, products: {} },
    Started: { id: "started", label: "In production", orders: 0, pieces: 0, products: {} },
    Done: { id: "done", label: "Finished", orders: 0, pieces: 0, products: {} },
  };
  book.forEach(function (q) {
    var bucket = buckets[normalizeProductionStatus(q && q.productionStatus)];
    var pieces = 0;
    var lines = q && Array.isArray(q.lines) ? q.lines : [];
    lines.forEach(function (line) {
      if (!line) return;
      var qty = Math.max(1, Math.round(num(line.qty, 1)));
      var name = String(line.name || "").trim() || "Unnamed item";
      var key = name.toLowerCase();
      if (!bucket.products[key]) bucket.products[key] = { name: name, qty: 0 };
      bucket.products[key].qty += qty;
      pieces += qty;
    });
    bucket.orders += 1;
    bucket.pieces += pieces;
  });
  var sections = ["Pending", "Started", "Done"].map(function (status) {
    var bucket = buckets[status];
    var products = Object.keys(bucket.products).map(function (key) { return bucket.products[key]; });
    products.sort(function (a, b) {
      if (b.qty !== a.qty) return b.qty - a.qty;
      return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
    });
    return { id: bucket.id, label: bucket.label, orders: bucket.orders, pieces: bucket.pieces, products: products };
  });
  var pieces = 0;
  sections.forEach(function (section) { pieces += section.pieces; });
  return { orders: book.length, pieces: pieces, sections: sections };
}

function moneyCents(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/* Sum rounded centavo lines the way product panels do: each row is rounded,
   then the printed total is the sum of those rows (not one more round of the
   raw aggregate). */
function displayedMoneySum(values) {
  var lines = (Array.isArray(values) ? values : []).map(moneyCents);
  return moneyCents(lines.reduce(function (a, v) { return a + v; }, 0));
}

function emptyManufacturingBreakdown() {
  return {
    orders: 0,
    grams: 0,
    minutes: 0,
    material: 0,
    electricity: 0,
    machineCost: 0,
    machine: 0,
    labor: 0,
    design: 0,
    hardware: 0,
    finishing: 0,
    packaging: 0,
    other: 0,
    otherByLabel: {},
    failure: 0,
    removed: 0,
    recomputedCost: 0,
    recomputedRaw: 0,
    recordedCost: 0,
    slotsWithoutProducts: false,
  };
}

/* Book-level manufacturing split for the Customers info modal.
   Recomputes Material / Machine / Labor / extras from each quote's rate slot
   (and product half). recordedCost is the per-quote slot snapshotted path
   (quoteLineCost); the Customers card uses tab rates instead. See
   docs/superpowers/specs/2026-11-30-manufacturing-cost-breakdown-design.md. */
export function quoteManufacturingBreakdown(quotes, findProduct, findRateSet, fallback) {
  var out = emptyManufacturingBreakdown();
  var fb = fallback && typeof fallback === "object" ? fallback : {};
  var fbRates = fb.rates || deriveRates({});
  var book = quotesForCustomerBook(quotes);
  out.orders = book.length;
  var raw = {
    grams: 0,
    minutes: 0,
    material: 0,
    electricity: 0,
    machineCost: 0,
    machine: 0,
    labor: 0,
    design: 0,
    hardware: 0,
    finishing: 0,
    packaging: 0,
    other: 0,
    failure: 0,
    removed: 0,
  };
  var otherByLabel = {};

  book.forEach(function (q) {
    var setId = q && typeof q.rateSetId === "string" ? q.rateSetId : "";
    var set = setId && typeof findRateSet === "function" ? findRateSet(setId) : null;
    var rates = set && set.inputs ? ratesFromSet(set) : fbRates;
    var slotProducts = set && Array.isArray(set.products) ? set.products : null;
    if (set && set.inputs && !(slotProducts && slotProducts.length)) {
      out.slotsWithoutProducts = true;
    }
    function productFor(id) {
      var live = typeof findProduct === "function" ? findProduct(id) : null;
      if (!live) return null;
      if (!(slotProducts && slotProducts.length)) return live;
      return productsWithRateSet([live], slotProducts)[0] || live;
    }

    (Array.isArray(q && q.lines) ? q.lines : []).forEach(function (l) {
      var qty = qtyOf(l);
      var live = typeof findProduct === "function" ? findProduct(l && l.productId) : null;
      out.recordedCost += quoteLineCost(l, live, rates);

      if (qty <= 0) return;

      if (!live) {
        if (lineCostIsSnapshotted(l)) {
          raw.removed += quoteLineCost(l, null, rates);
          return;
        }
        var parts = deletedProductLineParts(l, rates);
        if (!parts) return;
        raw.material += parts.material * qty;
        raw.electricity += nonNeg(parts.electricity) * qty;
        raw.machineCost += nonNeg(parts.machineCost) * qty;
        raw.machine += parts.machine * qty;
        raw.grams += parts.grams * qty;
        raw.minutes += parts.minutes * qty;
        return;
      }

      var product = productFor(l.productId);
      var t = pieceCost(product, rates);
      if (!t) return;

      if (t.totalLoss) {
        raw.material += nonNeg(t.batchMaterial);
        raw.electricity += nonNeg(t.batchElectricity);
        raw.machineCost += nonNeg(t.batchMachineCost);
        raw.machine += nonNeg(t.batchMachine);
        raw.labor += nonNeg(t.batchLabor);
        raw.failure += nonNeg(t.batchFailure);
        raw.grams += nonNeg(t.grams);
        raw.minutes += nonNeg(t.minutes);
        return;
      }

      var successful = Math.max(0, num(t.successfulQuantity, 0));
      raw.material += nonNeg(t.material) * qty;
      raw.electricity += nonNeg(t.electricity) * qty;
      raw.machineCost += nonNeg(t.machineCost) * qty;
      raw.machine += nonNeg(t.machine) * qty;
      raw.labor += nonNeg(t.labor) * qty;
      raw.design += nonNeg(t.design) * qty;
      raw.hardware += nonNeg(t.hardware) * qty;
      raw.finishing += nonNeg(t.finishing) * qty;
      raw.packaging += nonNeg(t.packaging) * qty;
      raw.failure += nonNeg(t.failure) * qty;
      if (successful > 0) {
        raw.grams += nonNeg(t.grams) / successful * qty;
        raw.minutes += nonNeg(t.minutes) / successful * qty;
      }
      var named = t.otherLines && t.otherLines.length;
      if (named) {
        t.otherLines.forEach(function (line) {
          var amt = nonNeg(line && line.amount) * qty;
          if (!amt) return;
          var label = String((line && line.name) || "").trim();
          if (!label) {
            raw.other += amt;
            return;
          }
          otherByLabel[label] = (otherByLabel[label] || 0) + amt;
        });
      } else if (t.other) {
        raw.other += nonNeg(t.other) * qty;
      }
    });
  });

  var otherLabelRaw = 0;
  Object.keys(otherByLabel).forEach(function (k) {
    otherLabelRaw += nonNeg(otherByLabel[k]);
  });
  out.recomputedRaw = nonNeg(raw.material) + nonNeg(raw.machine) + nonNeg(raw.labor)
    + nonNeg(raw.design) + nonNeg(raw.hardware) + nonNeg(raw.finishing)
    + nonNeg(raw.packaging) + nonNeg(raw.other) + otherLabelRaw
    + nonNeg(raw.failure) + nonNeg(raw.removed);

  out.grams = raw.grams;
  out.minutes = raw.minutes;
  out.recordedCost = moneyCents(out.recordedCost);
  var costRows = [
    raw.material, raw.electricity, raw.machineCost, raw.labor, raw.design, raw.hardware,
    raw.finishing, raw.packaging, raw.other, raw.failure, raw.removed,
  ];
  Object.keys(otherByLabel).forEach(function (k) {
    costRows.push(otherByLabel[k]);
  });
  out.recomputedCost = displayedMoneySum(costRows);
  out.material = moneyCents(raw.material);
  out.electricity = moneyCents(raw.electricity);
  out.machineCost = moneyCents(raw.machineCost);
  out.machine = moneyCents(nonNeg(raw.electricity) + nonNeg(raw.machineCost));
  out.labor = moneyCents(raw.labor);
  out.design = moneyCents(raw.design);
  out.hardware = moneyCents(raw.hardware);
  out.finishing = moneyCents(raw.finishing);
  out.packaging = moneyCents(raw.packaging);
  out.other = moneyCents(raw.other);
  out.failure = moneyCents(raw.failure);
  out.removed = moneyCents(raw.removed);
  Object.keys(otherByLabel).forEach(function (k) {
    otherByLabel[k] = moneyCents(otherByLabel[k]);
  });
  out.otherByLabel = otherByLabel;
  return out;
}

/* Cost and profit across a set of quotes. `findProduct` is passed in because
   this module does not own the product list.

   Profit is value minus cost. Items with no product have no cost, so their
   whole price counts as profit; the caller says so in the UI rather than this
   function quietly treating them as free to make. `uncosted` is how the caller
   knows there are such lines, and it is counted apart from `live`: a line with
   no recipe contributed no figure, so it is not one of the lines costed at
   today's rates. */
export function quoteProfitSummary(quotes, findProduct, rates) {
  var out = { count: 0, value: 0, cost: 0, profit: 0, uncosted: 0, live: 0, estimated: 0, recovered: 0 };
  (Array.isArray(quotes) ? quotes : []).forEach(function (q) {
    if (!q) return;
    /* A practice quote is never money. View callers already drop it through
       `quotesForCustomerBook`, but the guarantee belongs here too: a future
       caller handing over raw `state.quotes` must not leak KT00001 into a
       total. `count` is the order count behind the money, so it skips it too. */
    if (q.isTest === true) return;
    out.count += 1;
    out.value += quoteGrandTotal(q);
    (Array.isArray(q.lines) ? q.lines : []).forEach(function (l) {
      var product = typeof findProduct === "function" ? findProduct(l && l.productId) : null;
      /* A line that kept its own cost is costed whatever became of the product,
         so a deleted product no longer reads as free profit. */
      var snapshotted = lineCostIsSnapshotted(l);
      var counted = qtyOf(l) > 0;
      if (counted && !snapshotted && !product) {
        /* A deleted product still has its recipe as text on the line. When that
           text is readable the line is costed from it, which is a third kind of
           figure — neither recorded nor live, but a floor recovered from what the
           quotation said. When it is not readable this is a custom item and the
           cost really is ₱0. The two are counted apart because only the second
           means the price is entirely profit. */
        if (parseMaterialText(l && l.production).length) out.recovered += 1;
        else out.uncosted += 1;
      }
      /* Counted in lines, not orders: the shop's question is how much of this
         cost figure is an estimate, and that is a per-line fact. */
      if (counted && !snapshotted && product) out.live += 1;
      /* A figure filled in after the fact, from rates that were never in force
         when the work was done. Kept separately from `live`, because these do
         not move with the rates; they are simply less trustworthy. */
      if (counted && snapshotted && l.costSnapshot.estimated === true) out.estimated += 1;
      out.cost += quoteLineCost(l, product, rates);
    });
  });
  out.profit = out.value - out.cost;
  return out;
}

function qtyOf(l) {
  return Math.max(0, num(l && l.qty, 0));
}

/* One or more order-level special requests. Older quotes stored a single
   amount + note; those become a one-row list here. */
export function specialRequestRows(q) {
  var rows = [];
  if (q && Array.isArray(q.specialRequests)) {
    q.specialRequests.forEach(function (row, i) {
      if (!row || typeof row !== "object") return;
      rows.push({
        id: typeof row.id === "string" && row.id ? row.id : "sr" + i,
        amount: nonNeg(row.amount),
        note: typeof row.note === "string" ? row.note : ""
      });
    });
  }
  if (rows.length) return rows;
  var legacyAmount = nonNeg(q && q.specialRequest);
  var legacyNote = typeof (q && q.specialRequestNote) === "string"
    ? String(q.specialRequestNote).trim()
    : "";
  if (legacyAmount > 0 || legacyNote) {
    rows.push({ id: "legacy", amount: legacyAmount, note: legacyNote });
  }
  return rows;
}

/* The fee one custom-print row is worth, in pesos, when the shop has not set one.
   Shop-wide on purpose (decided 2026-12-08): a per-product override would land
   here as `product.customPrintFee` and change no stored row. */
export var DEFAULT_CUSTOM_PRINT_FEE = 15;

/* The custom print fee on one line, in pesos. Charged work on the pieces, once
   per row whatever the qty, like a charged special request — so it is in the
   goods half and the item's own total carries it. A preset phrase has no fee
   (the save rule drops it), so a fee is what marks a row as custom. */
export function quoteLineCustomPrintFee(l) {
  var cents = 0;
  (Array.isArray(l && l.printTexts) ? l.printTexts : []).forEach(function (row) {
    var fee = Number(row && row.customFee);
    if (!(fee > 0)) return;
    cents += Math.round(fee * 100);
  });
  return cents / 100;
}

/* Σ the custom print fees on a quote's lines. */
export function quoteCustomPrintTotal(q) {
  var cents = 0;
  (q && Array.isArray(q.lines) ? q.lines : []).forEach(function (l) {
    cents += Math.round(quoteLineCustomPrintFee(l) * 100);
  });
  return cents / 100;
}

/* Save-time rule for the fee, in one place: words that match a preset are not a
   custom print and carry no fee (a leftover one is dropped), and anything else is
   custom, so a row stored without one takes the default. This is why a stale tab
   cannot lose the fee and why there is no gap branch on the Save button. */
export function normalizeQuotePrintFees(q, presets) {
  var list = Array.isArray(presets) ? presets : [];
  (q && Array.isArray(q.lines) ? q.lines : []).forEach(function (l) {
    (Array.isArray(l && l.printTexts) ? l.printTexts : []).forEach(function (row) {
      ensureCustomPrintFee(row, list);
    });
  });
  return q;
}

/* Live counterpart of the save rule for one print row: a preset drops any fee,
   and a custom row with NO figure takes the default.

   An explicit 0 is kept (owner, 2026-12-13): it means "this print is charged
   nothing", which is how the four early-phase orders record that the shop did not
   impose the custom print fee yet. Only a missing figure takes the default, so a
   new custom row is still charged ₱15 as designed. */
export function ensureCustomPrintFee(row, presets) {
  if (!row || typeof row !== "object") return row;
  if (!String(row.text || "").trim()) return row;
  var list = Array.isArray(presets) ? presets : [];
  if (findTextPreset(list, row.text)) {
    delete row.customFee;
    return row;
  }
  var fee = Number(row.customFee);
  /* Deliberately free. `"0"` and 0 read the same, and the key stays. */
  if (isFinite(fee) && fee === 0) {
    row.customFee = 0;
    return row;
  }
  row.customFee = isFinite(fee) && fee > 0
    ? Math.round(fee * 100) / 100
    : DEFAULT_CUSTOM_PRINT_FEE;
  return row;
}

/* The goods on a quote: the lines, the charged custom prints and the charged
   special requests, which are work done on the pieces themselves. This is what the
   50% down payment is half of — packing, rush fee, and shipping are fees on top
   and stay out. */
export function quoteDownPaymentBase(q) {
  var t = 0;
  var lines = q && Array.isArray(q.lines) ? q.lines : [];
  lines.forEach(function (l) { t += quoteLineTotal(l); });
  t += quoteCustomPrintTotal(q);
  specialRequestRows(q).forEach(function (row) { t += row.amount; });
  return t;
}

/* Packing, rush fee, and shipping are one category of order fees, separate
   from the items and from the special requests. */
export function quoteFeesTotal(q) {
  return nonNeg(q && q.packing)
    + nonNeg(q && q.rushFee)
    + nonNeg(q && q.shipping);
}

export function quoteGrandTotal(q) {
  return quoteDownPaymentBase(q) + quoteFeesTotal(q);
}

export function quoteChargeLines(q) {
  var lines = [];
  /* Charged special requests share one header, then a list of notes + amounts.
     One request is singular; several use the plural. */
  var specials = specialRequestRows(q).filter(function (row) { return row.amount > 0; });
  if (specials.length) {
    lines.push({
      label: specials.length > 1 ? "Special requests" : "Special request",
      kind: "specialRequestGroup",
      items: specials.map(function (row) {
        return { note: String(row.note || "").trim(), amount: row.amount };
      })
    });
  }
  /* A custom print is not a charge row of its own: its words sit under the line's
     colour set and its fee prints on that same line, in the Total column, without
     joining the item total (`quotePrintLines` on the paper). */
  return lines;
}

/* Packing, rush fee, and shipping, as one group. They are not item charges, so
   they print on their own below the down payment rather than under the table
   where they read as another line of goods. */
export function quoteFeeLines(q) {
  var fees = [];
  var packing = nonNeg(q && q.packing);
  var rush = nonNeg(q && q.rushFee);
  var shipping = nonNeg(q && q.shipping);
  if (packing > 0) fees.push({ label: "Packing", amount: packing });
  if (rush > 0) fees.push({ label: "Rush fee", amount: rush });
  if (shipping > 0) fees.push({ label: "Shipping", amount: shipping });
  return fees.length ? [{ label: "Miscellaneous", kind: "feeGroup", items: fees }] : [];
}

/* Payment list (A/B/C): once a quote owns a `payments` key, amounts drive
   status and remaining balance. Quotes without that key stay on legacy
   status-only math so old Fully Paid / DP paid rows are not rewritten. */
export function quoteUsesPaymentLedger(q) {
  return !!(q && Object.prototype.hasOwnProperty.call(q, "payments"));
}

export function normalizeQuotePayments(raw) {
  if (!Array.isArray(raw)) return [];
  var out = [];
  raw.forEach(function (row) {
    if (!row || typeof row !== "object") return;
    var id = typeof row.id === "string" ? row.id.trim() : "";
    if (!id) return;
    /* Amount 0 is kept so an Add-payment draft row survives normalizeQuote /
       cloneQuote while the shop is still typing. Persistence strips zeros via
       compactQuotePayments. */
    var amountCents = Math.round(nonNeg(row.amount) * 100);
    var day = String(row.date || "").trim();
    out.push({
      id: id,
      amount: amountCents / 100,
      date: isIsoDate(day) ? day : "",
    });
  });
  return out;
}

/* Drop empty draft rows before a quote is written to the shared record. */
export function compactQuotePayments(raw) {
  return normalizeQuotePayments(raw).filter(function (row) {
    return Math.round(row.amount * 100) > 0;
  });
}

export function quotePaymentsTotal(q) {
  var cents = 0;
  compactQuotePayments(q && q.payments).forEach(function (row) {
    cents += Math.round(row.amount * 100);
  });
  return cents / 100;
}

export function quoteDownPaymentDue(q) {
  if (q && q.downPaymentDue != null && String(q.downPaymentDue).trim() !== "") {
    var pinned = Number(q.downPaymentDue);
    if (isFinite(pinned)) return Math.round(Math.max(0, pinned) * 100) / 100;
  }
  var baseCents = Math.round(quoteDownPaymentBase(q) * 100);
  return Math.round(baseCents * 0.5) / 100;
}

export function derivePayStatusFromPayments(q) {
  var paidCents = Math.round(quotePaymentsTotal(q) * 100);
  var totalCents = Math.round(quoteGrandTotal(q) * 100);
  var dpCents = Math.round(quoteDownPaymentDue(q) * 100);
  if (totalCents <= 0) return paidCents > 0 ? "Fully Paid" : "Pending";
  if (paidCents >= totalCents) return "Fully Paid";
  if (paidCents >= dpCents) return "DP paid";
  return "Pending";
}

/* The word the record stores, read as it is: "Paid" is the old spelling of
   "Fully Paid", and a missing or unknown word reads Pending. The editor, the
   paper and every lock read this. A load must not derive it (`normalizeQuote`
   used to, which turned a chosen Fully Paid over a short ledger into DP paid and
   reopened a closed order). */
export function storedPayStatus(q) {
  var pay = q && q.payStatus;
  if (pay === "Paid") return "Fully Paid";
  if (pay === "DP paid" || pay === "Fully Paid" || pay === "Pending") return pay;
  return "Pending";
}

/* The payment word for an Orders row: the ledger's on an open row, so a stored
   Fully Paid over a short ledger cannot claim money it lacks, and the stored word
   on a closed one, the copy its lock and its paper read. This is the only reader
   that derives; the money mirror writes the derived word into the record when the
   shop types a payment (`syncPayStatusFromPayments`). */
export function effectivePayStatus(q) {
  if (quoteIsCompleted(q)) return storedPayStatus(q);
  if (quoteUsesPaymentLedger(q)) return derivePayStatusFromPayments(q);
  return storedPayStatus(q);
}

/* What the editor should question when a payment amount loses focus.

   A payment is only worth a second look when it is neither the down payment nor
   the whole order. Those two are the amounts someone types on purpose:

     - the DP, because that is what the order asks for up front;
     - the grand total, because a customer may settle in one go.

   Anything else is ambiguous — more than the DP (a customer who paid for the
   items they had and then added more, which is ordinary) or less than it (a
   deposit short of the ask). Both are worth confirming, neither is an error.

   Overpaying the grand total is reported separately and wins: a figure past the
   total is the harder mistake, and asking two questions about one number is
   worse than asking the important one.

   Returns null when there is nothing to ask, so a caller can test truthiness. */
export function paymentAmountCheck(q, amount) {
  var cents = Math.round(nonNeg(amount) * 100);
  if (cents <= 0) return null;
  var totalCents = Math.round(quoteGrandTotal(q) * 100);
  var dpCents = Math.round(quoteDownPaymentDue(q) * 100);
  if (totalCents <= 0) return null;
  if (cents > totalCents) {
    return { kind: "over-total", cents: cents, totalCents: totalCents, dpCents: dpCents };
  }
  if (cents === dpCents || cents === totalCents) return null;
  return { kind: "ambiguous", cents: cents, totalCents: totalCents, dpCents: dpCents };
}

/* The question asked when a typed payment is neither the down payment nor the
   whole order — the two amounts someone types on purpose.

   Wording states the difference and asks for confirmation; it never calls the
   figure wrong. Paying above the down payment is ordinary (a customer settled
   the items they had, then added more), so a dialog that reads as an error
   would train the shop to dismiss it. `check` is the object `paymentAmountCheck`
   returns; a null check yields null, so callers can test truthiness.

   Lives here rather than in `view-quotation` because that module is held to one
   export (`quotationView`); everything else a renderer needs comes from the
   model.

   `format` takes PESOS, not cents — it is the shop's own `money()` helper, which
   already expects pesos. Passing cents here printed a hundred-fold figure
   (700 -> "₱70,000.00"), so the conversion happens once, below. */
export function paymentConfirmCopy(check, format, hadValue) {
  if (!check) return null;
  var label = typeof format === "function" ? format : function (p) { return String(p); };
  var typed = label(check.cents / 100);
  /* A row that held no amount has nothing to go back to, so the dialog offers
     one outcome instead of a Revert that would look broken. */
  var canRevert = hadValue !== false;
  if (check.kind === "over-total") {
    return {
      title: "Payment is more than the order",
      body: "This payment is <b>" + typed + "</b>, above the order total of <b>"
        + label(check.totalCents / 100) + "</b>. Keep it only if the customer really paid extra.",
      confirmLabel: "Keep " + typed,
      cancelLabel: canRevert ? "Revert" : "",
      canRevert: canRevert,
    };
  }
  return {
    title: "Payment differs from the down payment",
    body: "This payment is <b>" + typed + "</b> — the down payment is <b>"
      + label(check.dpCents / 100) + "</b> and the order total is <b>"
      + label(check.totalCents / 100) + "</b>. Keep it if that is what the customer paid.",
    confirmLabel: "Keep " + typed,
    cancelLabel: canRevert ? "Revert" : "",
    canRevert: canRevert,
  };
}

/* Whether the ledger can take another row. Blank while the last row has no
   amount (a blank row must never sit above one that does), and closed once the
   payments already cover the order — there is nothing left to add. */
export function canAddPayment(q) {
  var rows = compactQuotePayments(q && q.payments);
  var list = Array.isArray(q && q.payments) ? q.payments : [];
  if (list.length) {
    var last = list[list.length - 1];
    if (!last || Math.round(nonNeg(last.amount) * 100) <= 0) return false;
  }
  var totalCents = Math.round(quoteGrandTotal(q) * 100);
  if (totalCents <= 0) return false;
  return Math.round(quotePaymentsTotal(q) * 100) < totalCents;
}

/* Unified payment figures for preview and shortcuts. `down` is the DP due
   target (custom or default half). `balance` is what still remains to pay. */
export function quotePaymentSummary(q) {
  var total = quoteGrandTotal(q);
  var down = quoteDownPaymentDue(q);
  if (quoteUsesPaymentLedger(q)) {
    var paid = quotePaymentsTotal(q);
    /* The word is the record's; the money is the ledger's. */
    var payStatus = storedPayStatus(q);
    return {
      down: down,
      paid: paid,
      balance: Math.max(0, Math.round((total - paid) * 100) / 100),
      payStatus: payStatus,
    };
  }
  var payStatus = storedPayStatus(q);
  var goods = quoteDownPaymentBase(q);
  var centsTotal = Math.round(total * 100);
  var downCents = Math.round(down * 100);
  var balanceCents = centsTotal;
  if (payStatus === "Fully Paid") balanceCents = 0;
  else if (payStatus === "DP paid") balanceCents = Math.max(0, centsTotal - downCents);
  return {
    down: down,
    paid: payStatus === "Fully Paid" ? total : (payStatus === "DP paid" ? down : 0),
    balance: balanceCents / 100,
    payStatus: payStatus,
  };
}

/* Payment rows: if the write sends a `payments` list it wins outright (edits
   and deletes stick); if it omits the key, a stored list survives — same
   pattern as text presets. Concurrent devices still rely on baseRevision. */
export function mergeQuotePayments(storedQuotes, incomingQuotes) {
  if (!Array.isArray(incomingQuotes)) return incomingQuotes;
  var storedById = new Map();
  (storedQuotes || []).forEach(function (q) {
    if (q && typeof q.id === "string") storedById.set(q.id, q);
  });
  return incomingQuotes.map(function (q) {
    if (!q || typeof q.id !== "string") return q;
    var prior = storedById.get(q.id);
    if (quoteUsesPaymentLedger(q)) {
      q.payments = normalizeQuotePayments(q.payments);
      return q;
    }
    if (prior && quoteUsesPaymentLedger(prior)) {
      q.payments = normalizeQuotePayments(prior.payments);
    }
    return q;
  });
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

/* Whether the Quotation draft still needs Save / Update quote.

   `current` is device-local and never stored in the shared row, so closing the
   tab drops anything that has not been written into `quotes` yet. A blank new
   draft is not dirty: there is nothing to lose. A saved record is dirty when the
   on-screen copy no longer matches it, same fingerprint rule as draftAfterAdopt. */
function quoteDraftHasContent(q) {
  if (!q || typeof q !== "object") return false;
  if (String(q.buyer || "").trim()) return true;
  if (Array.isArray(q.lines) && q.lines.length) return true;
  if (String(q.notes || "").trim()) return true;
  if (String(q.deliveryDate || "").trim()) return true;
  if (String(q.contact || "").trim()) return true;
  if (String(q.address || "").trim()) return true;
  /* A pick with no name or line yet is still something the shop chose. */
  if (String(q.customerId || "").trim()) return true;
  if (String(q.socialHandle || "").trim()) return true;
  if (Array.isArray(q.socials)) {
    for (var i = 0; i < q.socials.length; i++) {
      var row = q.socials[i];
      if (typeof row === "string" && row.trim()) return true;
      if (row && typeof row === "object" && String(row.handle || "").trim()) return true;
    }
  }
  return false;
}

export function quoteDraftIsDirty(draft, savedRecord) {
  if (!draft || typeof draft !== "object") return false;
  if (!savedRecord || typeof savedRecord !== "object") return quoteDraftHasContent(draft);
  return JSON.stringify(draft) !== JSON.stringify(savedRecord);
}

/* The open tab belongs to this device. A save reply can still carry the tab
   that was open when that request was sent, and applying it would move the user
   back. An unknown local tab falls through to the remote one. */
export function tabAfterSync(localTab, remoteTab, isKnown) {
  if (typeof localTab === "string" && isKnown(localTab)) return localTab;
  return remoteTab;
}

/* What a failed sync request means, and what the app must do about it.

   The important case is 401: it used to be read as "the code on this device is
   wrong", which is true only on the first unlock. Once a session can expire, a
   401 mid-shift means the session ended, and the writes behind it were never
   saved. Treating it as a wrong code left the user with a misleading banner and
   the queue cleared, so the edits were lost with no way back.

   `needsUnlock` asks the caller to stop syncing and re-run the gate. `keepQueue`
   asks it to keep the pending write so it can be retried after the unlock: the
   dataset on screen is the user's, and dropping the request would discard it. */
export function syncFailure(status, hasUnsavedEdits) {
  var code = Number(status) || 0;
  if (code === 401 || code === 403) {
    /* Deliberately does not say "wrong code" or "session ended". Before
       sessions exist a 401 means the stored code was rejected; after them it
       means the session expired. Both are fixed by the same action, and
       guessing wrong would tell the user something false. */
    return {
      needsUnlock: true,
      keepsWrite: !!hasUnsavedEdits,
      message: "The shop rejected this device. Unlock again so your changes can be saved."
    };
  }
  if (code === 429) {
    /* The server asked the caller to slow down. Nothing is wrong with the
       session, so the write is retried rather than dropped. */
    return { needsUnlock: false, keepsWrite: true, message: "The server is busy. Retrying shortly." };
  }
  if (code === 0) {
    return { needsUnlock: false, keepsWrite: true, message: "Offline. Changes are kept on this device." };
  }
  return { needsUnlock: false, keepsWrite: true, message: "The shared copy could not be reached. Changes are kept on this device." };
}

/* Whether a pull may replace what is on this device. Kept here as a rule rather
   than inline in the page so the reason is testable: after a reload the
   in-memory counters are equal again, so an edit that was never accepted would
   look "settled" and be overwritten by the server's older copy. `dirty` is the
   flag that survives the reload, so it has to veto the pull on its own. */
export function pullIsSafe(opts) {
  var o = opts || {};
  return !(o.dirty || o.pending || o.pushing || o.editing || o.unacked);
}

export function migrateShopState(raw) {
  var version = raw && typeof raw.version === "number" && isFinite(raw.version) ? raw.version : 1;
  var products = raw && Array.isArray(raw.products) ? raw.products : [];
  /* Version 4 replaces the assembly placeholder. Earlier versions never stored
     an assembly offset, so a v3 save has to be walked once too. */
  if (version >= 4) return { version: 4, products: products };
  if (version >= 3) {
    return { version: 4, products: products.map(applyDefaultAssembly) };
  }
  var migrated = version >= 2
    ? products
    : products.map(function (p) {
      var hands = 10;
      if (raw && raw.inputs && isFinite(Number(raw.inputs.handsOnMin))) hands = Number(raw.inputs.handsOnMin);
      return migrateLegacyProduct(p || {}, hands);
    });
  return {
    version: 4,
    products: migrated.map(applyDefaultBatchQuantity).map(applyDefaultAssembly)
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

/* Assembly minutes were introduced with a placeholder default of 5. The shop
   wants zero, because most parts need no hand work. A part still holding that
   5 is moved to 0 once; a part with any other value is left alone, so a
   deliberate 5 someone typed later is kept. */
function applyDefaultAssembly(p) {
  var product = p || {};
  var parts = Array.isArray(product.parts) ? product.parts : [];
  var changed = false;
  var nextParts = parts.map(function (part) {
    if (!part || typeof part !== "object") return part;
    var raw = part.assemblyMin;
    if (raw == null || raw === "" || Number(raw) !== LEGACY_ASSEMBLY_MIN) return part;
    changed = true;
    return Object.assign({}, part, { assemblyMin: DEFAULT_ASSEMBLY_MIN });
  });
  if (!changed) return product;
  return Object.assign({}, product, { parts: nextParts });
}

/* A page that was open before assembly offsets existed does not know the field,
   and its save drops it from every part. That is the same loss the filament and
   printer libraries are protected from: the value is copied back onto the part
   with the same id rather than trusted from the incoming list.

   The same rule covers isPrintText: a page built before the flag existed omits
   the key, and writing that verbatim would clear every Print text mark. An
   explicit false from a page that knows the field is kept.

   The record version is a high-water mark for the same reason. An older page
   reports the version it was built against, and accepting that would re-run the
   five-to-zero pass over offsets someone has since typed. */
export function mergeSharedAssembly(incomingProducts, storedProducts, incomingVersion, storedVersion) {
  var storedParts = {};
  (storedProducts || []).forEach(function (p) {
    ((p && p.parts) || []).forEach(function (part) {
      if (part && typeof part.id === "string" && part.id) storedParts[part.id] = part;
    });
  });
  var products = (incomingProducts || []).map(function (p) {
    if (!p || !Array.isArray(p.parts)) return p;
    var changed = false;
    var parts = p.parts.map(function (part) {
      if (!part || typeof part !== "object") return part;
      var prior = storedParts[part.id];
      if (!prior) return part;
      var next = part;
      if (part.assemblyMin == null && prior.assemblyMin != null) {
        next = Object.assign({}, next, { assemblyMin: prior.assemblyMin });
        changed = true;
      }
      if (part.assemblyBasis == null && prior.assemblyBasis != null) {
        next = Object.assign({}, next, { assemblyBasis: prior.assemblyBasis });
        changed = true;
      }
      if (
        !Object.prototype.hasOwnProperty.call(part, "isPrintText")
        && prior.isPrintText === true
      ) {
        next = Object.assign({}, next, { isPrintText: true });
        changed = true;
      }
      return next;
    });
    return changed ? Object.assign({}, p, { parts: parts }) : p;
  });
  var inV = Number(incomingVersion);
  var stV = Number(storedVersion);
  var version = isFinite(inV) ? inV : 0;
  if (isFinite(stV) && stV > version) version = stV;
  return { products: products, version: version };
}

/* Show on order form is one shared yes/no per product. A save replaces the
   whole product, so a page that loaded before the box was ticked would write
   its old "off" back and the public catalog would drop the product.

   The page says which value it read (`showInOrderFormBase`). The change is
   applied only when that still matches what is stored. A page that never
   reports what it read cannot be told apart from a stale copy, so the stored
   answer is kept. The base is a claim about the read, not part of the product,
   and is removed before the row is written. A product this record has never
   stored keeps the value it arrived with. */
export function mergeShowInOrderForm(incomingProducts, storedProducts) {
  var storedById = {};
  (storedProducts || []).forEach(function (p) {
    if (p && typeof p.id === "string" && p.id) storedById[p.id] = p;
  });
  return (incomingProducts || []).map(function (p) {
    if (!p || typeof p !== "object") return p;
    var next = Object.assign({}, p);
    delete next.showInOrderFormBase;
    var prior = storedById[p.id];
    if (!prior) {
      if (Object.prototype.hasOwnProperty.call(p, "showInOrderForm")) {
        next.showInOrderForm = p.showInOrderForm === true;
      }
      return next;
    }
    var storedHas = Object.prototype.hasOwnProperty.call(prior, "showInOrderForm");
    var storedVal = storedHas ? prior.showInOrderForm === true : false;
    var knows = Object.prototype.hasOwnProperty.call(p, "showInOrderForm");
    var hasBase = Object.prototype.hasOwnProperty.call(p, "showInOrderFormBase");
    if (!knows || !hasBase) {
      if (storedHas) next.showInOrderForm = storedVal;
      return next;
    }
    var base = p.showInOrderFormBase === true;
    next.showInOrderForm = base === storedVal ? p.showInOrderForm === true : storedVal;
    return next;
  });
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

/* A quote code is KM plus digits, with Q- and a bare number kept from older
   records so migration never renumbers history. Anything else reads as 0.
   Test quotes are KT plus digits. They are a separate sequence, so a practice
   order never occupies a real KM number. */
var QUOTE_CODE = /^(?:KM|Q-)?(\d+)$/i;
var TEST_QUOTE_CODE = /^KT(\d+)$/i;

export function quoteNumberOf(record) {
  if (!record || record.number == null) return 0;
  var raw = String(record.number).trim();
  if (TEST_QUOTE_CODE.test(raw)) return 0;
  var m = QUOTE_CODE.exec(raw);
  return m ? parseInt(m[1], 10) : 0;
}

/* The practice sequence. KT00001 is the first test quote, and it does not
   count as KM00001. */
export function testQuoteNumberOf(record) {
  var raw = record && typeof record === "object" ? record.number : record;
  var m = TEST_QUOTE_CODE.exec(String(raw == null ? "" : raw).trim());
  return m ? parseInt(m[1], 10) : 0;
}

export function isTestQuoteCode(value) {
  return testQuoteNumberOf(value) > 0;
}

export function formatTestQuoteCode(n) {
  return "KT" + String(Math.max(1, Math.round(num(n, 1)))).padStart(5, "0");
}

/* The saved form of a real quote code, shared by the blob, the view snapshots
   and the sync layer so the padding and the floor of 1 live in one place. */
export function formatQuoteNumber(n) {
  return "KM" + String(Math.max(1, Math.round(num(n, 1)))).padStart(5, "0");
}

export function quoteNumberValue(value) {
  return quoteNumberOf({ number: value });
}

export function migrateQuoteNumber(value) {
  if (isTestQuoteCode(value)) return formatTestQuoteCode(testQuoteNumberOf(value));
  var n = quoteNumberValue(value);
  return formatQuoteNumber(n > 0 ? n : 1);
}

/* The number the editor and the preview paper must both show: a saved record
   keeps its own code; a draft (or an id not yet in the book) shows the next free
   code in its series. Falling back to KM00001 for an empty draft made the paper
   and the Quote no. field disagree once any real orders existed. */
export function quoteDisplayNumberFor(q, quotes) {
  var list = Array.isArray(quotes) ? quotes : [];
  if (!q) return nextSeriesNumberFor(list, false);
  var held = list.some(function (r) { return r && r.id === q.id; });
  if (q.isDraft === true || !held) {
    return nextSeriesNumberFor(list, q.isTest === true, q.id);
  }
  return migrateQuoteNumber(q.number);
}

/* The next free code in one series. `exceptId` is the quote being moved, so
   its old number is not counted against it. */
export function nextSeriesNumberFor(quotes, test, exceptId) {
  var values = [];
  (quotes || []).forEach(function (q) {
    if (!q || q.id === exceptId) return;
    if ((q.isTest === true) !== !!test) return;
    var n = test ? testQuoteNumberOf(q.number) : quoteNumberValue(q.number);
    if (n > 0) values.push(n);
  });
  var n = lowestFreeQuoteNumber(values);
  return test ? formatTestQuoteCode(n) : formatQuoteNumber(n);
}

function canonicalRealCode(value) {
  var n = quoteNumberOf({ number: value });
  return n > 0 ? formatQuoteNumber(n) : "";
}

function canonicalTestCode(value) {
  var n = testQuoteNumberOf(value);
  return n > 0 ? formatTestQuoteCode(n) : "";
}

/* Real numbers sort in their own run. Test numbers follow, still in order,
   so KT00001 does not jump ahead of KM00001 by reading as zero. */
export function quoteNumberRank(record) {
  var test = testQuoteNumberOf(record);
  if (test > 0) return 1000000 + test;
  return quoteNumberOf(record && typeof record === "object" ? record : { number: record });
}

/* The number this quote is allowed to keep. A stored KM number is kept for a
   real quote and refused for a test quote, and the other way around. */
function keptSeriesCode(rec, prior) {
  var test = !!(rec && rec.isTest === true);
  var source = prior || rec;
  if (!source) return "";
  return test ? canonicalTestCode(source.number) : canonicalRealCode(source.number);
}

function priorRecord(existingById, id) {
  if (!existingById || !id) return null;
  if (typeof existingById.get === "function") return existingById.get(id) || null;
  return existingById[id] || null;
}

/* True when this save has to hand out a number, so the counter row must be
   locked first. A quote that already holds a unique number in the right
   series does not. */
export function quotesNeedNumberLock(quotes, existingById) {
  var seenReal = {};
  var seenTest = {};
  var list = quotes || [];
  for (var i = 0; i < list.length; i++) {
    var rec = list[i];
    var id = String(rec && rec.id || "");
    var test = !!(rec && rec.isTest === true);
    var code = keptSeriesCode(rec, priorRecord(existingById, id));
    if (!code) return true;
    var seen = test ? seenTest : seenReal;
    if (seen[code]) return true;
    seen[code] = true;
  }
  return false;
}

/* Give every quote a number in the right series. Real quotes stay KM00001
   and up. Test quotes are KT00001 and up. A test quote that still wears a
   KM number moves to the next free KT number, which frees that KM number
   for a real order. `reservedReal` and `reservedTest` are numbers already
   taken by a row this list does not include. */
export function assignQuoteNumbers(quotes, existingById, reservedReal, reservedTest) {
  var list = Array.isArray(quotes) ? quotes : [];
  var realUsed = {};
  var testUsed = {};
  function hold(map, n) {
    var v = Math.round(num(n, 0));
    if (v > 0) map[v] = true;
  }
  (reservedReal || []).forEach(function (n) { hold(realUsed, n); });
  (reservedTest || []).forEach(function (n) { hold(testUsed, n); });

  var rows = list.map(function (rec) {
    var id = String(rec && rec.id || "");
    var test = !!(rec && rec.isTest === true);
    var prior = priorRecord(existingById, id);
    var code = prior ? keptSeriesCode(rec, prior) : keptSeriesCode(rec, null);
    return { rec: rec, test: test, prior: prior, code: code };
  });

  /* A quote that already has this number keeps it, and that number is taken
     before anyone else is given one. A new quote that asked for the same
     number takes the next free one. Two saved quotes wearing the same code
     keep it on the older record, so a copy never pushes the original aside. */
  var claimed = { real: {}, test: {} };
  function claim(row) {
    if (!row.code) return;
    var bucket = row.test ? claimed.test : claimed.real;
    var used = row.test ? testUsed : realUsed;
    var n = row.test ? testQuoteNumberOf(row.code) : quoteNumberOf({ number: row.code });
    if (bucket[row.code] || used[n]) row.code = "";
    else {
      bucket[row.code] = true;
      if (n > 0) used[n] = true;
    }
  }
  var priors = rows.filter(function (row) { return row.prior; });
  priors.sort(function (a, b) {
    var as = String(a.rec && a.rec.savedAt || "");
    var bs = String(b.rec && b.rec.savedAt || "");
    if (as !== bs) {
      if (!as) return -1;
      if (!bs) return 1;
      return as < bs ? -1 : 1;
    }
    return String(a.rec && a.rec.id || "").localeCompare(String(b.rec && b.rec.id || ""));
  });
  priors.forEach(claim);
  rows.forEach(function (row) { if (!row.prior) claim(row); });

  function lowest(used) {
    var n = 1;
    while (used[n]) n++;
    return n;
  }

  var renumbered = [];
  var out = rows.map(function (row) {
    var code = row.code;
    if (!code) {
      var used = row.test ? testUsed : realUsed;
      var n = lowest(used);
      used[n] = true;
      code = row.test ? formatTestQuoteCode(n) : formatQuoteNumber(n);
    } else {
      hold(row.test ? testUsed : realUsed, row.test ? testQuoteNumberOf(code) : quoteNumberOf({ number: code }));
    }
    var was = String(row.rec && row.rec.number || "");
    if (code !== was) renumbered.push({ id: String(row.rec && row.rec.id || ""), number: code });
    return Object.assign({}, row.rec, { number: code });
  });
  return { quotes: out, renumbered: renumbered };
}

/* Saved quotes listed by number, smallest first.

   A copy is returned so the caller's list keeps whatever order it was in: this
   is a reading order for one dropdown, not a change to the shop's record. A
   record with no readable number sorts first, because it cannot be placed in
   the sequence and is more likely to need attention than one that can. Ties
   fall back to the id so two records never swap places between renders. */
export function quotesByNumber(quotes) {
  if (!Array.isArray(quotes)) return [];
  return quotes.slice().sort(function (a, b) {
    var na = quoteNumberRank(a);
    var nb = quoteNumberRank(b);
    if (na !== nb) return na - nb;
    return String((a && a.id) || "").localeCompare(String((b && b.id) || ""));
  });
}

/* Whether one saved quote answers a typed query, for the searchable saved-quote
   picker. A person looks for an order by one of three things: its number, the
   buyer, or what it came to. All three are matched, and the query is read
   leniently so "km 1", "KM-00001", and "km00001" all mean the same order.

   The amount is only consulted when the query really is a figure. Matching bare
   digits against every total would make "km1" hit any quote with a 1 anywhere in
   its total, which is most of them — a filter that answers everything is worse
   than one that answers nothing.

   `total` is the money figure the caller already shows in the row, passed in
   rather than computed here: the client and the model must agree on what the
   number on screen is, and only the caller knows. */
export function quoteMatchesQuery(record, query, total) {
  var q = String(query == null ? "" : query).trim().toLowerCase();
  if (!q) return true;
  if (!record || typeof record !== "object") return false;
  var squashed = q.replace(/[^a-z0-9]/g, "");
  var number = String(record.number || "").toLowerCase();

  /* The number is matched on its two halves, because "km1" is how someone types
     KM00001: a prefix and a figure, where the figure's leading zeros are not
     part of what was typed. Comparing the whole squashed string would need the
     zeros, and comparing digits alone would drop the series. */
  if (squashed) {
    if (number.replace(/[^a-z0-9]/g, "").indexOf(squashed) >= 0) return true;
    var typed = squashed.match(/^([a-z]*)(\d*)$/);
    if (typed && typed[2]) {
      var series = typed[1];
      var wanted = parseInt(typed[2], 10);
      if (series && number.indexOf(series) !== 0) {
        /* A series was typed and this record is not in it. */
      } else {
        var own = parseInt(String(record.number || "").replace(/[^0-9]/g, ""), 10);
        if (isFinite(own) && own === wanted) return true;
      }
    }
  }
  if (number.indexOf(q) >= 0) return true;
  if (String(record.buyer || "").toLowerCase().indexOf(q) >= 0) return true;

  /* "1690", "1,690", and "₱1,690.00" all mean the same amount. Only a query that
     really is a figure is compared with it: matching bare digits against every
     total would make "km1" hit any quote whose amount happens to include a 1.

     The currency sign, spaces, and thousands commas are stripped before the
     shape test and again before the comparison, because "₱1,690.00" is a figure
     with punctuation in it, not a phrase. */
  var figure = q.replace(/[₱,\s]/g, "");
  if (/^\d+(\.\d+)?$/.test(figure)) {
    var n = Number(total);
    if (isFinite(n)) {
      /* Compared as numbers, because ₱1,690.00 and 1690 are one amount written
         two ways. A query with no decimals must match the whole number exactly,
         so "169" does not answer a ₱1,690.00 order. */
      var wanted = Number(figure);
      if (isFinite(wanted)) {
        if (figure.indexOf(".") >= 0) {
          if (Math.round(wanted * 100) === Math.round(n * 100)) return true;
        } else if (Math.round(n) === wanted) {
          return true;
        }
      }
    }
  }
  return false;
}

/* Saved quotes listed by number, largest first.

   The ascending list above is the canonical order a record is read in. This is
   the same comparison read downwards, for the one place that wants the newest
   work at the top: the dropdown in the quote editor, where the quote just saved
   is the one most likely to be reopened.

   Reversing the ascending list would not do: rank puts every test code above
   every real one, so a reversal would list KT first. Real KM numbers keep their
   own run, descending, and the test KT run follows, also descending — the same
   grouping the ascending list uses, just read the other way. A record with no
   readable number stays last, where it cannot interrupt the sequence. */
export function quotesByNumberDesc(quotes) {
  if (!Array.isArray(quotes)) return [];
  return quotes.slice().sort(function (a, b) {
    var ta = testQuoteNumberOf(a) > 0;
    var tb = testQuoteNumberOf(b) > 0;
    /* Real before test, whichever direction the numbers run. */
    if (ta !== tb) return ta ? 1 : -1;
    var na = quoteNumberRank(a);
    var nb = quoteNumberRank(b);
    if (na !== nb) return nb - na;
    /* Same number: the id keeps the order fixed between renders. It runs the
       other way from the ascending list so this is a clean mirror of it. */
    return String((b && b.id) || "").localeCompare(String((a && a.id) || ""));
  });
}

/* The stored word, not the derived one: the editor's `isCompleted` reads
   `payStatus` the same way, because a short ledger must not open a delivered order
   to a tick, an import file or a reschedule. A completed order stays unless this
   write both omits it and names its id in deletedIds. The Orders badge is the only
   reader that derives (`effectivePayStatus`). Exported so Production's tick path
   and Inventory ask the merge's question. */
export function quoteIsCompleted(q) {
  if (!q) return false;
  return (q.orderStatus === "Quote Sent" || q.orderStatus === "Sent to buyer")
    && (q.payStatus === "Fully Paid" || q.payStatus === "Paid")
    && q.deliveryStatus === "Delivered";
}

/* ---------------- production time ---------------- */

/* Assembly and finishing happen after the print leaves the machine, so the
   schedule must count them even though the costing does not: machine time is
   print minutes alone, and the product's Labor amount already pays for hand
   work. The offset starts at zero because most parts need no hand work; a
   part that does is given its own minutes. */
export var DEFAULT_ASSEMBLY_MIN = 0;

/* Five was the first default. It was a placeholder, so a saved 5 becomes 0
   once. Any other number someone typed stays as stored. */
export var LEGACY_ASSEMBLY_MIN = 5;

export function assemblyMinutesOf(row) {
  var raw = row && row.assemblyMin;
  if (raw == null || raw === "") return DEFAULT_ASSEMBLY_MIN;
  return nonNeg(raw);
}

export function assemblyBasisOf(row) {
  return row && row.assemblyBasis === "per_batch" ? "per_batch" : "per_unit";
}

/* A per-batch figure is a run total shared by the pieces that succeeded, so it
   is divided; a per-piece figure is already one piece's own time. Zero
   successes still divides across the plan, which is what the cost does. */
export function productionPieceShare(product) {
  var plan = batchPlan(product);
  return plan.successful > 0 ? plan.successful : plan.planned;
}

export function scaledPrintTime(part, share) {
  var n = nonNeg(part && part.minutes);
  if (measurementBasis(part) === "per_batch" && share > 0) return n / share;
  return n;
}

export function scaledAssemblyTime(part, share) {
  var n = assemblyMinutesOf(part);
  if (assemblyBasisOf(part) === "per_batch" && share > 0) return n / share;
  return n;
}

export function printMinutesPerPiece(product) {
  var share = productionPieceShare(product);
  var total = 0;
  ((product && product.parts) || []).forEach(function (part) {
    total += scaledPrintTime(part, share);
  });
  return total;
}

export function assemblyMinutesPerPiece(product) {
  var share = productionPieceShare(product);
  var total = 0;
  ((product && product.parts) || []).forEach(function (part) {
    total += scaledAssemblyTime(part, share);
  });
  return total;
}

/* What the scheduler books for one finished piece: the machine run plus the
   hand work that follows it. */
export function productionMinutesPerPiece(product) {
  if (!product) return 0;
  return printMinutesPerPiece(product) + assemblyMinutesPerPiece(product);
}

/* Older quotes already carry the print time as text ("PLA 21g · 2 h 56min").
   When the product behind a line is gone that text is the only record of how
   long the item took, so it is read back rather than shown as zero. */
var DURATION_PART = /(\d+(?:\.\d+)?)\s*(min|h|d)\b/gi;

/* The same text also records how many grams each material took: one segment per
   part, "Case PLA 11g · 34min, Curved Text PLA 5g · 31min". When the product is
   gone that segment is the only remaining record of what the piece consumed, and
   without it a deleted product costs ₱0 — which reads as pure profit on an order
   that really did burn filament. This pulls out (material, grams) pairs.

   The material name is what the shop saw on the quotation, so it is matched back
   to a spool by name. A name that no longer exists falls back to the line's first
   spool, and to the rates' default rate when the line lists none: a figure from
   a similar spool is closer to the truth than a confident zero.

   Both shapes are read — the multi-part segments above and the single
   "PLA 16g · 1 h 5 min" — because the comma-split only yields a material name
   when a segment starts with one. */
export function parseMaterialText(text) {
  var s = String(text == null ? "" : text);
  var out = [];
  /* A comma inside a number is a thousands separator ("1,200g"), not a boundary
     between two parts. Dropping those first means the plain comma split below
     only ever sees the separators the shop actually typed between parts. */
  var segments = s.replace(/(\d),(\d)/g, "$1$2").split(",");
  for (var i = 0; i < segments.length; i++) {
    var seg = segments[i];
    /* "PLA 6.44g", "16g", "11.36g" — grams sit directly before a g. */
    var gram = /(\d+(?:\.\d+)?)\s*g\b/i.exec(seg);
    if (!gram) continue;
    var g = parseFloat(gram[1]);
    if (!isFinite(g) || g <= 0) continue;
    /* Whatever precedes the number is the material name, possibly behind a part
       label the segment carries ("Case PLA 11g" -> "Case PLA"). */
    var before = seg.slice(0, gram.index).trim();
    out.push({ material: before, grams: g });
  }
  return out;
}

export function parseDurationText(text) {
  var s = String(text == null ? "" : text);
  var total = 0;
  var m;
  DURATION_PART.lastIndex = 0;
  while ((m = DURATION_PART.exec(s)) !== null) {
    var n = parseFloat(m[1]);
    if (!isFinite(n)) continue;
    var unit = m[2].toLowerCase();
    if (unit === "d") total += n * 24 * 60;
    else if (unit === "h") total += n * 60;
    else total += n;
  }
  return total;
}

/* Minutes for one quote line: live from the product when it still exists,
   otherwise from the text the line kept when it was added. */
export function lineProductionMinutes(line, product) {
  var qty = Math.max(1, Math.round(num(line && line.qty, 1)));
  var per = product ? productionMinutesPerPiece(product) : 0;
  if (per > 0) return { minutes: per * qty, estimated: false };
  return { minutes: parseDurationText(line && line.production) * qty, estimated: true };
}

export function quoteProductionMinutes(quote, findProduct) {
  var total = 0;
  ((quote && quote.lines) || []).forEach(function (line) {
    var product = line && line.productId && findProduct ? findProduct(line.productId) : null;
    total += lineProductionMinutes(line, product).minutes;
  });
  return total;
}

/* ---------------- production schedule ---------------- */

function isoParts(value) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value == null ? "" : value));
  if (!m) return null;
  var y = Number(m[1]);
  var mo = Number(m[2]);
  var d = Number(m[3]);
  var dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return { y: y, m: mo, d: d };
}

function isoFromUtc(dt) {
  return dt.getUTCFullYear() + "-"
    + String(dt.getUTCMonth() + 1).padStart(2, "0") + "-"
    + String(dt.getUTCDate()).padStart(2, "0");
}

export function isIsoDate(value) {
  return isoParts(value) !== null;
}

/* Days are counted in UTC so a date never shifts by the machine's time zone. */
export function addDaysIso(value, delta) {
  var p = isoParts(value);
  if (!p) return "";
  return isoFromUtc(new Date(Date.UTC(p.y, p.m - 1, p.d + Number(delta || 0))));
}

export function daysBetweenIso(from, to) {
  var a = isoParts(from);
  var b = isoParts(to);
  if (!a || !b) return 0;
  var diff = Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d);
  return Math.round(diff / 86400000);
}

/* One order can be made over several days when its run is longer than a day is
   long, so the schedule is a list of dated entries rather than one date.

   An entry with an empty date is real: it is a row added from Add date that the
   user has not dated yet. It books no time and draws nothing on the calendar,
   but it survives a save so the row does not vanish while it is being filled
   in. A date that is present but unreadable is still dropped. */
/* Stable id for one colour-set schedule: the checkbox's print keys, sorted so
   the same set always matches whether the UI listed parts in a different order. */
export function productionSetKey(printKeys) {
  return (Array.isArray(printKeys) ? printKeys : [])
    .map(function (k) { return String(k || ""); })
    .filter(Boolean)
    .slice()
    .sort()
    .join("\u001e");
}

export function normalizeProductionEntries(list) {
  if (!Array.isArray(list)) return [];
  var out = [];
  var seen = {};
  list.forEach(function (raw) {
    if (!raw || typeof raw !== "object") return;
    var date = raw.date == null ? "" : String(raw.date);
    if (date !== "" && !isIsoDate(date)) return;
    var id = typeof raw.id === "string" && raw.id ? raw.id : "prod" + (out.length + 1);
    if (seen[id]) id = id + "-" + (out.length + 1);
    seen[id] = true;
    var setKey = typeof raw.setKey === "string" ? raw.setKey : "";
    out.push({
      id: id,
      date: date,
      minutes: nonNeg(raw.minutes),
      note: typeof raw.note === "string" ? raw.note : "",
      setKey: setKey
    });
  });
  return out;
}

export function productionEntryForSet(quote, setKey) {
  var key = String(setKey || "");
  if (!key) return null;
  var entries = quote && Array.isArray(quote.production) ? quote.production : [];
  for (var i = 0; i < entries.length; i++) {
    if (entries[i] && entries[i].setKey === key) return entries[i];
  }
  return null;
}

/* Schedule one colour set. `force` replaces an existing date (manual calendar);
   without it the first day is kept (checkbox stamp). Empty day is ignored here —
   use clearProductionSetSchedule to remove. */
export function upsertProductionSetSchedule(quote, setKey, date, minutes, force) {
  if (!quote || typeof quote !== "object") return null;
  var key = String(setKey || "");
  if (!key) return null;
  var day = String(date || "").trim();
  if (!isIsoDate(day)) return productionEntryForSet(quote, key);
  var list = normalizeProductionEntries(quote.production);
  var next = [];
  var found = false;
  list.forEach(function (e) {
    if (!e || e.setKey !== key) {
      next.push(e);
      return;
    }
    found = true;
    var keepDate = !force && isIsoDate(e.date) ? e.date : day;
    next.push({
      id: e.id,
      date: keepDate,
      minutes: minutes == null ? nonNeg(e.minutes) : nonNeg(minutes),
      note: e.note || "",
      setKey: key
    });
  });
  if (!found) {
    next.push({
      id: "prod" + (next.length + 1),
      date: day,
      minutes: nonNeg(minutes),
      note: "",
      setKey: key
    });
  }
  quote.production = next;
  return productionEntryForSet(quote, key);
}

export function clearProductionSetSchedule(quote, setKey) {
  if (!quote || typeof quote !== "object") return;
  var key = String(setKey || "");
  if (!key) return;
  quote.production = normalizeProductionEntries(quote.production).filter(function (e) {
    return !e || e.setKey !== key;
  });
}

/* The latest date a job may be booked on. The heads-up window is how many days
   before delivery the shop wants the work finished, so the window is subtracted
   from the delivery date. One day is the floor even when the window is turned
   off: work cannot be booked for the morning the order is due. */
export function lastProductionDate(deliveryDate, soonDays) {
  if (!isIsoDate(deliveryDate)) return "";
  var soon = soonDays == null || soonDays === ""
    ? DEFAULT_SOON_DAYS
    : Math.max(0, Math.round(num(soonDays, DEFAULT_SOON_DAYS)));
  return addDaysIso(deliveryDate, -Math.max(1, soon));
}

/* Why a date cannot hold production, as a code the interface turns into a
   sentence, or "" when the date is usable. There are two walls: the quote date
   below, because work cannot be booked before the order was quoted, and the
   last date the heads-up window leaves free above. One rule serves the date
   picker and a calendar drop, so the two can never disagree about a day. */
export function productionDateRefusal(productionDate, deliveryDate, soonDays, quoteDate) {
  if (!isIsoDate(productionDate)) return "not-a-date";
  if (!isIsoDate(deliveryDate)) return "no-delivery";
  if (isIsoDate(quoteDate) && daysBetweenIso(quoteDate, productionDate) < 0) return "before-quote";
  var last = lastProductionDate(deliveryDate, soonDays);
  if (last && daysBetweenIso(last, productionDate) > 0) return "after-last";
  return "";
}

/* An empty date is always allowed: clearing a schedule entry is not a
   scheduling decision. A quote with no delivery date is left alone too, because
   there is no window to measure against yet. */
export function productionDateAllowed(productionDate, deliveryDate, soonDays, quoteDate) {
  if (!productionDate) return true;
  var refusal = productionDateRefusal(productionDate, deliveryDate, soonDays, quoteDate);
  return refusal === "" || refusal === "no-delivery";
}

/* The last of a set of dates, for "the delivery has to come after this one". */
export function latestOfDates(list) {
  var last = "";
  (list || []).forEach(function (date) {
    if (!isIsoDate(date)) return;
    if (!last || daysBetweenIso(last, date) > 0) last = date;
  });
  return last;
}

/* Why a delivery date cannot be promised on a day, or "" when it can. It cannot
   precede the quotation it belongs to, and it cannot fall on or before work
   already scheduled: production has to stay before delivery, so the earliest
   delivery is the day after the last run. */
export function deliveryDateRefusal(deliveryDate, quoteDate, productionDates) {
  if (!isIsoDate(deliveryDate)) return "not-a-date";
  if (isIsoDate(quoteDate) && daysBetweenIso(quoteDate, deliveryDate) < 0) return "before-quote";
  var last = latestOfDates(productionDates);
  if (last && daysBetweenIso(last, deliveryDate) <= 0) return "before-production";
  return "";
}

/* A day is full when the work already booked on it uses the whole day. Adding
   another order there cannot be made to fit, so the date picker refuses it
   rather than letting the schedule go further over. A shop with no capacity
   figure cannot judge, so nothing is refused. */
export function productionDayFull(iso, loadByDate, perDayMinutes) {
  var perDay = nonNeg(perDayMinutes);
  if (!isIsoDate(iso) || perDay <= 0) return false;
  return nonNeg((loadByDate || {})[iso]) >= perDay;
}

/* How much room is left on a day, for the hint beside the picker. */
export function dayMinutesLeft(iso, loadByDate, perDayMinutes) {
  var perDay = nonNeg(perDayMinutes);
  if (!isIsoDate(iso) || perDay <= 0) return 0;
  return Math.max(0, perDay - nonNeg((loadByDate || {})[iso]));
}

export function quoteScheduledMinutes(quote) {
  var entries = quote && Array.isArray(quote.production) ? quote.production : [];
  var total = 0;
  entries.forEach(function (e) { total += nonNeg(e && e.minutes); });
  return total;
}

/* An order counts as scheduled only when it has a date. A row just added from
   Add date has nothing picked yet, so the order still belongs in Waiting. */
export function quoteHasSchedule(quote) {
  var entries = quote && Array.isArray(quote.production) ? quote.production : [];
  for (var i = 0; i < entries.length; i++) {
    if (entries[i] && isIsoDate(entries[i].date)) return true;
  }
  return false;
}

/* A delivered order no longer occupies a printer, so it stops counting against
   the day even though its history stays on the record. A finished production
   run is the same: the minutes were spent, but the day is free again.
   A test quote can still sit on the day, but its minutes are practice and do
   not fill the hours allotted. */
export function scheduleMinutesByDate(quotes) {
  var load = {};
  (quotes || []).forEach(function (q) {
    if (!q || q.deliveryStatus === "Delivered") return;
    if (q.productionStatus === "Done") return;
    if (q.isTest === true) return;
    var entries = Array.isArray(q.production) ? q.production : [];
    entries.forEach(function (e) {
      if (!e || !isIsoDate(e.date)) return;
      load[e.date] = (load[e.date] || 0) + nonNeg(e.minutes);
    });
  });
  return load;
}

/* Production state is set by hand, never inferred from a date. A date passing
   says the work was planned for that day, not that anyone printed it, so
   reading the schedule backwards would mark untouched orders as finished. */
export var PRODUCTION_STATUSES = ["Pending", "Started", "Done"];

export function normalizeProductionStatus(value) {
  return PRODUCTION_STATUSES.indexOf(value) >= 0 ? value : PRODUCTION_STATUSES[0];
}

/* Milestone dates for the four status dropdowns. Pending is the starting
   state and has no date. Every later option keeps the first day it was
   reached; a manual calendar edit can override that day. Jumping ahead
   (Pending → Delivered) fills every skipped step with the same day. */
export var STATUS_DATE_STEPS = {
  order: ["Quote Sent"],
  payment: ["DP paid", "Fully Paid"],
  delivery: ["Booking", "In transit", "Delivered"],
  production: ["Started", "Done"]
};

var STATUS_DATE_TRACKS = ["order", "payment", "delivery", "production"];

function renameStatusDateKey(track, status) {
  if (track === "order" && status === "Sent to buyer") return "Quote Sent";
  if (track === "payment" && status === "Paid") return "Fully Paid";
  return status;
}

export function normalizeStatusDates(raw) {
  var out = {};
  if (!raw || typeof raw !== "object") return out;
  STATUS_DATE_TRACKS.forEach(function (track) {
    var src = raw[track];
    if (!src || typeof src !== "object") return;
    var steps = STATUS_DATE_STEPS[track] || [];
    var allowed = {};
    steps.forEach(function (st) { allowed[st] = true; });
    var cleaned = {};
    Object.keys(src).forEach(function (key) {
      var status = renameStatusDateKey(track, key);
      if (!allowed[status]) return;
      var day = String(src[key] || "").trim();
      if (!isIsoDate(day)) return;
      /* First key wins when a legacy rename collides with a modern one. */
      if (!cleaned[status]) cleaned[status] = day;
    });
    if (Object.keys(cleaned).length) out[track] = cleaned;
  });
  return out;
}

export function statusDateFor(quote, track, status) {
  var renamed = renameStatusDateKey(track, status);
  var steps = STATUS_DATE_STEPS[track] || [];
  if (steps.indexOf(renamed) < 0) return "";
  var dates = normalizeStatusDates(quote && quote.statusDates);
  var day = dates[track] && dates[track][renamed];
  return isIsoDate(day) ? day : "";
}

var MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function monthLabelFromKey(key) {
  var k = String(key || "");
  if (k === "__none__") return "No DP date";
  if (!/^\d{4}-\d{2}$/.test(k)) return "";
  var month = Number(k.slice(5, 7));
  if (month < 1 || month > 12) return "";
  return MONTH_NAMES[month - 1] + " " + k.slice(0, 4);
}

/* The day this quote's payment history starts.
   A DP is the first payment milestone, so it wins when it exists. A legacy row
   that jumped straight to Fully Paid has no DP stamp — `applyStatusProgression`
   only started backfilling both steps later — and it is still settled work, not
   unassigned. Bucketing it by its `Fully Paid` day keeps it in a real month and
   out of "No DP date", which means "no payment milestone at all". */
function paymentMonthDay(q) {
  var dp = statusDateFor(q, "payment", "DP paid");
  if (isIsoDate(dp)) return dp;
  var full = statusDateFor(q, "payment", "Fully Paid");
  return isIsoDate(full) ? full : "";
}

/* The month a quote's money is booked to: the day its first payment landed.
   Exported so the Overview's top-products list reads the same bucket the Orders
   header and the Ads card read, instead of growing a second rule. */
export function quotePaymentMonthKey(q) {
  var day = paymentMonthDay(q);
  if (!isIsoDate(day)) return "__none__";
  return day.slice(0, 7);
}

function bucketSummary(quotes, findProduct, rates, key) {
  var sum = quoteProfitSummary(quotes, findProduct, rates);
  return {
    key: key,
    label: monthLabelFromKey(key),
    count: sum.count,
    value: sum.value,
    cost: sum.cost,
    profit: sum.profit,
    uncosted: sum.uncosted,
    live: sum.live,
    estimated: sum.estimated,
    recovered: sum.recovered,
  };
}

export function customerBookByDpMonth(quotes, findProduct, rates) {
  var book = quotesForCustomerBook(quotes);
  var byMonth = {};
  var none = [];
  book.forEach(function (q) {
    var key = quotePaymentMonthKey(q);
    if (key === "__none__") {
      none.push(q);
      return;
    }
    if (!byMonth[key]) byMonth[key] = [];
    byMonth[key].push(q);
  });
  var months = Object.keys(byMonth).sort().reverse().map(function (key) {
    return bucketSummary(byMonth[key], findProduct, rates, key);
  });
  var unassigned = none.length
    ? bucketSummary(none, findProduct, rates, "__none__")
    : null;
  return { months: months, unassigned: unassigned };
}

/* The month buckets, keyed by `2026-12` (plus `__none__`), so a reader asks one
   map instead of rebuilding the grouping. `customerBookByDpMonth` stays the owner
   of the arithmetic: every bucket here is one of its buckets, `value` included. */
export function monthMoneyByKey(quotes, findProduct, rates) {
  var book = customerBookByDpMonth(quotes, findProduct, rates);
  var out = {};
  (book.months || []).forEach(function (bucket) { out[bucket.key] = bucket; });
  if (book.unassigned) out[book.unassigned.key] = book.unassigned;
  return out;
}

/* A month's sales, keyed the same way the Orders header buckets: the day the
   first payment landed. Pairing ad spend with the money that actually came in
   keeps both sides on payment dates, which is also the day an ad week is billed.
   A practice quote is never money, so `quotesForCustomerBook` drops it first and
   an order with no payment date lands in no month rather than an invented one.
   Read through `monthMoneyByKey`, so this figure is the Orders header's figure and
   the two screens cannot disagree about what a month earned. */
export function quoteSalesByDpMonth(quotes, findProduct, rates) {
  var book = monthMoneyByKey(quotes, findProduct, rates);
  var out = {};
  Object.keys(book).forEach(function (key) {
    if (key === "__none__") return;
    out[key] = book[key].value;
  });
  return out;
}

export function pickCustomerDpMonthKey(book, preferredKey, todayYm) {
  var months = book && Array.isArray(book.months) ? book.months : [];
  var unassigned = book && book.unassigned ? book.unassigned : null;
  function hasMonth(key) {
    for (var i = 0; i < months.length; i++) {
      if (months[i].key === key) return true;
    }
    return false;
  }
  var preferred = String(preferredKey || "");
  if (preferred === "__none__" && unassigned) return "__none__";
  if (preferred && hasMonth(preferred)) return preferred;
  var today = String(todayYm || "");
  if (today && hasMonth(today)) return today;
  if (months.length) return months[0].key;
  if (unassigned) return "__none__";
  return "";
}

/* First write only: stamp `toStatus` and every earlier step that is still
   empty. Reaching a status again leaves its existing date alone.

   A gap can be backfilled later than the step above it. Jumping a legacy row
   straight to Fully Paid, or reaching a status through a path that skipped a
   step, leaves the earlier stamp empty while the later one is already set — and
   stamping the earlier step with *today* records a down payment paid after the
   balance, which is impossible. A backfilled step takes the day of the nearest
   already-stamped later step, so the ladder stays in order. */
export function applyStatusProgression(dates, track, toStatus, today) {
  var next = normalizeStatusDates(dates);
  var renamed = renameStatusDateKey(track, toStatus);
  var steps = STATUS_DATE_STEPS[track] || [];
  var idx = steps.indexOf(renamed);
  var day = String(today || "").trim();
  if (idx < 0 || !isIsoDate(day)) return next;
  if (!next[track]) next[track] = {};
  for (var i = 0; i <= idx; i++) {
    var st = steps[i];
    if (next[track][st]) continue;
    /* The earliest date already stamped above this step is the latest day it
       could honestly have happened. Falls back to the day being written when
       nothing above it exists yet, which is the normal forward path. */
    var at = day;
    for (var j = i + 1; j < steps.length; j++) {
      var above = next[track][steps[j]];
      if (isIsoDate(above) && above < at) at = above;
    }
    next[track][st] = at;
  }
  return next;
}

export function overrideStatusDate(dates, track, status, day) {
  var next = normalizeStatusDates(dates);
  var renamed = renameStatusDateKey(track, status);
  var steps = STATUS_DATE_STEPS[track] || [];
  if (steps.indexOf(renamed) < 0) return next;
  var iso = String(day || "").trim();
  if (!isIsoDate(iso)) return next;
  if (!next[track]) next[track] = {};
  next[track][renamed] = iso;
  return next;
}

/* Status dates are history: a page that never saw a stamp must not erase it.
   Per milestone, a missing incoming date keeps the stored one; an incoming
   date wins so a calendar backfill can stick. */
export function mergeStatusDates(storedQuotes, incomingQuotes) {
  if (!Array.isArray(incomingQuotes)) return incomingQuotes;
  var storedById = new Map();
  (storedQuotes || []).forEach(function (q) {
    if (q && typeof q.id === "string") storedById.set(q.id, q);
  });
  return incomingQuotes.map(function (q) {
    if (!q || typeof q.id !== "string") return q;
    var prior = storedById.get(q.id);
    if (!prior) return q;
    var stored = normalizeStatusDates(prior.statusDates);
    if (!Object.keys(stored).length) {
      if (q.statusDates != null) q.statusDates = normalizeStatusDates(q.statusDates);
      return q;
    }
    if (q.statusDates == null) {
      q.statusDates = stored;
      return q;
    }
    var incoming = normalizeStatusDates(q.statusDates);
    var merged = {};
    STATUS_DATE_TRACKS.forEach(function (track) {
      var a = stored[track] || {};
      var b = incoming[track] || {};
      var steps = STATUS_DATE_STEPS[track] || [];
      var both = {};
      steps.forEach(function (st) {
        if (isIsoDate(b[st])) both[st] = b[st];
        else if (isIsoDate(a[st])) both[st] = a[st];
      });
      if (Object.keys(both).length) merged[track] = both;
    });
    q.statusDates = merged;
    return q;
  });
}

/* Finished work frees capacity and counters, but the production board still
   lists it muted so a Done tick does not hide the row. */
export function productionStatusOf(quote) {
  return normalizeProductionStatus(quote && quote.productionStatus);
}

export function productionIsOpen(quote) {
  return productionStatusOf(quote) !== "Done";
}

/* How soon a latest start needs attention, in days. The shop sets this, so a
   busy week can be marked without hardcoding a number nobody remembers. A day
   count of zero turns the heads-up off and leaves only the day itself. One day
   is the default because a job due tomorrow is the case worth warning about. */
export var DEFAULT_SOON_DAYS = 1;

export var LATEST_START_TONES = { done: "done", today: "today", soon: "soon", later: "later" };

/* Which tone the latest start deserves. `daysLeft` is how many days from today
   until the last day the job can begin. */
export function latestStartTone(daysLeft, soonDays) {
  var soon = soonDays == null || soonDays === "" ? DEFAULT_SOON_DAYS : Math.max(0, Math.round(num(soonDays, DEFAULT_SOON_DAYS)));
  if (!isFinite(Number(daysLeft))) return LATEST_START_TONES.done;
  var left = Number(daysLeft);
  if (left <= 0) return LATEST_START_TONES.today;
  if (soon > 0 && left <= soon) return LATEST_START_TONES.soon;
  return LATEST_START_TONES.later;
}

/* The latest day a job can start and still ship by its delivery date. Each day
   before delivery offers its spare capacity; the job may span several of them,
   so the answer is the day the walk reaches when the need is covered.

   A walk that would have to begin before `notBefore` (today) is not a start
   date at all — the job is already late. Reporting an empty string is the
   honest answer, and it is what the Production line shows as "cannot finish in
   time". `latestDay` caps the window when the shop wants work finished ahead of
   delivery: a start date beyond it is one the schedule can no longer offer. */
export function latestStartFor(needMinutes, deliveryDate, loadByDate, perDayMinutes, notBefore, latestDay) {
  var need = nonNeg(needMinutes);
  var perDay = nonNeg(perDayMinutes);
  if (!isIsoDate(deliveryDate) || need <= 0 || perDay <= 0) return "";
  var load = loadByDate || {};
  var floorDate = isIsoDate(notBefore) ? notBefore : "";
  var remaining = need;
  var day = addDaysIso(deliveryDate, -1);
  if (isIsoDate(latestDay) && daysBetweenIso(day, latestDay) > 0) day = latestDay;
  for (var guard = 0; guard < 730 && day; guard++) {
    /* Past the floor with work still due: no day left that could hold the run. */
    if (floorDate && daysBetweenIso(floorDate, day) < 0) return "";
    var free = perDay - nonNeg(load[day]);
    if (free > 0) remaining -= free;
    if (remaining <= 0) return day;
    day = addDaysIso(day, -1);
  }
  return "";
}

/* Money still moves after a delivery: a balance can be taken at the counter, and a
   "Fully Paid" pick once left its row out. Such a write may settle the ledger of a
   completed order, but only upward — every stored row has to survive, and its
   paper, statuses and dates stay the stored copy's. */
function quotePaymentsSettle(prior, next) {
  if (!Array.isArray(prior && prior.payments) || !prior.payments.length) return false;
  if (!Array.isArray(next && next.payments)) return false;
  var ids = next.payments.map(function (row) { return row && row.id; });
  var kept = prior.payments.every(function (row) { return row && ids.indexOf(row.id) > -1; });
  if (!kept) return false;
  var paidCents = Math.round(quotePaymentsTotal(next) * 100);
  if (paidCents < Math.round(quotePaymentsTotal(prior) * 100)) return false;
  /* A closed record's ledger only grows — rows are added, never lowered — so a
     wrong extra row would be permanent. Keeping every stored row and not lowering
     the total is not enough: an added row can pass both and still overpay a closed
     order. The money must not pass the paper it settles, to the cent; a paper
     that totals nothing cannot judge. */
  var paperCents = Math.round(quoteGrandTotal(prior) * 100);
  if (paperCents > 0 && paidCents > paperCents) return false;
  return true;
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
  /* Every quote is the write's, closed ones included: the shop's owner asked for
     all statuses to be editable and accepted that totals move with them. A closed
     record the payload leaves out still stays, because a stale page is not a
     deletion, and an explicit delete is the only way that record goes. */
  (existingQuotes || []).forEach(function (prior) {
    if (!prior || typeof prior.id !== "string" || !quoteIsCompleted(prior)) return;
    if (dropped[prior.id] && !incomingById.has(prior.id)) return;
    if (!incomingById.has(prior.id)) incomingById.set(prior.id, prior);
  });
  return Array.from(incomingById.values());
}

/* The ledger as one string, in reading order, so a list that a round trip reorders
   is not a change. Amounts compare in cents; a zero row is dropped on both sides
   because `compactQuotePayments` strips it before a record is stored. */
function paymentLedgerKey(rows) {
  return compactQuotePayments(rows).map(function (row) {
    return row.id + "|" + Math.round(row.amount * 100) + "|" + row.date;
  }).sort().join("\n");
}

/* Which rule of `quotePaymentsSettle` refused a write, or "" when it did not. The
   reasons are the three walls, in the order the store judges them: a stored row
   cannot leave, the money cannot go down, and the money cannot pass the paper. */
function paymentRefusalReason(stored, sent) {
  if (!Array.isArray(sent && sent.payments)) return "rows";
  var sentIds = compactQuotePayments(sent.payments).map(function (row) { return row.id; });
  var dropped = compactQuotePayments(stored && stored.payments).some(function (row) {
    return sentIds.indexOf(row.id) < 0;
  });
  if (dropped) return "rows";
  var sentCents = Math.round(quotePaymentsTotal(sent) * 100);
  if (sentCents < Math.round(quotePaymentsTotal(stored) * 100)) return "lower";
  var paperCents = Math.round(quoteGrandTotal(stored) * 100);
  if (paperCents > 0 && sentCents > paperCents) return "paper";
  return "";
}

/* The rows a save sent that the stored copy did not keep, so the page can say so
   instead of repainting as if nothing had been typed. A closed order's ledger is
   the stored one unless the write settles it (`quotePaymentsSettle`), so a reply
   that differs from what this page sent is a refusal, and the rule that refused
   it travels out with the quote's id. */
export function refusedPaymentWrites(sentQuotes, storedQuotes) {
  var storedById = new Map();
  (Array.isArray(storedQuotes) ? storedQuotes : []).forEach(function (q) {
    if (q && typeof q.id === "string") storedById.set(q.id, q);
  });
  var out = [];
  (Array.isArray(sentQuotes) ? sentQuotes : []).forEach(function (sent) {
    if (!sent || typeof sent.id !== "string") return;
    var stored = storedById.get(sent.id);
    if (!stored || !Array.isArray(stored.payments) || !stored.payments.length) return;
    if (paymentLedgerKey(stored.payments) === paymentLedgerKey(sent.payments)) return;
    out.push({ quoteId: sent.id, reason: paymentRefusalReason(stored, sent) || "other" });
  });
  return out;
}

/* A handle on a line that survives being rebuilt: the product it names and how
   many pieces of it. Deliberately NOT the id, because the id is what changes.

   Two lines for one product are ordinary (two colours of one case), so callers
   pair duplicates by their order of appearance rather than merging them. */
function lineCostSignature(l) {
  var productId = typeof (l && l.productId) === "string" ? l.productId : "";
  if (!productId) return "";
  return productId + "|" + Math.max(0, num(l && l.qty, 0));
}

/* A recorded cost is history, and a save must not erase it.

   Every write is a full-state write, so a tab opened before a quote was saved
   with a snapshot sends that line back with no snapshot at all — indistinguishable
   from a line that never had one. The stored capture is re-imposed instead, the
   same way a completed order is.

   Between two snapshots the later `at` wins, which is what makes Recalculate
   costs work: it writes a fresh capture and that one is the truth. `at` is a
   device clock, and this trusts it the same way `savedAt` is trusted; the worst
   case is a stale capture surviving a recalc, which the line marks visibly.

   A snapshot only belongs to a line while that line still points at the same
   product. A line repointed at another product has its old capture discarded
   rather than applied to an item it does not describe.

   `costHistory` follows the same rule at the other granularity: it is a union,
   never a replacement, so a page that has been open all week cannot delete the
   captures made while it was. Both fields are handled in one pass because a line
   can have history from a Recalculate while its current capture is still the
   only snapshot — the two lists do not move together. */
export function mergeQuoteCostSnapshots(storedQuotes, incomingQuotes) {
  if (!Array.isArray(incomingQuotes)) return incomingQuotes;
  var storedById = new Map();
  (storedQuotes || []).forEach(function (q) {
    if (q && typeof q.id === "string") storedById.set(q.id, q);
  });
  /* A quote rebuilt by the client arrives with a new id but the same number, and
     the number is what the shop and the buyer both mean by "this order". Falling
     back to it is what stops a rebuilt record from silently losing its costs.
     The id is still preferred, because two records can legitimately share a
     number and only the id says which one this is. */
  var storedByNumber = new Map();
  (storedQuotes || []).forEach(function (q) {
    var n = q && typeof q.number === "string" ? q.number.trim() : "";
    if (n && !storedByNumber.has(n)) storedByNumber.set(n, q);
  });
  return incomingQuotes.map(function (q) {
    if (!q || typeof q.id !== "string") return q;
    var prior = storedById.get(q.id);
    if (!prior) {
      var number = typeof q.number === "string" ? q.number.trim() : "";
      if (number) prior = storedByNumber.get(number) || null;
    }
    if (!prior || !Array.isArray(prior.lines) || !Array.isArray(q.lines)) return q;
    var priorLines = new Map();
    prior.lines.forEach(function (l) {
      if (l && typeof l.id === "string") priorLines.set(l.id, l);
    });
    /* The same fallback one level down. A rebuilt line has a new id but the same
       product, quantity, and position on the order. Position matters: two lines
       for one product are common (two colours of one case), so the signature is
       product + quantity + the product's slot in this quote, which survives a
       rebuild and still tells those two apart. */
    var priorBySig = new Map();
    var sigCount = {};
    prior.lines.forEach(function (l) {
      var sig = lineCostSignature(l);
      if (!sig) return;
      var n = sigCount[sig] || 0;
      sigCount[sig] = n + 1;
      priorBySig.set(sig + "#" + n, l);
    });
    var seenSig = {};
    var changed = false;
    var lines = q.lines.map(function (l) {
      if (!l || typeof l.id !== "string") return l;
      var before = priorLines.get(l.id);
      if (!before) {
        var sig = lineCostSignature(l);
        if (sig) {
          var k = seenSig[sig] || 0;
          seenSig[sig] = k + 1;
          before = priorBySig.get(sig + "#" + k) || null;
        }
      }
      if (!before) return l;
      var productId = typeof l.productId === "string" ? l.productId : "";
      /* A line that now points somewhere else keeps neither list: both describe
         the product it no longer names. */
      if (!productId) return l;
      var next = l;
      var snapshot = l.costSnapshot;
      var beforeSnap = before.costSnapshot;
      if (beforeSnap && typeof beforeSnap === "object" && beforeSnap.productId === productId) {
        /* The incoming capture stands only when it describes this line's product
           and was taken no earlier than the stored one. Anything else — absent,
           for another product, undated, or older — loses to the stored capture. */
        var incomingAt = snapshot && typeof snapshot === "object" && snapshot.productId === productId
          ? Date.parse(String(snapshot.at || ""))
          : NaN;
        var storedAt = Date.parse(String(beforeSnap.at || ""));
        if (!isFinite(incomingAt) || (isFinite(storedAt) && incomingAt < storedAt)) {
          changed = true;
          next = Object.assign({}, next, { costSnapshot: beforeSnap });
        }
      }
      /* History only ever grows. Kept even when this line has no current capture,
         so a Recalculated order whose snapshot a stale page dropped does not also
         lose the trail of what it used to cost. */
      var mergedHistory = mergeCostHistory(
        costHistoryFor(Object.assign({}, before, { productId: productId })),
        costHistoryFor(Object.assign({}, l, { productId: productId })),
      );
      if (mergedHistory.length) {
        var wasHistory = Array.isArray(next.costHistory) ? next.costHistory : [];
        if (wasHistory.length !== mergedHistory.length || JSON.stringify(wasHistory) !== JSON.stringify(mergedHistory)) {
          changed = true;
          next = Object.assign({}, next, { costHistory: mergedHistory });
        }
      }
      return next;
    });
    return changed ? Object.assign({}, q, { lines: lines }) : q;
  });
}

/* Tombstones only ever grow. A union, never a replacement: a page that has not
   seen a deletion still sends its own shorter list, and honouring that would drop
   the tombstone and let the deleted product back in on the following save. */
export function mergeTombstones(stored, incoming) {
  var seen = {};
  var out = [];
  function add(list) {
    (list || []).forEach(function (id) {
      if (typeof id !== "string" || !id || seen[id]) return;
      seen[id] = true;
      out.push(id);
    });
  }
  add(stored);
  add(incoming);
  return out;
}

/* Products follow the same rule as quotes: a write may not erase one it simply
   does not know about, and it may not bring back one that was deleted.

   A product can be missing from a save for two very different reasons, and the
   payload looks identical in both. Either the person pressed Delete while this
   page had the product, or this page was loaded before the product existed and
   has simply never heard of it. Treating both as "delete" is what let a stale
   tab wipe a product added on another device. So a product missing from the
   incoming list is re-imposed unless the write names it in deletedIds, exactly
   as a completed order is.

   The reverse case needs `tombstones`. A page loaded before a delete still has
   the product in its own list and sends it back with no intention of undoing
   anything; from here that is indistinguishable from a product that was never
   deleted. The permanent record is what tells them apart: an id in `tombstones`
   is refused however it arrives, so a stale save cannot undo a delete.

   The order is kept from the incoming list, with anything re-imposed appended,
   so a save still controls the order it shows. */
/* One category label per product: trimmed, inner runs collapsed to one space,
   capped so a pasted paragraph cannot become a filter chip. Empty means "not
   filed", which is not a category of its own. The label is kept as typed: two
   spellings are two categories, and only the shop can decide they are one. */
export function normalizeCategory(value) {
  var text = String(value == null ? "" : value).replace(/\s+/g, " ").trim();
  return text.length > 40 ? text.slice(0, 40).trim() : text;
}

/* A category owns an id, so renaming one never touches the products filed under
   it, and a product's filing is one id rather than a copy of the name. */
export function newCategoryId() {
  var bytes = new Uint8Array(4);
  globalThis.crypto.getRandomValues(bytes);
  var hex = "";
  for (var i = 0; i < bytes.length; i++) hex += ("0" + bytes[i].toString(16)).slice(-2);
  return "cat" + hex;
}

/* The only shapes a stored `categoryId` may take: a minted id, or none at all.
   Kept beside the mint so the writer and the validator cannot drift apart. */
export function isCategoryId(value) {
  return /^cat[0-9a-f]{8}$/.test(String(value == null ? "" : value).trim());
}

/* The shop's own list, in the order the shop arranged it: one row per id, one row
   per label whatever its case, and a nameless row is not a category. The row
   stored first keeps its spelling; nothing is remapped, so a product filed under
   a dropped row's id reads as unfiled, like any id the list no longer holds. */
export function normalizeCategories(list) {
  var seenId = {};
  var seenName = {};
  var out = [];
  (Array.isArray(list) ? list : []).forEach(function (item) {
    var id = String(item && item.id != null ? item.id : "").trim();
    var name = normalizeCategory(item && item.name);
    if (!isCategoryId(id) || !name || seenId[id]) return;
    seenId[id] = true;
    var key = name.toLowerCase();
    if (seenName[key]) return;
    seenName[key] = true;
    out.push({ id: id, name: name });
  });
  return out;
}

/* Whether the list holds this id. Filing a product and writing the list ask the
   same question, so they ask it here instead of filtering the list themselves. */
export function hasCategory(list, id) {
  var wanted = String(id == null ? "" : id).trim();
  if (!wanted) return false;
  return normalizeCategories(list).some(function (c) { return c.id === wanted; });
}

/* A list this write sends wins outright, so removing a category sticks. A page
   built before the list existed sends no key at all, and the stored list
   survives rather than being erased by that save. */
export function mergeCategories(stored, incoming) {
  return Array.isArray(incoming) ? normalizeCategories(incoming) : normalizeCategories(stored);
}

/* ---------------- invoices (issued bills) ----------------

   `state.invoices` holds the bills the shop has handed to a buyer. A bill is
   written once and never edited: `invoiceFromQuote` freezes the numbers and the
   buyer details it was issued with, so a later edit to the quote (a price, a
   colour, a payment) cannot change what the buyer was given. There is no edit
   path and no delete path; the row is a record.

   Merging is a union by id, and an id both sides hold keeps the stored copy.
   That is the same "a bill does not change" rule reaching across devices: a
   stale page can add a bill, never rewrite one. Numbers run `INV00001` upward
   and are minted from the list the page holds, so two devices can mint the same
   number; the one that arrives second takes the next free number instead of
   sharing it. */
var INVOICE_PREFIX = "INV";
var INVOICE_DIGITS = 5;

function invoiceCents(value) {
  var n = Number(value);
  return isFinite(n) ? Math.round(n * 100) : 0;
}

function invoiceText(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function invoiceDay(value) {
  var text = String(value || "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "";
}

/* `INV00007` for 7. Anything below 1 is 1, so a caller cannot mint `INV00000`. */
/* The series format and its reader are internals: `nextInvoiceNumber` is the one
   caller outside this file, so these two names stay out of the page's scope. */
function invoiceNumberFor(seq) {
  var n = Math.floor(Number(seq));
  if (!isFinite(n) || n < 1) n = 1;
  var text = String(n);
  while (text.length < INVOICE_DIGITS) text = "0" + text;
  return INVOICE_PREFIX + text;
}

/* The sequence a number carries, or 0 when the text is not an invoice number. */
function invoiceNumberSeq(number) {
  var m = new RegExp("^" + INVOICE_PREFIX + "(\\d+)$").exec(String(number || "").trim());
  return m ? parseInt(m[1], 10) : 0;
}

export function nextInvoiceNumber(invoices) {
  var max = 0;
  (Array.isArray(invoices) ? invoices : []).forEach(function (inv) {
    var seq = invoiceNumberSeq(inv && inv.number);
    if (seq > max) max = seq;
  });
  return invoiceNumberFor(max + 1);
}

/* ---------------- voided bills ----------------

   `state.voidedInvoices` marks a bill as cancelled: `[{ id, at, reason }]`, where
   `id` is the invoice id, `at` the day it was voided and `reason` a short optional
   word from the shop ("buyer cancelled", "pricing mistake"). The bill record itself is never
   touched — its stored copy still wins every collision — because an issued bill
   must not change after the buyer holds it. That is also why a void is this list
   and not a field on the bill: the merge would drop the field.

   There is no delete path and no un-void. A voided bill no longer bills its quote:
   the picker offers that quote again and the replacement takes the next number.
   Numbers are never reused — a void does not free one. */
/* The one place a bill id and a reason are sized: an id is minted, a reason is a
   short word from the shop. Every reader below goes through this. */
const VOID_ID_MAX = 80;
const VOID_REASON_MAX = 80;

/* One entry, rebuilt from a fixed shape; null when it has no id. */
function voidEntry(raw) {
  if (!raw || typeof raw !== "object") return null;
  var id = invoiceText(raw.id, VOID_ID_MAX);
  if (!id) return null;
  return { id: id, at: invoiceDay(raw.at), reason: invoiceText(raw.reason, VOID_REASON_MAX) };
}

export function normalizeVoidedInvoices(raw) {
  var out = [];
  var seen = {};
  (Array.isArray(raw) ? raw : []).forEach(function (row) {
    var entry = voidEntry(row);
    if (!entry || seen[entry.id]) return;
    seen[entry.id] = true;
    out.push(entry);
  });
  return out;
}

/* Stored first, then incoming, through the same reader: a union by id where the
   first entry wins is exactly "the stored entry wins". */
export function mergeVoidedInvoices(stored, incoming) {
  return normalizeVoidedInvoices(
    (Array.isArray(stored) ? stored : []).concat(Array.isArray(incoming) ? incoming : []),
  );
}

/* The void entry for one bill, or null while the bill is live. One reader, so the
   day and the reason cannot disagree about whether a bill was cancelled. */
export function voidedInvoiceOf(voided, invoiceId) {
  var id = invoiceText(invoiceId, VOID_ID_MAX);
  if (!id) return null;
  var list = Array.isArray(voided) ? voided : [];
  for (var i = 0; i < list.length; i++) {
    var entry = voidEntry(list[i]);
    if (entry && entry.id === id) return entry;
  }
  return null;
}

/* The live bill for one quote, or null when none bills it. A voided bill is
   history, so it does not answer: the quote is billable again, and its
   replacement carries the next number. Only the three fields a caller acts on
   come back, so a caller cannot edit a stored bill through this lookup. */
export function liveInvoiceForQuote(invoices, quoteId, voided) {
  var wanted = invoiceText(quoteId, 80);
  if (!wanted) return null;
  var list = Array.isArray(invoices) ? invoices : [];
  for (var i = 0; i < list.length; i++) {
    var inv = list[i];
    if (!inv || invoiceText(inv.quoteId, 80) !== wanted) continue;
    if (voidedInvoiceOf(voided, inv.id)) continue;
    return { id: invoiceText(inv.id, 80), number: invoiceText(inv.number, 40), quoteId: wanted };
  }
  return null;
}

/* The live bill's number for one quote, or "" when none bills it. */
export function invoiceNumberForQuote(invoices, quoteId, voided) {
  var live = liveInvoiceForQuote(invoices, quoteId, voided);
  return live ? live.number : "";
}

/* The word a bill carries when a send voids it. One constant, so the page, the
   pins and a later reader of the void list cannot disagree about it. */
export var SENT_BILL_VOID_REASON = "Invoice update";

/* What the move to Quote Sent does to the bill book. The paper that just went out
   is what the buyer pays against, so it needs a bill. A bill already live for
   that quote was frozen from an older paper, and an issued bill never changes,
   so it is voided (reason `SENT_BILL_VOID_REASON`) and the send issues the next
   one. A test quote is never money, a quote with no lines bills nothing, and a
   quote that is not sent asks for nothing: each of those answers `skip`. */
export function sentBillPlan(quote, invoices, voided) {
  var q = quote || {};
  if (q.isTest === true) return { action: "skip", reason: "test-quote", voidId: "", voidNumber: "" };
  if (!invoiceText(q.id, 80)) return { action: "skip", reason: "no-quote", voidId: "", voidNumber: "" };
  if (String(q.orderStatus || "") !== "Quote Sent") {
    return { action: "skip", reason: "not-sent", voidId: "", voidNumber: "" };
  }
  if (!(Array.isArray(q.lines) && q.lines.length)) {
    return { action: "skip", reason: "no-lines", voidId: "", voidNumber: "" };
  }
  var live = liveInvoiceForQuote(invoices, q.id, voided);
  if (live) return { action: "replace", reason: "live-bill", voidId: live.id, voidNumber: live.number };
  return { action: "issue", reason: "no-bill", voidId: "", voidNumber: "" };
}

function invoiceAmountRows(raw, labelKey) {
  var out = [];
  (Array.isArray(raw) ? raw : []).forEach(function (row) {
    if (!row || typeof row !== "object") return;
    var label = invoiceText(row[labelKey], 300);
    if (!label) return;
    out.push({ [labelKey]: label, amount: invoiceCents(row.amount) / 100 });
  });
  return out;
}

/* A stored bill, rebuilt from a fixed shape so a damaged entry is dropped rather
   than trusted. Amounts are kept in cents so a total cannot drift by rounding. */
export function normalizeInvoices(raw) {
  var out = [];
  var seen = {};
  (Array.isArray(raw) ? raw : []).forEach(function (row) {
    if (!row || typeof row !== "object") return;
    var id = invoiceText(row.id, 80);
    if (!id || seen[id]) return;
    seen[id] = true;
    var lines = [];
    (Array.isArray(row.lines) ? row.lines : []).forEach(function (l) {
      if (!l || typeof l !== "object") return;
      var title = invoiceText(l.title, 300);
      if (!title) return;
      var qty = Math.floor(Number(l.qty));
      lines.push({
        title: title,
        qty: isFinite(qty) && qty > 0 ? qty : 1,
        amount: invoiceCents(l.amount) / 100,
      });
    });
    out.push({
      id: id,
      number: invoiceText(row.number, 40),
      quoteId: invoiceText(row.quoteId, 80),
      quoteNumber: invoiceText(row.quoteNumber, 40),
      issuedAt: invoiceDay(row.issuedAt),
      buyer: invoiceText(row.buyer, 200),
      contact: invoiceText(row.contact, 80),
      address: invoiceText(row.address, 400),
      deliveryMode: invoiceText(row.deliveryMode, 80),
      lines: lines,
      specials: invoiceAmountRows(row.specials, "note"),
      fees: invoiceAmountRows(row.fees, "label"),
      goods: invoiceCents(row.goods) / 100,
      total: invoiceCents(row.total) / 100,
      paid: invoiceCents(row.paid) / 100,
    });
  });
  return out;
}

/* Union by id. What is stored is the bill that was issued, so a copy the same
   write carries for that id is ignored; only a bill nobody holds is added. */
export function mergeInvoices(stored, incoming) {
  var merged = normalizeInvoices(stored);
  var byId = {};
  var taken = {};
  merged.forEach(function (inv) {
    byId[inv.id] = true;
    if (inv.number) taken[inv.number] = true;
  });
  normalizeInvoices(incoming).forEach(function (inv) {
    if (byId[inv.id]) return;
    var row = inv;
    if (row.number && taken[row.number]) {
      row = Object.assign({}, inv, { number: nextInvoiceNumber(merged) });
    }
    byId[row.id] = true;
    if (row.number) taken[row.number] = true;
    merged.push(row);
  });
  return merged;
}

/* The quote a write would bill twice, or "". Two devices can bill one quote at
   the same moment: each mints its own bill, and a union would keep both, so the
   buyer would hold two papers for one order. The twins come from
   `twinInvoiceIds`, so the server's refusal and the losing page's retry drop are
   one rule; this adds only the quote the refusal's message is about. */
export function duplicateLiveBill(stored, incoming, voided) {
  var twins = twinInvoiceIds(stored, incoming, voided);
  if (!twins.length) return "";
  var rows = normalizeInvoices(incoming);
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].id === twins[0]) return rows[i].quoteId;
  }
  return "";
}

/* The bills a retry must drop: this page's bill for a quote the stored list
   already bills live. Sending it would be refused a second time, so the page
   adopts the stored bill. A void frees its quote, so a replacement is not one. */
export function twinInvoiceIds(stored, incoming, voided) {
  var held = {};
  var live = {};
  normalizeInvoices(stored).forEach(function (inv) {
    held[inv.id] = true;
    if (inv.quoteId && !voidedInvoiceOf(voided, inv.id)) live[inv.quoteId] = true;
  });
  var out = [];
  normalizeInvoices(incoming).forEach(function (inv) {
    if (!inv.quoteId || held[inv.id]) return;
    if (!live[inv.quoteId] || out.indexOf(inv.id) >= 0) return;
    out.push(inv.id);
  });
  return out;
}

/* What the Issue press says once the book settles. `attempt` is what the press
   wrote ({ kind, text, number, id, quoteId }); `rows` are the bills the panel
   reads, each with `quoteId` and `voided`. A bill another device issued first is
   dropped by the retry, so the note names the bill the book holds, not one this
   page never issued. With no row behind it the note is withdrawn: the write was
   rolled back and "issued" would be a lie. */
export function invoiceIssueNote(attempt, rows) {
  if (!attempt || typeof attempt !== "object") return null;
  var list = Array.isArray(rows) ? rows : [];
  if (attempt.kind === "bad") return { kind: "bad", text: String(attempt.text || ""), number: "" };
  var own = attempt.id
    ? list.filter(function (row) { return row && row.id === attempt.id; })[0]
    : null;
  if (own) {
    var mine = invoiceText(own.number, 40);
    return { kind: "ok", text: "Invoice " + mine + " issued.", number: mine };
  }
  if (attempt.id) {
    var adopted = attempt.quoteId
      ? list.filter(function (row) { return row && row.quoteId === attempt.quoteId && !row.voided; })[0]
      : null;
    var number = adopted ? invoiceText(adopted.number, 40) : "";
    if (!number) return null;
    return {
      kind: "ok",
      text: "Invoice " + number + " was already issued on another device. This page adopted that bill.",
      number: number,
    };
  }
  /* A void's note names a row that is still on record. */
  var named = attempt.number
    ? list.filter(function (row) { return row && row.number === attempt.number; })[0]
    : null;
  return named ? { kind: "ok", text: String(attempt.text || ""), number: attempt.number } : null;
}

/* One bill, frozen from the quote it is issued against. `titles` are the line
   labels the caller reads from the catalog at this moment (the paper already
   names a line that way), so the bill keeps the product name it was sold under.
   The caller mints the id and the number. */
export function invoiceFromQuote(quote, opts) {
  var q = quote || {};
  var o = opts || {};
  var titles = Array.isArray(o.titles) ? o.titles : [];
  var lines = [];
  (Array.isArray(q.lines) ? q.lines : []).forEach(function (l, index) {
    if (!l || typeof l !== "object") return;
    var title = invoiceText(titles[index], 300) || invoiceText(l.name, 300) || "Item";
    var qty = Math.floor(Number(l.qty));
    lines.push({
      title: title,
      qty: isFinite(qty) && qty > 0 ? qty : 1,
      amount: quoteLineTotal(l),
    });
  });
  var specials = [];
  quoteChargeLines(q).forEach(function (group) {
    (group.items || []).forEach(function (item) {
      specials.push({ note: String(item.note || "").trim() || "Special request", amount: nonNeg(item.amount) });
    });
  });
  var fees = [];
  quoteFeeLines(q).forEach(function (group) {
    (group.items || []).forEach(function (item) {
      fees.push({ label: String(item.label || "Fee"), amount: nonNeg(item.amount) });
    });
  });
  var paid = 0;
  (Array.isArray(q.payments) ? q.payments : []).forEach(function (row) {
    paid += nonNeg(row && row.amount);
  });
  return {
    id: invoiceText(o.id, 80),
    number: invoiceText(o.number, 40),
    quoteId: invoiceText(q.id, 80),
    quoteNumber: invoiceText(o.quoteNumber, 40),
    issuedAt: invoiceDay(o.issuedAt),
    buyer: invoiceText(q.buyer, 200),
    contact: invoiceText(q.contact, 80),
    address: invoiceText(q.address, 400),
    deliveryMode: invoiceText(q.deliveryMode, 80),
    lines: lines,
    specials: specials,
    fees: fees,
    goods: quoteDownPaymentBase(q),
    total: quoteGrandTotal(q),
    paid: paid,
  };
}

/* ---------------- inventory (weight on hand) ----------------

   `state.inventory` is a ledger: signed integer-gram movements plus the skip
   entries for pieces that could not be deducted, and one shop-wide low-weight
   threshold. Nothing stores a balance, so merging is a union and two devices that
   each append never overwrite each other's arithmetic. The rules that read it
   (tracked rows, consume, reverse) live in lib/domain-inventory.mjs; this is only
   the shape and how it survives a write. Spec: docs/superpowers/specs/2026-12-06-inventory-design.md. */
export var DEFAULT_WARN_GRAMS = 250;

var INVENTORY_KINDS = ["receive", "adjust", "consume", "reverse"];
var INVENTORY_ROLES = ["kmlabs", "eddyb"];
/* A movement's id carries the print key, which carries print text, so ids are long.
   These caps only stop a malformed or hostile payload; no real id comes near them. */
var INVENTORY_ID_MAX = 1000;
var INVENTORY_KEY_MAX = 800;
var INVENTORY_NAME_MAX = 300;

function inventoryText(value, max) {
  return typeof value === "string" ? value.slice(0, max) : "";
}

function isWarnGrams(value) {
  return typeof value === "number" && isFinite(value) && Math.floor(value) === value && value >= 1;
}

/* One movement, or null when it cannot be trusted. A consume or reverse that does
   not name its quote and print key cannot be counted against anything, so it is
   dropped rather than kept as a deduction nothing can ever reverse. */
function normalizeInventoryMovement(raw) {
  if (!raw || typeof raw !== "object") return null;
  var id = inventoryText(raw.id, INVENTORY_ID_MAX);
  var materialId = inventoryText(raw.materialId, INVENTORY_NAME_MAX);
  var colorId = inventoryText(raw.colorId, INVENTORY_NAME_MAX);
  var kind = INVENTORY_KINDS.indexOf(raw.kind) >= 0 ? raw.kind : "";
  var delta = raw.deltaGrams;
  if (!id || !materialId || !colorId || !kind) return null;
  if (typeof delta !== "number" || !isFinite(delta) || Math.floor(delta) !== delta) return null;
  var quoteId = inventoryText(raw.quoteId, INVENTORY_NAME_MAX);
  var printKey = inventoryText(raw.printKey, INVENTORY_KEY_MAX);
  if ((kind === "consume" || kind === "reverse") && (!quoteId || !printKey)) return null;
  var out = {
    id: id,
    materialId: materialId,
    colorId: colorId,
    materialName: inventoryText(raw.materialName, INVENTORY_NAME_MAX),
    colorName: inventoryText(raw.colorName, INVENTORY_NAME_MAX),
    hex: inventoryText(raw.hex, 9),
    deltaGrams: delta,
    kind: kind
  };
  if (quoteId) out.quoteId = quoteId;
  if (printKey) out.printKey = printKey;
  var label = inventoryText(raw.label, INVENTORY_NAME_MAX);
  if (label) out.label = label;
  out.role = INVENTORY_ROLES.indexOf(raw.role) >= 0 ? raw.role : "";
  out.at = inventoryText(raw.at, 40);
  return out;
}

function normalizeInventoryMovements(list) {
  var seen = {};
  var out = [];
  (Array.isArray(list) ? list : []).forEach(function (raw) {
    var m = normalizeInventoryMovement(raw);
    if (!m || seen[m.id]) return;
    seen[m.id] = true;
    out.push(m);
  });
  return out;
}

function normalizeInventorySkipped(list) {
  var seen = {};
  var out = [];
  (Array.isArray(list) ? list : []).forEach(function (s) {
    if (typeof s !== "string" || s.length > INVENTORY_ID_MAX || seen[s]) return;
    if (!/^(?:skip|unskip):.+:\d+$/.test(s)) return;
    seen[s] = true;
    out.push(s);
  });
  return out;
}

/* A state built before Inventory has no key at all; that is a normal upgrade and
   reads as an empty ledger at the default threshold. A threshold that is not a
   whole number of at least 1 falls back to the default rather than being trusted. */
export function normalizeInventory(raw) {
  var src = raw && typeof raw === "object" ? raw : {};
  return {
    warnGrams: isWarnGrams(src.warnGrams) ? src.warnGrams : DEFAULT_WARN_GRAMS,
    movements: normalizeInventoryMovements(src.movements),
    skipped: normalizeInventorySkipped(src.skipped)
  };
}

/* Movements and skip entries only ever grow: the union by id (by string for the
   skips), stored first, so a page that is behind can never erase one another page
   wrote. A movement present on both sides keeps the stored copy. The threshold is
   the one last-write-wins scalar: a valid number in this write replaces it, and a
   payload that omits the key or the whole object keeps the stored value. */
export function mergeInventory(stored, incoming) {
  var base = normalizeInventory(stored);
  if (!incoming || typeof incoming !== "object") return base;
  var next = normalizeInventory(incoming);
  var haveMove = {};
  base.movements.forEach(function (m) { haveMove[m.id] = true; });
  var haveSkip = {};
  base.skipped.forEach(function (s) { haveSkip[s] = true; });
  return {
    warnGrams: isWarnGrams(incoming.warnGrams) ? incoming.warnGrams : base.warnGrams,
    movements: base.movements.concat(next.movements.filter(function (m) { return !haveMove[m.id]; })),
    skipped: base.skipped.concat(next.skipped.filter(function (s) { return !haveSkip[s]; }))
  };
}

function storedMovementIds(adopted) {
  var ids = {};
  normalizeInventory(adopted).movements.forEach(function (m) { ids[m.id] = true; });
  return ids;
}

function storedSkipSet(adopted) {
  var set = {};
  normalizeInventory(adopted).skipped.forEach(function (s) { set[s] = true; });
  return set;
}

/* "skip:{quoteId}:{printKey}:{n}" read back to its print key. The index is the
   last thing appended, so the remainder after the quote's prefix loses exactly
   one segment — a key that itself ends in ":0" keeps it. */
function skipKeyOf(entry, verb, quoteId) {
  var prefix = verb + ":" + quoteId + ":";
  if (entry.indexOf(prefix) !== 0) return null;
  return entry.slice(prefix.length).replace(/:[0-9]+$/, "");
}

/* The print keys this page has unticked and the server has not heard about: a
   reverse movement the stored ledger does not already hold. The 409 retry reads
   these as the ticks this write means to remove (`keepUnreversedTicks`). */
export function unsentReverseKeys(mine, adopted) {
  var stored = storedMovementIds(adopted);
  var keys = {};
  normalizeInventory(mine).movements.forEach(function (m) {
    if (m.kind !== "reverse" || !m.quoteId || stored[m.id]) return;
    (keys[m.quoteId] || (keys[m.quoteId] = {}))[m.printKey] = true;
  });
  return keys;
}

/* The 409 retry. The page re-reads the server's state and puts its own unsent work
   back; `adopted` is that server copy. Two kinds of this page's movements always go
   back:
   - Receive and Adjust. They are the owner's own stock-taking, they have no quote
     tick riding with them, and losing one silently loses a weighing.
   - Anything that belongs to a quote this page puts back itself (`readdedQuoteIds`,
     quotes the server has never seen). Their ticks survive the retry, so their
     deductions must too, or the order would read as made with no weight taken.
   Everything else is a quote tick, and goes back only when the record this write
   sends agrees with it (`tickedByQuote`): a tick and its consume are one act, so a
   record that claims the piece is made carries the weight it took, and an untick's
   reverse — a reverse the stored ledger does not hold, the reply being unable to
   describe a click this page made — rides only while the record no longer shows
   that key ticked. A reverse the store already has is an earlier untick, and
   re-sending it would say nothing new. Otherwise the two would say different things
   about the same piece, which is why the reverse whose record kept the tick is
   dropped (and reported in `lost`) rather than sent.
   The skip entries pair the same way: a `skip` rides with a tick the record still
   shows, and an `unskip` rides only with the skip it undoes — carried alone it would
   cancel the next tick's skip on the active rule.
   Union by id makes re-sending harmless.
   Returns `{ inventory, lost }`. `lost` is the clicks the record won against — a
   consume whose tick the record does not show, a reverse whose tick it still shows —
   which are dropped from the inventory as before; the caller reports them, so a
   conflicted retry does not repaint the click away in silence. */
export function carryUnsentInventory(mine, adopted, readdedQuoteIds, tickedByQuote) {
  if (!mine || typeof mine !== "object") return { inventory: adopted, lost: [] };
  var own = normalizeInventory(mine);
  var stored = storedMovementIds(adopted);
  var storedSkips = storedSkipSet(adopted);
  var ids = Array.isArray(readdedQuoteIds) ? readdedQuoteIds : [];
  /* Every quote the retry sends, keyed to the print keys its record shows ticked. */
  var records = tickedByQuote || {};
  var recordIds = Object.keys(records);
  function tickedOn(quoteId, key) {
    return (records[quoteId] || {})[key] === true;
  }
  function entryOf(entry) {
    for (var i = 0; i < recordIds.length; i++) {
      var quoteId = recordIds[i];
      var key = skipKeyOf(entry, "skip", quoteId);
      if (key !== null) return { quoteId: quoteId, key: key, verb: "skip" };
      key = skipKeyOf(entry, "unskip", quoteId);
      if (key !== null) return { quoteId: quoteId, key: key, verb: "unskip" };
    }
    return null;
  }
  var movements = [];
  var lost = [];
  own.movements.forEach(function (m) {
    if (m.kind === "receive" || m.kind === "adjust") { movements.push(m); return; }
    if (ids.indexOf(m.quoteId) >= 0) { movements.push(m); return; }
    if (stored[m.id]) return;
    if (m.kind === "reverse") {
      if (!tickedOn(m.quoteId, m.printKey)) { movements.push(m); return; }
      lost.push({ quoteId: m.quoteId, printKey: m.printKey, verb: "untick" });
      return;
    }
    if (m.kind !== "consume") return;
    if (tickedOn(m.quoteId, m.printKey)) { movements.push(m); return; }
    lost.push({ quoteId: m.quoteId, printKey: m.printKey, verb: "tick" });
  });
  /* Resolved in two passes so an unskip does not depend on coming after the skip
     it undoes in the list. */
  var keptSkips = {};
  own.skipped.forEach(function (s) {
    var entry = entryOf(s);
    if (!entry || entry.verb !== "skip") return;
    if (ids.indexOf(entry.quoteId) >= 0 || storedSkips[s]) return;
    if (tickedOn(entry.quoteId, entry.key)) keptSkips[s] = true;
  });
  var skipped = own.skipped.filter(function (s) {
    if (storedSkips[s]) return false;
    var entry = entryOf(s);
    /* A quote this page re-adds keeps its whole ledger: nothing the server holds
       can contradict a record it has never seen. */
    if (entry && ids.indexOf(entry.quoteId) >= 0) return true;
    if (keptSkips[s] === true) return true;
    if (!entry || entry.verb !== "unskip") return false;
    var undo = "skip:" + s.slice("unskip:".length);
    return keptSkips[undo] === true || storedSkips[undo] === true;
  });
  return {
    inventory: !movements.length && !skipped.length
      ? adopted
      : mergeInventory(adopted, { movements: movements, skipped: skipped }),
    lost: lost
  };
}

/* One label is one category, so a name the list already holds in another case is
   refused rather than stored as a chip of its own. Returns null when nothing was
   added, which the bridge reports as `false` so the draft stays in the box. */
export function addCategory(list, name) {
  var label = normalizeCategory(name);
  if (!label) return null;
  var words = normalizeCategories(list);
  var key = label.toLowerCase();
  if (words.some(function (c) { return c.name.toLowerCase() === key; })) return null;
  return words.concat([{ id: newCategoryId(), name: label }]);
}

/* A rename changes the label only. The id carries the filing, so every product
   filed under it stays filed without a second write. A name another category
   already holds (in any case) is refused: one label, one chip. */
export function renameCategory(list, id, name) {
  var label = normalizeCategory(name);
  if (!label) return null;
  var words = normalizeCategories(list);
  var target = words.filter(function (c) { return c.id === id; })[0];
  if (!target) return null;
  /* The panel renames on blur, so clicking out of the box must not cost a
     full-state write: only a label that differs is a rename. */
  if (target.name === label) return null;
  var key = label.toLowerCase();
  if (words.some(function (c) { return c.id !== id && c.name.toLowerCase() === key; })) return null;
  return words.map(function (c) {
    return c.id === id ? { id: c.id, name: label } : c;
  });
}

/* Deleting a category unfiles its products in the same step — an id no chip can
   show would otherwise stay on the product forever. Takes data and returns data:
   `{ categories, products }`, with the products handed in left untouched, so a
   caller holding that array cannot be surprised by a write it did not assign.
   Returns null for an id the list does not hold, so a stale click writes nothing. */
export function removeCategory(list, id, products) {
  var words = normalizeCategories(list);
  /* Ids are unique after `normalizeCategories`, so an unchanged length is the
     whole test for "no such row" and the filter below is the only pass. */
  var kept = words.filter(function (c) { return c.id !== id; });
  if (kept.length === words.length) return null;
  return {
    categories: kept,
    products: (Array.isArray(products) ? products : []).map(function (p) {
      return p && p.categoryId === id ? Object.assign({}, p, { categoryId: "" }) : p;
    }),
  };
}

/* The overview above the Products list: one chip per listed category, including
   one with nothing filed under it, counted from every product rather than from
   whatever the list is filtered to, so a count does not change when its own chip
   is picked. An id the list no longer holds reads as unfiled. */
export function categoryChips(categories, products) {
  var list = normalizeCategories(categories);
  var counts = {};
  list.forEach(function (cat) { counts[cat.id] = 0; });
  (Array.isArray(products) ? products : []).forEach(function (p) {
    var id = String(p && p.categoryId != null ? p.categoryId : "").trim();
    if (Object.prototype.hasOwnProperty.call(counts, id)) counts[id] += 1;
  });
  return list.map(function (cat) {
    return { id: cat.id, name: cat.name, count: counts[cat.id] };
  });
}

export function mergeProducts(existingProducts, incomingProducts, deletedIds, tombstones) {
  var refused = {};
  (tombstones || []).forEach(function (id) {
    if (typeof id === "string" && id) refused[id] = true;
  });
  /* An id deleted by this very request is refused immediately, before the
     tombstone is stored, so the reply never shows it coming back. */
  (deletedIds || []).forEach(function (id) {
    if (typeof id === "string" && id) refused[id] = true;
  });

  var incoming = Array.isArray(incomingProducts) ? incomingProducts : [];
  var have = {};
  var kept = [];
  incoming.forEach(function (p) {
    if (!p || typeof p.id !== "string" || !p.id) {
      /* A row with no id cannot be matched against a tombstone. It is kept as
         sent: refusing it would drop data for no gain, and the caller validates
         the shape separately. */
      kept.push(p);
      return;
    }
    if (refused[p.id]) return;
    have[p.id] = true;
    kept.push(p);
  });
  (existingProducts || []).forEach(function (prior) {
    if (!prior || typeof prior.id !== "string" || !prior.id) return;
    if (have[prior.id]) return;
    /* Deleted, either now or in the past: not a product that is merely unknown
       to this page. */
    if (refused[prior.id]) return;
    kept.push(prior);
  });
  return kept;
}
