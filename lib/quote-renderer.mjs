/**
 * Buyer-image dual paint: HTML preview string + canvas PNG.
 * Export surface locked: createQuoteRenderer only (prebuild auto-imports every export).
 */
import { esc, money, nf } from "./dom.mjs";
import {
  num,
  lineProductLabel,
  lineDiscountMode,
  lineDiscountScope,
  clampLineDiscount,
  clampLineDiscountAmount,
  discountedUnitPrice,
  quoteLineTotal,
  quoteGrandTotal,
  quoteChargeLines,
  quoteFeeLines,
  quotePaymentSummary,
  quoteDownPaymentBase,
  quoteFeesTotal,
  compactQuotePayments,
  colorwayColorText,
  liveColorRecord,
} from "./shop-model.mjs";
import { colorwaySetsFor } from "./domain-colorways.mjs";
import { tightUnits } from "./display-format.mjs";

export function createQuoteRenderer(deps) {
  deps = deps || {};
  /* The live library, so the paper prints the colour's current name and hex.
     A caller that has no library passes nothing, and the stored copy prints. */
  function findFilament(id) {
    return typeof deps.findFilament === "function" ? deps.findFilament(id) : null;
  }
  function lineColorParts(l) { return deps.lineColorParts(l); }
  function lineProduction(line) { return deps.lineProduction(line); }
  function linePrintShown(line) { return deps.linePrintShown(line); }
  function quoteDisplayNumber(q) { return deps.quoteDisplayNumber(q); }
  function createCanvas() {
    if (typeof deps.createCanvas === "function") return deps.createCanvas();
    return document.createElement("canvas");
  }
  function getLogo() {
    return typeof deps.getLogo === "function" ? deps.getLogo() : null;
  }
  function currentQuoteBuyer(q) { return (q && q.buyer || "").trim(); }
  function lineTotal(l) { return quoteLineTotal(l); }
  function quoteTotal(q) { return quoteGrandTotal(q); }
  function lineDiscountText(l) {
    if (lineDiscountMode(l) === "amount") {
      var off = clampLineDiscountAmount(l && l.discountAmount);
      if (!off) return "—";
      return "−" + money(off) + (lineDiscountScope(l) === "piece" ? " each" : "");
    }
    var n = clampLineDiscount(l && l.discountPct);
    if (!n) return "—";
    return nf(n, Math.round(n * 10) % 10 === 0 ? 0 : 1) + "%";
  }

var Q_IMG = { w: 1000, scale: 2, pad: 56 };
var Q_COLS = [
  /* Left, not right: the paper's first cell keeps a 3% gutter on its right, so
     a right-aligned "#" sat near the hairline while the PNG (no cell padding)
     parked the same mark at the column's right and left a blank strip. */
  { key: "index",    label: "#",          frac: 0.03, align: "left"  },
  { key: "name",     label: "Item",       frac: 0.41, align: "left"  },
  { key: "qty",      label: "Qty",        frac: 0.05, align: "right" },
  { key: "unit",     label: "Unit price", frac: 0.15, align: "right" },
  { key: "discount", label: "Discount",   frac: 0.09, align: "right" },
  { key: "total",    label: "Line total", frac: 0.15, align: "right" }
];
var Q_DISCOUNT_MONEY_FRAC = 0.15;
var Q_GUTTER = 0.03;

function quotePreviewCharges(q) {
  return quoteChargeLines(q).filter(function (line) {
    if (line.kind !== "specialRequestGroup" && line.kind !== "specialRequest") return true;
    return q && q.showSpecialRequest !== false;
  });
}

function quoteChargeBlockHtml(line, settled) {
  if (line.kind === "specialRequestGroup" || line.kind === "feeGroup") {
    var items = Array.isArray(line.items) ? line.items : [];
    var mark = settled ? " settled" : "";
    return "<div class=\"qcharge-group\"><span class=\"lab\">" + esc(line.label) + "</span>"
      + items.map(function (item) {
          var amountText = item.credit === true
            ? ("−" + money(item.amount))
            : money(item.amount);
          return "<div class=\"qcharge-item" + mark + "\"><span class=\"lab\">"
            + esc(item.note || item.label || "—")
            + "</span><span class=\"val\">" + amountText + "</span></div>";
        }).join("")
      + "</div>";
  }
  return "<div class=\"qcharge\"><span class=\"lab\">" + esc(line.label) + "</span>"
    + "<span class=\"val\">" + money(line.amount) + "</span></div>";
}

function quotePaidGroup(q) {
  var rows = compactQuotePayments(q && q.payments);
  if (!rows.length) return null;
  return {
    label: "Amount paid",
    kind: "feeGroup",
    items: rows.map(function (row, index) {
      return {
        label: rows.length > 1 ? ("Payment " + (index + 1)) : "Payment",
        amount: row.amount,
        credit: true,
      };
    }),
  };
}

/* The print words on one line, as the buyer reads them: a preset phrase stands
   alone (no `customFee` key — the save rule strips fees from presets), and a
   custom phrase is named "Custom Text:" whether the fee is ₱0 or above (owner,
   2026-12-14: zero is free custom work, not a preset). The peso amount still
   prints only when above zero. */
function quotePrintLines(l) {
  var rows = Array.isArray(l && l.printTexts) ? l.printTexts : [];
  var out = rows.map(function (row) {
    var text = String(row && row.text || "").replace(/\s+/g, " ").trim();
    if (!text) return null;
    var hasFee = !!(row && Object.prototype.hasOwnProperty.call(row, "customFee")
      && row.customFee != null && String(row.customFee).trim() !== "");
    var fee = Number(row && row.customFee);
    if (!hasFee || !isFinite(fee) || fee < 0) return { text: text, fee: 0 };
    return {
      text: "Custom Text: " + text,
      fee: fee > 0 ? Math.round(fee * 100) / 100 : 0,
    };
  }).filter(Boolean);
  if (out.length) return out;
  /* A quote saved before per-part rows carries one string. */
  var legacy = linePrintShown(l).replace(/\s+/g, " ").trim();
  return legacy ? [{ text: legacy, fee: 0 }] : [];
}

function quoteRows(q, findProduct) {
  /* The buyer sees one price when the discount column is off, so that price
     is what one piece costs after the discount. With the column on, the
     listed price stays and the discount is stated beside it. */
  var foldDiscount = !(q && q.showDiscount === true);
  return (q.lines || []).map(function (l) {
    return {
      /* The catalog is the name of record: a rename shows on the paper without the
         quote being saved again. */
      name: lineProductLabel(l, findProduct) || "Item",
      qty: l.qty, unit: foldDiscount ? discountedUnitPrice(l) : l.unitPrice,
      /* The discount travels as the line itself, because a percent and a
         flat amount need different words and a flag could not say how wide
         the column has to be. */
      discount: l,
      /* The custom print fee is its own amount on its print line, in the Total
         column — not added into that total. */
      total: lineTotal(l),
      production: tightUnits(lineProduction(l)),
      colors: quoteColorText(l), colorLines: quoteColorLines(l), printLines: quotePrintLines(l)
    };
  });
}

function quoteColorLines(l) {
  var parts = lineColorParts(l);
  var sets = colorwaySetsFor(l, parts).sets;
  if (sets.length) {
    var lineQty = Math.max(0, Math.round(num(l && l.qty, 0)));
    return sets.map(function (w) {
      /* One set is the whole line, so its count is the line's own; with
         several, each set carries its share. */
      var qty = sets.length === 1 ? lineQty : Math.max(0, Math.round(num(w.qty, 0)));
      /* A set with nothing in it is not part of the order, so it is left off
         the buyer's copy rather than printed as "×0". */
      if (!qty) return "";
      var text = colorwayColorText(w, parts, findFilament);
      if (!text) return "";
      return text + " ×" + qty;
    }).filter(Boolean);
  }
  var list = Array.isArray(l && l.colors) ? l.colors : [];
  if (!list.length) return [];
  /* A part the product no longer has is not something the buyer is ordering. */
  var valid = {};
  parts.forEach(function (p) { valid[p.key] = true; });
  var names = list
    .filter(function (c) { return !c.part || valid[c.part]; })
    .map(function (c) { return liveColorRecord(findFilament, c); })
    .map(function (c) { return String(c.name || c.hex || "").trim(); })
    .filter(Boolean);
  /* Colours on a line with no parts are one set of parts, not a list of
     sets, so they stay on one line the way they always did. */
  return names.length ? [names.join(", ")] : [];
}

function quoteColorText(l) {
  return quoteColorLines(l).join("\n");
}

function formatQuoteDate(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  if (!m) return String(iso || "");
  var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  var months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  return d.getDate() + " " + months[d.getMonth()] + " " + d.getFullYear();
}

function quoteDiscountIsMoney(q) {
  if (!q || q.showDiscount !== true) return false;
  return (q.lines || []).some(function (l) { return lineDiscountMode(l) === "amount"; });
}

function quoteColumns(showDiscount, moneyDiscount) {
  var cols = Q_COLS.map(function (c) {
    return { key: c.key, label: c.label, align: c.align, frac: c.frac };
  });
  if (showDiscount && moneyDiscount) {
    /* A peso discount takes the width a money column already carries, and
       Item pays for it the same way it pays for a hidden column. */
    var before = 0;
    cols.forEach(function (c) { if (c.key === "discount") before = c.frac; });
    var widened = Q_DISCOUNT_MONEY_FRAC - before;
    cols.forEach(function (c) {
      if (c.key === "discount") c.frac = Q_DISCOUNT_MONEY_FRAC;
      else if (c.key === "name") c.frac = c.frac - widened;
    });
  }
  if (showDiscount) return cols;
  var extra = Q_GUTTER;
  cols.forEach(function (c) { if (c.key === "discount") extra += c.frac; });
  return cols.filter(function (c) { return c.key !== "discount"; }).map(function (c) {
    if (c.key !== "name") return c;
    return { key: c.key, label: c.label, align: c.align, frac: c.frac + extra };
  });
}

function quotePreviewCell(col, row, q, rowIndex) {
  if (col.key === "index") {
    return "<td" + (col.align === "right" ? " class=\"r\"" : "") + ">"
      + esc(String(rowIndex + 1)) + "</td>";
  }
  if (col.key === "name") {
    /* One element per colour set, so each set is its own line instead of a
       paragraph the reader has to pick apart at the "·". */
    var colorSpans = (q.showColors === true && row.colorLines && row.colorLines.length)
      ? row.colorLines.map(function (line) {
          return "<span class=\"qprod qcolors\">" + esc(line) + "</span>";
        }).join("")
      : "";
    /* The fee rides inside its print line, before the words: the span is out of
       flow and the table is the containing block, so it lands at the Total
       column's right edge on the line the words start on. First in the span
       keeps it on that first line when a long phrase wraps, which is where the
       PNG draws it. */
    var printSpans = (q.showPrint === true && row.printLines && row.printLines.length)
      ? row.printLines.map(function (line) {
          return "<span class=\"qprod qprint\">"
            + (line.fee > 0 ? "<span class=\"qprintfee\">" + esc(money(line.fee)) + "</span>" : "")
            + esc(line.text)
            + "</span>";
        }).join("")
      : "";
    return "<td class=\"qname\"><span class=\"qname-title\">" + esc(row.name) + "</span>"
      + (q.showProduction === true && row.production ? "<span class=\"qprod\">" + esc(row.production) + "</span>" : "")
      + colorSpans
      + printSpans
      + "</td>";
  }
  var text = "";
  if (col.key === "qty") text = nf(row.qty, 0);
  else if (col.key === "unit") text = money(row.unit);
  else if (col.key === "discount") text = lineDiscountText(row.discount);
  else if (col.key === "total") text = money(row.total);
  return "<td class=\"r\">" + esc(text) + "</td>";
}

function quoteColumnBoxes(contentW, showDiscount, moneyDiscount) {
  var cols = quoteColumns(!!showDiscount, !!moneyDiscount);
  var gut = Math.round(contentW * Q_GUTTER);
  var used = 0;
  var boxes = [];
  cols.forEach(function (c, i) {
    var w = i === cols.length - 1
      ? contentW - used                        /* last column absorbs rounding */
      : Math.round(contentW * c.frac);
    boxes.push({ key: c.key, label: c.label, align: c.align, width: w });
    used += w + gut;
  });
  var x = 0;
  boxes.forEach(function (b, i) {
    b.left = x;
    b.right = x + b.width;
    x = b.right + gut;
  });
  return { boxes: boxes, gutter: gut, total: contentW };
}

/* The buyer PNG draws text and measures it in the same breath (`fontBox`), so a
   family the HTML preview does not use moves every measurement silently. Read
   the theme's own stack, falling back only when there is no document (Node
   tests, which never draw). */
let qImgFontCache = null;
function qImgFont(weight, size) {
  if (qImgFontCache === null) {
    qImgFontCache =
      '-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, Arial, sans-serif';
    if (typeof document !== "undefined" && document.documentElement) {
      const fromTheme = getComputedStyle(document.documentElement)
        .getPropertyValue("--font-sans")
        .trim();
      if (fromTheme) qImgFontCache = fromTheme;
    }
  }
  return weight + " " + size + "px " + qImgFontCache;
}

function resetFontCache() {
  qImgFontCache = null;
}

function qCanvasFont(ctx, weight, size) {
  ctx.font = qImgFont(weight, size);
}

function wrapQuoteName(ctx, text, maxW, maxLines) {
  var words = String(text == null ? "" : text).split(/\s+/).filter(Boolean);
  if (!words.length) return [""];

  var lines = [];
  var line = "";
  var overflowed = false;
  var limited = maxLines != null && isFinite(maxLines) && maxLines > 0;

  words.forEach(function (wd) {
    var trial = line ? line + " " + wd : wd;
    if (ctx.measureText(trial).width <= maxW) { line = trial; return; }
    if (line) { lines.push(line); line = wd; return; }
    /* A single word wider than the column: hard-break it. */
    var chunk = wd;
    while (chunk.length > 1 && ctx.measureText(chunk).width > maxW) chunk = chunk.slice(0, -1);
    lines.push(chunk);
    line = wd.slice(chunk.length);
    if (!line) return;
    if (limited) overflowed = true;
  });
  if (line) lines.push(line);
  if (!limited) return lines;
  if (lines.length > maxLines) overflowed = true;

  lines = lines.slice(0, maxLines);
  if (overflowed) {
    var last = lines[maxLines - 1];
    while (last.length > 1 && ctx.measureText(last + "…").width > maxW) last = last.slice(0, -1);
    lines[maxLines - 1] = last.replace(/[\s.,;:-]+$/, "") + "…";
  }
  return lines;
}

/* The image's greys follow the shop's theme, so a pasted PNG and the paper on
   screen read as one sheet. The hexes are the fallback for Node, which has no
   document and never draws a pixel. The image is always a white sheet, so it
   takes the light theme's ink even when the app is in dark mode: there the ink
   is near-white and the sheet came out empty. The class is off only for the
   synchronous read, so no frame is painted in between and the page does not
   flash. */
function qImgInk() {
  var ink = {
    ink: "#0f172a",
    ink2: "#1e293b",
    muted: "#64748b",
    line: "#e2e8f0",
    line2: "#f1f5f9",
  };
  if (typeof document === "undefined" || !document.documentElement) return ink;
  var root = document.documentElement;
  var wasDark = root.classList.contains("dark");
  if (wasDark) root.classList.remove("dark");
  var css = getComputedStyle(root);
  ink.ink = css.getPropertyValue("--ink").trim() || ink.ink;
  ink.ink2 = css.getPropertyValue("--ink-2").trim() || ink.ink2;
  ink.muted = css.getPropertyValue("--km-muted").trim() || ink.muted;
  ink.line = css.getPropertyValue("--line").trim() || ink.line;
  ink.line2 = css.getPropertyValue("--line-2").trim() || ink.line2;
  if (wasDark) root.classList.add("dark");
  return ink;
}

function quoteNameColumnWidth(contentW, showDiscount, moneyDiscount) {
  var boxes = quoteColumnBoxes(contentW, showDiscount, moneyDiscount).boxes;
  for (var i = 0; i < boxes.length; i++) {
    if (boxes[i].key === "name") return boxes[i].width;
  }
  return contentW;
}

function quoteLayout(contentW, showDiscount, moneyDiscount) {
  var probe = createCanvas();
  var ctx = probe.getContext("2d");
  var cols = quoteColumnBoxes(contentW, showDiscount, moneyDiscount);
  var measure = function (text, weight, size) {
    qCanvasFont(ctx, weight, size);
    return ctx.measureText(String(text)).width;
  };
  var out = { gutter: cols.gutter, columns: [], headers: [], widest: null };
  cols.boxes.forEach(function (b) {
    out.columns.push({ key: b.key, label: b.label, align: b.align, left: b.left, right: b.right, width: b.width });
    out.headers.push({
      key: b.key,
      text: b.label,
      width: measure(b.label, "600", 14),
      weight: "600", size: 14
    });
  });
  /* The widest realistic formatted amount. */
  var widest = money(12345.67);
  var wWidest = measure(widest, "600", 19);
  out.widest = { text: widest, width: wWidest, weight: "600", size: 19 };
  return out;
}

function quoteAmountBoxes(boxes, unitText, totalText, measure, discountText) {
  var byKey = {};
  boxes.forEach(function (b) { byKey[b.key] = b; });
  var unit = byKey.unit, total = byKey.total, disc = byKey.discount;
  var wu = measure(unitText, "400", 19);
  var wt = measure(totalText, "600", 19);
  var out = {
    unit: { left: unit.right - wu, right: unit.right, width: wu, columnLeft: unit.left, columnRight: unit.right },
    total: { left: total.right - wt, right: total.right, width: wt, columnLeft: total.left, columnRight: total.right }
  };
  if (disc) {
    var wd = measure(discountText || "—", "400", 19);
    out.discount = { left: disc.right - wd, right: disc.right, width: wd, columnLeft: disc.left, columnRight: disc.right };
  }
  return out;
}

function strikeCanvasText(ctx, text, x, y) {
  var m = ctx.measureText(text);
  var w = m.width;
  var ascent = m.actualBoundingBoxAscent || 10;
  var left = ctx.textAlign === "right" ? x - w : (ctx.textAlign === "center" ? x - w / 2 : x);
  var mid = y - ascent * 0.35;
  ctx.save();
  ctx.strokeStyle = ctx.fillStyle;
  ctx.lineWidth = Math.max(1.25, ascent * 0.08);
  ctx.beginPath();
  ctx.moveTo(left, mid);
  ctx.lineTo(left + w, mid);
  ctx.stroke();
  ctx.restore();
}

function renderPreviewHtml(q) {
    var rows = quoteRows(q, deps.findProduct);
  var total = quoteTotal(q);
  var html = "";
  html += "<div class=\"qbrand\">"
    + "<div class=\"biz\">"
    + "<img class=\"qlogo\" src=\"/logo.png\" alt=\"\" width=\"40\" height=\"40\" />"
    + "<div class=\"biz-text\">KM Labs PH<small>3D printing • Laser • Paper Crafts</small></div>"
    + "</div>"
    /* The number is always in the DOM so the header can never reflow; hiding it
       uses visibility, which keeps its exact line box and the date's position. */
    + "<div class=\"qdoc\">"
    + "<span class=\"qnum-line" + (q.showNumber === false ? " is-hidden" : "") + "\">"
    + "<b>" + esc(quoteDisplayNumber(q)) + "</b>"
    + "</span>"
    + "<span class=\"qdate\">" + esc(formatQuoteDate(q.date)) + "</span></div>"
    + "</div>";
  html += "<div class=\"qto\"><div class=\"lab\">Prepared for</div><div class=\"who\">"
    + (currentQuoteBuyer(q) ? esc(q.buyer) : "<span class=\"ph\">Buyer name</span>")
    + "</div></div>";
  /* The columns the canvas draws, so the paper and the image agree. The TOTAL
     row below reuses them. */
  var cols = quoteColumns(q.showDiscount === true, quoteDiscountIsMoney(q));
  /* A column's share is the image's column plus the gutter that follows it,
     because a table cell's padding sits inside its own column. Without the
     gutter the browser shared the spare width equally, and the Line total
     column began 5% left of where the image draws it. The last column takes
     whatever is left, as it does in the image. */
  var colgroup = "<colgroup>"
    + cols.map(function (c, i) {
        if (i === cols.length - 1) return "<col />";
        return "<col style=\"width:" + ((c.frac + Q_GUTTER) * 100).toFixed(2) + "%\" />";
      }).join("")
    + "</colgroup>";
  var totalQty = 0;
  if (!rows.length) {
    html += "<div class=\"qempty\">No line items yet.</div>";
  } else {
    html += "<table class=\"qtable\">" + colgroup + "<thead><tr>"
      + cols.map(function (c) {
          return "<th" + (c.align === "right" ? " class=\"r\"" : "") + ">" + esc(c.label) + "</th>";
        }).join("")
      + "</tr></thead><tbody>";
    rows.forEach(function (r, ri) {
      html += "<tr>";
      cols.forEach(function (c) { html += quotePreviewCell(c, r, q, ri); });
      html += "</tr>";
    });
    totalQty = rows.reduce(function (n, r) {
      return n + Math.max(0, Math.round(num(r.qty, 0)));
    }, 0);
    html += "</tbody></table>";
  }
  quotePreviewCharges(q).forEach(function (line) {
    html += quoteChargeBlockHtml(line);
  });
  var split = quotePaymentSummary(q);
  var pay = split.payStatus || "";
  var billSettled = (pay === "Fully Paid" || pay === "Paid") ? " settled" : "";
  var downSettled = (pay === "DP paid" || billSettled) ? " settled" : "";
  /* One TOTAL row with the item table's columns: the count ends under Qty, the
     amount on the table's right edge. The amount spans every column right of Qty,
     because a figure wider than one column runs past the column edge. */
  function totalRow(settled) {
    var valSpan = Math.max(1, cols.length - 3);
    return "<table class=\"qtotal" + settled + "\">" + colgroup + "<tbody><tr>"
      + "<td class=\"qtotal-lab\" colspan=\"2\">TOTAL</td>"
      + "<td class=\"r qtotal-qty\">" + nf(totalQty, 0) + "</td>"
      + "<td class=\"r qtotal-val\" colspan=\"" + valSpan + "\">" + money(total) + "</td>"
      + "</tr></tbody></table>";
  }
  /* The summary reads downward as arithmetic: what the items cost, the half
     due now, what is added on top, and what is left. The goods subtotal is
     printed only when fees are charged, because the down payment underneath
     it is half of that number rather than half of the grand total, and
     without it the two figures look inconsistent. With no fees the subtotal
     and the total are the same number, so it is shown once. */
  var goodsTotal = quoteDownPaymentBase(q);
  var feeTotal = quoteFeesTotal(q);
  var defaultDp = Math.round(goodsTotal * 100 * 0.5) / 100;
  var dpLabel = Math.abs(split.down - defaultDp) < 0.005
    ? "Down payment (50%)"
    : "Down payment";
  if (feeTotal > 0) {
    html += "<div class=\"qpay subtotal" + billSettled + "\"><span class=\"lab\">Items subtotal</span><span class=\"val\">" + money(goodsTotal) + "</span></div>";
  } else {
    html += totalRow(billSettled);
  }
  html += "<div class=\"qpay" + downSettled + "\"><span class=\"lab\">" + esc(dpLabel) + "</span><span class=\"val\">(" + money(split.down) + ")</span></div>";
  /* Packing, rush fee, and shipping sit below the down payment rather than
     under the items: they are not goods, and next to the item table they read
     as another line of the order. The subtotal above already shows what the
     half is half of, so no note explains it in words. */
  var feeBlocks = quoteFeeLines(q);
  feeBlocks.forEach(function (line) {
    html += quoteChargeBlockHtml(line, !!billSettled);
  });
  if (feeBlocks.length) {
    html += totalRow(billSettled);
  }
  if (q.showPayments !== false) {
    var paidGroup = quotePaidGroup(q);
    if (paidGroup) html += quoteChargeBlockHtml(paidGroup);
  }
  html += "<div class=\"qpay balance" + billSettled + "\"><span class=\"lab\">Remaining balance</span><span class=\"val\">" + money(split.balance) + "</span></div>";
  if (q.showNotes === true && q.notes && q.notes.trim()) {
    html += "<div class=\"qnotes\">" + esc(q.notes.trim()) + "</div>";
  }
  return html;
}

function drawCanvas(q, opts) {
  opts = opts || {};
  var logo = getLogo();
  var scale = opts.scale || Q_IMG.scale;
  var W = Q_IMG.w;
  var pad = Q_IMG.pad;
  var contentW = W - pad * 2;
  var rows = quoteRows(q, deps.findProduct);
  var total = quoteTotal(q);
  var inkC = qImgInk();

  /* The same words the paper prints, so a blank buyer reads the same in both.
     The placeholder also takes the muted ink and the quieter weight the paper
     gives it, so a draft image does not look filled in. */
  var buyerName = currentQuoteBuyer(q);
  var buyer = buyerName || "Buyer name";
  var buyerInk = buyerName ? { color: inkC.ink, weight: "600" } : { color: inkC.muted, weight: "500" };
  var notes = q.showNotes === true ? String(q.notes || "").trim() : "";

  var probe = createCanvas();
  var pctx = probe.getContext("2d");
  qCanvasFont(pctx, buyerInk.weight, 24);
  var buyerLines = wrapQuoteName(pctx, buyer, contentW);
  var noteLines = [];
  if (notes) {
    qCanvasFont(pctx, "400", 17);
    notes.split(/\n/).forEach(function (raw) {
      noteLines = noteLines.concat(wrapQuoteName(pctx, raw, contentW - 8));
    });
  }

  var rowH = 40;
  /* The header keeps identical geometry whether the number is shown or not, so
     the date never moves. Only the number's ink is skipped when hidden. */
  var headHShown = 150;
  var headHHidden = 150;
  var headH = headHShown;
  var brandAdvance = 96;
  var toH = 66 + buyerLines.length * 30;
  var lineH = 22;
  /* Height must allow for names wrapping to two lines, so measure first. */
  var showDiscount = q.showDiscount === true;
  var moneyDiscount = quoteDiscountIsMoney(q);
  var nameColW = quoteNameColumnWidth(contentW, showDiscount, moneyDiscount);
  var detailGap = 3;
  var detailLine = 16;
  /* Match the HTML paper's denser row padding (~9px each side) so the PNG
     does not look airy beside the live preview. The same pad sits under the
     ink and above the next cap, so a hairline is never crowded on one side. */
  var rowPad = 12;
  /* Item names and the row's amounts share one face, at the regular weight the
     paper draws them. The measurement and the paint read this one value, so the
     wrap can never be measured at a weight the ink does not use. */
  var ROW_WEIGHT = "400";
  var rowHeights = rows.map(function (r) {
    /* Name and amounts share one face, at the regular weight the paper draws
       them; details stay one step quieter. Reset every row so a later line is
       not measured with the previous row's font. */
    qCanvasFont(pctx, ROW_WEIGHT, 17);
    var n = wrapQuoteName(pctx, r.name, nameColW, 2).length;
    var detail = [];
    qCanvasFont(pctx, "400", 13);
    if (q.showProduction === true && r.production) {
      detail = detail.concat(wrapQuoteName(pctx, r.production, nameColW));
    }
    /* Colours wrap for their full length under the item name, one set per
       line. Wrapping each set separately is what keeps a set intact: joined
       together, a set could break mid-way and the count could end up on the
       line belonging to the next set. */
    if (q.showColors === true && r.colorLines && r.colorLines.length) {
      r.colorLines.forEach(function (line) {
        detail = detail.concat(wrapQuoteName(pctx, line, nameColW));
      });
    }
    /* Where each print line starts in the detail stack, so its fee can be drawn
       on that same line in the Total column. */
    var printAt = [];
    if (q.showPrint === true && r.printLines && r.printLines.length) {
      r.printLines.forEach(function (line) {
        if (line.fee > 0) printAt.push({ index: detail.length, fee: line.fee });
        detail = detail.concat(wrapQuoteName(pctx, line.text, nameColW));
      });
    }
    var textH = Math.max(17, n * lineH + 2);
    var detailH = detail.length ? detailGap + detail.length * detailLine : 0;
    return { lines: n, detail: detail, textH: textH, detailH: detailH, printAt: printAt,
      /* Only a height estimate for the sheet. Rows are drawn from their ink,
         so this must err high; the fit at the end trims the spare paper. */
      box: Math.max(rowH, textH + detailH) + rowPad * 2 + 13 };
  });
  var tableH = 48 + (rowHeights.length
    ? rowHeights.reduce(function (a, h) { return a + h.box; }, 0)
    : 52);
  var totalQty = rows.reduce(function (n, r) {
    return n + Math.max(0, Math.round(num(r.qty, 0)));
  }, 0);
  var qtyTotalH = rows.length ? 28 : 0;
  var charges = quotePreviewCharges(q);
  var feeLines = quoteFeeLines(q);
  qCanvasFont(pctx, "400", 15);
  function groupExtra(list) {
    return list.reduce(function (n, line) {
      if (line.kind === "specialRequestGroup" || line.kind === "feeGroup") {
        var items = Array.isArray(line.items) ? line.items : [];
        var itemH = items.reduce(function (h, item) {
          var note = String(item.note || item.label || "—");
          return h + Math.max(1, wrapQuoteName(pctx, note, contentW - 160).length) * 18 + 6;
        }, 0);
        return n + 20 + itemH;
      }
      return n + 28;
    }, 0);
  }
  /* Base covers the opening rule, subtotal-or-total row, down payment,
     balance and its rule. A fee group adds its own lines plus the closing
     total row. */
  var paidRowsForH = q.showPayments !== false ? compactQuotePayments(q.payments) : [];
  var paidH = paidRowsForH.length ? 28 + paidRowsForH.length * 26 : 0;
  var sumH = 206 + qtyTotalH + groupExtra(charges) + (feeLines.length ? groupExtra(feeLines) + 46 : 0) + paidH;
  var notesH = noteLines.length ? 46 + noteLines.length * 26 : 0;
  var H = Math.round(Math.ceil((headH + toH + tableH + sumH + notesH + pad * 2) / 2) * 2);

  var canvas = createCanvas();
  canvas.width = W * scale;
  canvas.height = H * scale;
  var ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  ctx.textBaseline = "alphabetic";

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);

  var y = pad;

  // brand block: logo, name, and quote number share one height and sit centered in it
  var logoSize = 68;
  var lineGap = 8;
  function fontBox(weight, size, sample) {
    qCanvasFont(ctx, weight, size);
    var m = ctx.measureText(sample);
    return {
      ascent: m.actualBoundingBoxAscent || size * 0.8,
      descent: m.actualBoundingBoxDescent || size * 0.2
    };
  }
  function stackHeight(a, b) {
    return a.ascent + a.descent + lineGap + b.ascent + b.descent;
  }
  var nameBox = fontBox("700", 40, "KM Labs PH");
  var tagBox = fontBox("400", 19, "3D printing • Laser • Paper Crafts");
  var numBox = fontBox("700", 24, quoteDisplayNumber(q));
  var dateBox = fontBox("400", 18, formatQuoteDate(q.date));
  var blockH = Math.max(logoSize, stackHeight(nameBox, tagBox), stackHeight(numBox, dateBox));
  function stackBases(a, b) {
    var top = y + (blockH - stackHeight(a, b)) / 2;
    var base1 = top + a.ascent;
    return { base1: base1, base2: base1 + a.descent + lineGap + b.ascent };
  }
  var leftStack = stackBases(nameBox, tagBox);
  /* The number sits on the name and the date sits on the tagline, so the
     shorter right group stays centered in the same band as the logo. */
  function baseAtCenter(center, box) {
    return center - (box.descent - box.ascent) / 2;
  }
  function inkCenter(base, box) {
    return base + (box.descent - box.ascent) / 2;
  }
  var rightStack = {
    base1: baseAtCenter(inkCenter(leftStack.base1, nameBox), numBox),
    base2: baseAtCenter(inkCenter(leftStack.base2, tagBox), dateBox)
  };
  var textX = pad;
  var logoY = y + (blockH - logoSize) / 2;
  if (logo && logo.complete && logo.naturalWidth) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(pad + logoSize / 2, logoY + logoSize / 2, logoSize / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(logo, pad, logoY, logoSize, logoSize);
    ctx.restore();
    textX = pad + logoSize + 18;
  }
  ctx.textAlign = "left";
  ctx.fillStyle = inkC.ink;
  qCanvasFont(ctx, "700", 40);
  ctx.fillText("KM Labs PH", textX, leftStack.base1);
  ctx.fillStyle = inkC.muted;
  qCanvasFont(ctx, "400", 19);
  ctx.fillText("3D printing • Laser • Paper Crafts", textX, leftStack.base2);
  ctx.textAlign = "right";
  /* The date is drawn at the same y in both states. When the number is off its
     ink is simply skipped, leaving the reserved line above the date. */
  if (q.showNumber !== false) {
    ctx.fillStyle = inkC.ink;
    qCanvasFont(ctx, "700", 24);
    ctx.fillText(quoteDisplayNumber(q), W - pad, rightStack.base1);
  }
  ctx.fillStyle = inkC.muted;
  qCanvasFont(ctx, "400", 18);
  var dateDescent = ctx.measureText(formatQuoteDate(q.date)).actualBoundingBoxDescent || 4;
  ctx.fillText(formatQuoteDate(q.date), W - pad, rightStack.base2);
  ctx.textAlign = "left";
  qCanvasFont(ctx, "400", 19);
  var tagDescent = ctx.measureText("3D printing").actualBoundingBoxDescent || 4;
  var brandInk = Math.max(logoY + logoSize, leftStack.base2 + tagDescent, rightStack.base2 + dateDescent);
  brandAdvance = Math.max(brandAdvance, Math.ceil(blockH + 24));
  var brandGap = Math.max(12, (y + brandAdvance) - brandInk);

  y += brandAdvance;
  ctx.strokeStyle = inkC.ink;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - pad, y); ctx.stroke();
  qCanvasFont(ctx, "600", 15);
  y += brandGap + (ctx.measureText("PREPARED").actualBoundingBoxAscent || 11);

  // prepared for
  ctx.fillStyle = inkC.muted;
  qCanvasFont(ctx, "600", 15);
  ctx.fillText("PREPARED FOR", pad, y);
  y += 30;
  ctx.fillStyle = buyerInk.color;
  qCanvasFont(ctx, buyerInk.weight, 24);
  buyerLines.forEach(function (ln, i) {
    ctx.fillText(ln, pad, y + i * 30);
  });
  y += buyerLines.length * 30 + 4;

  // table — columns come from the shared model, all right-aligned with gutters
  var cols = quoteColumnBoxes(contentW, showDiscount, moneyDiscount);
  var colOf = {};
  cols.boxes.forEach(function (b) { colOf[b.key] = b; });
  var x0 = pad;
  var nameMaxW = colOf.name.width;
  var rowH = 40;

  ctx.fillStyle = inkC.muted;
  qCanvasFont(ctx, "600", 12);
  cols.boxes.forEach(function (b) {
    ctx.textAlign = b.align === "right" ? "right" : "left";
    ctx.fillText(b.label, x0 + (b.align === "right" ? b.right : b.left), y);
  });
  ctx.textAlign = "left";
  /* Rule to cap, not rule to baseline: a baseline-only gap put the first
     line's ascenders on the header rule. */
  y += (ctx.measureText("ITEM").actualBoundingBoxDescent || 3) + rowPad;
  ctx.strokeStyle = inkC.line; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - pad, y); ctx.stroke();
  qCanvasFont(ctx, "600", 17);
  var rowAscent = ctx.measureText("ITEM").actualBoundingBoxAscent || 13;
  y += rowPad + rowAscent;

  var itemsBottom = y;
  if (!rows.length) {
    ctx.fillStyle = inkC.muted;
    qCanvasFont(ctx, "400", 17);
    ctx.fillText("No line items yet.", pad, y);
    itemsBottom = y + (ctx.measureText("No").actualBoundingBoxDescent || 4);
    y += 30;
  } else {
    rows.forEach(function (r, ri) {
      qCanvasFont(ctx, ROW_WEIGHT, 17);
      var nameLines = wrapQuoteName(ctx, r.name, nameMaxW, 2);
      var pre = rowHeights[ri];
      var textH = pre.textH != null ? pre.textH : Math.max(17, nameLines.length * lineH + 2);
      var detailH = pre.detailH != null ? pre.detailH : 0;

      ctx.fillStyle = inkC.ink2;
      var nameDescent = ctx.measureText(nameLines[nameLines.length - 1]).actualBoundingBoxDescent || 4;
      var rowInk = y + (nameLines.length - 1) * lineH + nameDescent;
      nameLines.forEach(function (ln, i) {
        ctx.fillText(ln, x0 + colOf.name.left, y + i * lineH);
      });
      if (pre.detail && pre.detail.length) {
        qCanvasFont(ctx, "400", 13);
        ctx.fillStyle = inkC.muted;
        var detailTop = y + textH + detailGap;
        var detailDescent = ctx.measureText(pre.detail[pre.detail.length - 1]).actualBoundingBoxDescent || 3;
        rowInk = Math.max(rowInk, detailTop + (pre.detail.length - 1) * detailLine + detailDescent);
        pre.detail.forEach(function (ln, i) {
          ctx.fillText(ln, x0 + colOf.name.left, detailTop + i * detailLine);
        });
        /* The custom print fee on its own print line, right-aligned in the Total
           column: a separate amount, parallel with the words it pays for. */
        (pre.printAt || []).forEach(function (p) {
          ctx.textAlign = "right";
          ctx.fillStyle = inkC.muted;
          qCanvasFont(ctx, "400", 13);
          ctx.fillText(money(p.fee), x0 + colOf.total.right, detailTop + p.index * detailLine);
          ctx.textAlign = "left";
        });
      }
      itemsBottom = rowInk;

      qCanvasFont(ctx, ROW_WEIGHT, 17);
      ctx.fillStyle = inkC.ink2;
      if (colOf.index) {
        ctx.textAlign = colOf.index.align === "right" ? "right" : "left";
        ctx.fillText(
          String(ri + 1),
          x0 + (colOf.index.align === "right" ? colOf.index.right : colOf.index.left),
          y,
        );
      }
      ctx.textAlign = "right";
      ctx.fillText(nf(r.qty, 0), x0 + colOf.qty.right, y);
      ctx.fillText(money(r.unit), x0 + colOf.unit.right, y);
      if (colOf.discount) ctx.fillText(lineDiscountText(r.discount), x0 + colOf.discount.right, y);
      qCanvasFont(ctx, ROW_WEIGHT, 17);
      ctx.fillStyle = inkC.ink;
      ctx.fillText(money(r.total), x0 + colOf.total.right, y);
      ctx.textAlign = "left";

      /* Measure from the ink, not from the text box: one pad under the last
         descender, the hairline, then one pad up to the next cap. */
      y = rowInk + rowPad;
      /* Only a row with another below it draws the hairline; the last one ends
         on the subtotal's rule. */
      if (ri < rows.length - 1) {
        ctx.strokeStyle = inkC.line2; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - pad, y); ctx.stroke();
      }
      y += rowPad + rowAscent;
    });
  }

  // the payment block below the table
  var totalLead = 42;
  /* There is no TOTAL QTY row: the count sits on the TOTAL line. The gap the row
     used to leave under the table stays. */
  y = itemsBottom + 22;
  /* The charge blocks are measured to decide where the block starts; the
     goods subtotal that follows them carries the heavy rule now. */
  y = charges.length ? y + 18 : itemsBottom + totalLead;
  /* One drawer for both charge groups: the special requests above the total,
     and the order fees below the down payment. */
  function drawChargeLines(list, strike) {
    list.forEach(function (line) {
      if (line.kind === "specialRequestGroup" || line.kind === "feeGroup") {
        ctx.fillStyle = inkC.muted;
        qCanvasFont(ctx, "600", 12);
        ctx.textAlign = "left";
        ctx.fillText(String(line.label || "").toUpperCase(), pad, y);
        y += 20;
        (Array.isArray(line.items) ? line.items : []).forEach(function (item) {
          var note = String(item.note || item.label || "—");
          var amountY = y;
          ctx.fillStyle = inkC.muted;
          qCanvasFont(ctx, "500", 15);
          var noteLines = wrapQuoteName(ctx, note, contentW - 160);
          noteLines.forEach(function (ln, i) {
            ctx.fillText(ln, pad, y + i * 18);
            if (strike) strikeCanvasText(ctx, ln, pad, y + i * 18);
          });
          ctx.textAlign = "right";
          ctx.fillStyle = inkC.ink;
          qCanvasFont(ctx, "600", 17);
          var itemAmt = item.credit === true ? ("−" + money(item.amount)) : money(item.amount);
          ctx.fillText(itemAmt, W - pad, amountY);
          if (strike) strikeCanvasText(ctx, itemAmt, W - pad, amountY);
          ctx.textAlign = "left";
          y += Math.max(1, noteLines.length) * 18 + rowPad;
        });
        return;
      }
      ctx.fillStyle = inkC.muted;
      qCanvasFont(ctx, "600", 12);
      ctx.textAlign = "left";
      ctx.fillText(String(line.label || "").toUpperCase(), pad, y);
      if (strike) strikeCanvasText(ctx, String(line.label || "").toUpperCase(), pad, y);
      ctx.textAlign = "right";
      ctx.fillStyle = inkC.ink;
      qCanvasFont(ctx, "600", 17);
      ctx.fillText(money(line.amount), W - pad, y);
      if (strike) strikeCanvasText(ctx, money(line.amount), W - pad, y);
      ctx.textAlign = "left";
      y += 28;
    });
  }
  drawChargeLines(charges);
  ctx.strokeStyle = inkC.ink; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - pad, y); ctx.stroke();
  y += totalLead;
  var split = quotePaymentSummary(q);
  var pay = split.payStatus || "";
  var strikeBill = pay === "Fully Paid" || pay === "Paid";
  var strikeDown = pay === "DP paid" || strikeBill;
  /* The summary reads downward as arithmetic, the way the preview does: the
     goods, the half due now, what is charged on top, then the total. The
     subtotal is printed only when fees are charged, because the down payment
     is half of it rather than half of the grand total. With no fees the two
     are the same number and it appears once. */
  var goodsTotal = quoteDownPaymentBase(q);
  var hasFees = feeLines.length > 0;
  if (hasFees) {
    ctx.fillStyle = inkC.muted;
    qCanvasFont(ctx, "600", 15);
    ctx.fillText("ITEMS SUBTOTAL", pad, y);
    if (strikeBill) strikeCanvasText(ctx, "ITEMS SUBTOTAL", pad, y);
    ctx.textAlign = "right";
    ctx.fillStyle = inkC.ink;
    qCanvasFont(ctx, "600", 22);
    ctx.fillText(money(goodsTotal), W - pad, y);
    if (strikeBill) strikeCanvasText(ctx, money(goodsTotal), W - pad, y);
    ctx.textAlign = "left";
    y += 34;
  } else {
    ctx.fillStyle = inkC.muted;
    qCanvasFont(ctx, "700", 15);
    ctx.fillText("TOTAL", pad, y);
    if (strikeBill) strikeCanvasText(ctx, "TOTAL", pad, y);
    /* The item count, under the Qty column, on the TOTAL line. */
    ctx.textAlign = "right";
    ctx.fillStyle = inkC.muted;
    qCanvasFont(ctx, "600", 17);
    ctx.fillText(nf(totalQty, 0), x0 + colOf.qty.right, y);
    if (strikeBill) strikeCanvasText(ctx, nf(totalQty, 0), x0 + colOf.qty.right, y);
    ctx.textAlign = "right";
    ctx.fillStyle = inkC.ink;
    qCanvasFont(ctx, "700", 34);
    ctx.fillText(money(total), W - pad, y + 8);
    if (strikeBill) strikeCanvasText(ctx, money(total), W - pad, y + 8);
    ctx.textAlign = "left";
    y += 48;
  }
  var defaultDpCanvas = Math.round(goodsTotal * 100 * 0.5) / 100;
  var downLabel = Math.abs(split.down - defaultDpCanvas) < 0.005
    ? "DOWN PAYMENT (50%)"
    : "DOWN PAYMENT";
  var downText = "(" + money(split.down) + ")";
  ctx.fillStyle = inkC.muted;
  qCanvasFont(ctx, "600", 15);
  ctx.fillText(downLabel, pad, y);
  if (strikeDown) strikeCanvasText(ctx, downLabel, pad, y);
  ctx.textAlign = "right";
  ctx.fillStyle = inkC.ink;
  qCanvasFont(ctx, "600", 22);
  ctx.fillText(downText, W - pad, y);
  if (strikeDown) strikeCanvasText(ctx, downText, W - pad, y);
  ctx.textAlign = "left";
  var payGap = 16;
  /* The descent has to be read while the amount's own font is still set, so
     the space below the amount is measured against the face that drew it. */
  y += ctx.measureText(downText).actualBoundingBoxDescent || 5;
  /* The order fees sit between the down payment and the total, below the
     goods, the same place the on-screen preview puts them. */
  if (hasFees) {
    y += 20;
    drawChargeLines(feeLines, strikeBill);
    /* The grand total closes the arithmetic: goods plus everything charged on
       top. */
    ctx.strokeStyle = inkC.ink; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - pad, y); ctx.stroke();
    y += 34;
    ctx.fillStyle = inkC.muted;
    qCanvasFont(ctx, "700", 15);
    ctx.fillText("TOTAL", pad, y);
    if (strikeBill) strikeCanvasText(ctx, "TOTAL", pad, y);
    /* The item count, under the Qty column, on the TOTAL line. */
    ctx.textAlign = "right";
    ctx.fillStyle = inkC.muted;
    qCanvasFont(ctx, "600", 17);
    ctx.fillText(nf(totalQty, 0), x0 + colOf.qty.right, y);
    if (strikeBill) strikeCanvasText(ctx, nf(totalQty, 0), x0 + colOf.qty.right, y);
    ctx.textAlign = "right";
    ctx.fillStyle = inkC.ink;
    qCanvasFont(ctx, "700", 28);
    ctx.fillText(money(total), W - pad, y);
    if (strikeBill) strikeCanvasText(ctx, money(total), W - pad, y);
    ctx.textAlign = "left";
    y += payGap + (ctx.measureText(money(total)).actualBoundingBoxDescent || 6);
  } else {
    /* No fees: the total is already printed above, so paid history / balance
       follow it under the same rule the preview draws. */
    y += payGap;
  }
  if (q.showPayments !== false) {
    var paidGroupCanvas = quotePaidGroup(q);
    if (paidGroupCanvas) drawChargeLines([paidGroupCanvas], false);
  }
  ctx.strokeStyle = inkC.line;
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - pad, y); ctx.stroke();
  qCanvasFont(ctx, "700", 22);
  y += payGap + (ctx.measureText(money(split.balance)).actualBoundingBoxAscent || 16);
  ctx.fillStyle = inkC.muted;
  qCanvasFont(ctx, "700", 15);
  ctx.fillText("REMAINING BALANCE", pad, y);
  if (strikeBill) strikeCanvasText(ctx, "REMAINING BALANCE", pad, y);
  ctx.textAlign = "right";
  ctx.fillStyle = inkC.ink;
  qCanvasFont(ctx, "700", 22);
  ctx.fillText(money(split.balance), W - pad, y);
  if (strikeBill) strikeCanvasText(ctx, money(split.balance), W - pad, y);
  ctx.textAlign = "left";
  var bottom = y + ((ctx.measureText(money(split.balance)).actualBoundingBoxDescent) || 6);

  if (noteLines.length) {
    y = bottom + 16;
    ctx.strokeStyle = inkC.line; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - pad, y); ctx.stroke();
    y += 30;
    ctx.fillStyle = inkC.muted;
    qCanvasFont(ctx, "400", 17);
    noteLines.forEach(function (ln) {
      ctx.fillText(ln, pad, y);
      bottom = y + ((ctx.measureText(ln).actualBoundingBoxDescent) || 5);
      y += 26;
    });
  }

  /* The sheet was sized from an estimate, which left a band of empty paper
     under the last line. The brand block starts at the top inset, so the
     bottom keeps that same margin. */
  var fitted = Math.ceil(bottom + pad);
  if (fitted < H) {
    var trimmed = createCanvas();
    trimmed.width = canvas.width;
    trimmed.height = Math.round(fitted * scale);
    trimmed.getContext("2d").drawImage(
      canvas,
      0, 0, canvas.width, trimmed.height,
      0, 0, canvas.width, trimmed.height
    );
    return trimmed;
  }
  return canvas;
}

  return {
    Q_IMG: Q_IMG,
    renderPreviewHtml: renderPreviewHtml,
    drawCanvas: drawCanvas,
    quoteRows: function (q) { return quoteRows(q, deps.findProduct); },
    quoteColorLines: quoteColorLines,
    quoteColorText: quoteColorText,
    formatQuoteDate: formatQuoteDate,
    quoteDiscountIsMoney: quoteDiscountIsMoney,
    quoteColumns: quoteColumns,
    quoteColumnBoxes: quoteColumnBoxes,
    quotePreviewCell: quotePreviewCell,
    quoteNameColumnWidth: quoteNameColumnWidth,
    quoteLayout: quoteLayout,
    quoteAmountBoxes: quoteAmountBoxes,
    wrapQuoteName: wrapQuoteName,
    quotePreviewCharges: quotePreviewCharges,
    quotePaidGroup: quotePaidGroup,
    lineDiscountText: lineDiscountText,
    qImgFont: qImgFont,
    qCanvasFont: qCanvasFont,
    resetFontCache: resetFontCache,
  };
}
