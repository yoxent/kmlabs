import { readFileSync, writeFileSync } from "fs";

const html = readFileSync("webapp/index.html", "utf8");

function sliceFn(startHint) {
  const idx = html.indexOf(startHint);
  if (idx < 0) throw new Error("missing " + startHint);
  /* startHint includes the opening `{` of the function body. */
  let i = idx + startHint.length;
  let depth = 1;
  let inStr = null;
  let escape = false;
  for (; i < html.length; i++) {
    const c = html[i];
    const next = html[i + 1];
    if (inStr) {
      if (escape) {
        escape = false;
        continue;
      }
      if (c === "\\") {
        escape = true;
        continue;
      }
      if (c === inStr) inStr = null;
      continue;
    }
    if (c === "/" && next === "*") {
      i += 2;
      while (i < html.length && !(html[i] === "*" && html[i + 1] === "/")) i++;
      i++; /* skip closing / */
      continue;
    }
    if (c === "/" && next === "/") {
      while (i < html.length && html[i] !== "\n") i++;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      inStr = c;
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return html.slice(idx, i + 1);
    }
  }
  throw new Error("unclosed " + startHint);
}

function dedent(fnSrc) {
  return fnSrc.replace(/^[ ]{2}/gm, "");
}

const Q_IMG = "var Q_IMG = { w: 1000, scale: 2, pad: 56 };";
const Q_COLS = `var Q_COLS = [
  { key: "index",    label: "#",          frac: 0.03, align: "right" },
  { key: "name",     label: "Item",       frac: 0.41, align: "left"  },
  { key: "qty",      label: "Qty",        frac: 0.05, align: "right" },
  { key: "unit",     label: "Unit price", frac: 0.15, align: "right" },
  { key: "discount", label: "Discount",   frac: 0.09, align: "right" },
  { key: "total",    label: "Line total", frac: 0.15, align: "right" }
];
var Q_DISCOUNT_MONEY_FRAC = 0.15;
var Q_GUTTER = 0.03;`;

const names = [
  ["quotePreviewCharges", "  function quotePreviewCharges(q) {"],
  ["quoteChargeBlockHtml", "  function quoteChargeBlockHtml(line, settled) {"],
  ["quotePaidGroup", "  function quotePaidGroup(q) {"],
  ["quoteRows", "  function quoteRows(q) {"],
  ["quoteColorLines", "  function quoteColorLines(l) {"],
  ["quoteColorText", "  function quoteColorText(l) {"],
  ["formatQuoteDate", "  function formatQuoteDate(iso) {"],
  ["quoteDiscountIsMoney", "  function quoteDiscountIsMoney(q) {"],
  ["quoteColumns", "  function quoteColumns(showDiscount, moneyDiscount) {"],
  ["quotePreviewCell", "  function quotePreviewCell(col, row, q, rowIndex) {"],
  ["quoteColumnBoxes", "  function quoteColumnBoxes(contentW, showDiscount, moneyDiscount) {"],
  ["qImgFont", "  function qImgFont(weight, size) {"],
  ["qCanvasFont", "  function qCanvasFont(ctx, weight, size) {"],
  ["wrapQuoteName", "  function wrapQuoteName(ctx, text, maxW, maxLines) {"],
  ["quoteNameColumnWidth", "  function quoteNameColumnWidth(contentW, showDiscount, moneyDiscount) {"],
  ["quoteLayout", "  function quoteLayout(contentW, showDiscount, moneyDiscount) {"],
  ["quoteAmountBoxes", "  function quoteAmountBoxes(boxes, unitText, totalText, measure, discountText) {"],
  ["strikeCanvasText", "  function strikeCanvasText(ctx, text, x, y) {"],
  ["drawQuoteCanvas", "  function drawQuoteCanvas(q, opts) {"],
];

const bodies = names.map(([, hint]) => dedent(sliceFn(hint)));

let render = dedent(sliceFn("  function renderQuotePreview() {"));
render = render
  .replace("function renderQuotePreview() {", "function renderPreviewHtml(q) {")
  .replace("var q = ensureCurrentQuote();\n", "")
  .replace(/qEls\.qPreview\.innerHTML = html;/, "return html;");

let draw = bodies[bodies.length - 1];
draw = draw
  .replace(/document\.createElement\("canvas"\)/g, "createCanvas()")
  .replace(/quoteLogoImg/g, "logo")
  .replace(
    "function drawQuoteCanvas(q, opts) {\n  opts = opts || {};",
    "function drawCanvas(q, opts) {\n  opts = opts || {};\n  var logo = getLogo();",
  )
  .replace(
    "if (logo.complete && logo.naturalWidth)",
    "if (logo && logo.complete && logo.naturalWidth)",
  );
bodies[bodies.length - 1] = draw;

const layoutIdx = names.findIndex((x) => x[0] === "quoteLayout");
bodies[layoutIdx] = bodies[layoutIdx].replace(
  'document.createElement("canvas")',
  "createCanvas()",
);

const header = `/**
 * Buyer-image dual paint: HTML preview string + canvas PNG.
 * Export surface locked: createQuoteRenderer only (prebuild auto-imports every export).
 */
import { esc, money, nf } from "./dom.mjs";
import {
  num,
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
} from "./shop-model.mjs";
import { colorwaySetsFor } from "./domain-colorways.mjs";

export function createQuoteRenderer(deps) {
  deps = deps || {};
  function lineColorParts(l) { return deps.lineColorParts(l); }
  function lineProduction(line) { return deps.lineProduction(line); }
  function linePrintShown(line) { return deps.linePrintShown(line); }
  function tightUnits(text) { return deps.tightUnits(text); }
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

${Q_IMG}
${Q_COLS}
`;

const middle = bodies.slice(0, -1).join("\n\n") + "\n\n" + render + "\n\n" + draw;

const footer = `
  return {
    Q_IMG: Q_IMG,
    renderPreviewHtml: renderPreviewHtml,
    drawCanvas: drawCanvas,
    quoteRows: quoteRows,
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
  };
}
`;

const out = header + "\n" + middle + "\n" + footer;
writeFileSync("lib/quote-renderer.mjs", out);
console.log("wrote lib/quote-renderer.mjs", out.length, "bytes");
