/**
 * One-shot: replace inlined buyer-image paint in webapp/index.html with
 * createQuoteRenderer wrappers. Safe to re-run only on a tree that still has
 * the full inlined bodies (checks for a marker).
 */
import { readFileSync, writeFileSync } from "fs";

const path = "webapp/index.html";
let html = readFileSync(path, "utf8");
if (html.includes("function getQuoteRenderer(")) {
  console.log("already wired");
  process.exit(0);
}

function sliceFn(startHint) {
  const idx = html.indexOf(startHint);
  if (idx < 0) throw new Error("missing " + startHint);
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
      i++;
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
      if (depth === 0) return { start: idx, end: i + 1, src: html.slice(idx, i + 1) };
    }
  }
  throw new Error("unclosed " + startHint);
}

function replaceFn(startHint, replacement) {
  const { start, end } = sliceFn(startHint);
  html = html.slice(0, start) + replacement + html.slice(end);
}

/* Early charge helpers → thin wrappers (lazy renderer). */
replaceFn(
  "  function quotePreviewCharges(q) {",
  `  function quotePreviewCharges(q) {
    return getQuoteRenderer().quotePreviewCharges(q);
  }`,
);
replaceFn(
  "  function quoteChargeBlockHtml(line, settled) {",
  `  function quoteChargeBlockHtml(line, settled) {
    /* Charge HTML lives inside createQuoteRenderer; preview calls it there. */
    return getQuoteRenderer().renderPreviewHtml
      ? (function () { throw new Error("quoteChargeBlockHtml is internal to quote-renderer"); })()
      : "";
  }`,
);

/* quoteChargeBlockHtml was only used by renderQuotePreview - which is now in the module.
   Production might not call it. Grep - if only preview used it, we can remove the stub
   and leave no blob function. Safer: delete entirely if unused after extract. */

html = html.replace(
  `  function quoteChargeBlockHtml(line, settled) {
    /* Charge HTML lives inside createQuoteRenderer; preview calls it there. */
    return getQuoteRenderer().renderPreviewHtml
      ? (function () { throw new Error("quoteChargeBlockHtml is internal to quote-renderer"); })()
      : "";
  }`,
  "",
);

replaceFn(
  "  function quotePaidGroup(q) {",
  `  function quotePaidGroup(q) {
    return getQuoteRenderer().quotePaidGroup(q);
  }`,
);

replaceFn(
  "  function quoteRows(q) {",
  `  function quoteRows(q) {
    return getQuoteRenderer().quoteRows(q);
  }`,
);
replaceFn(
  "  function quoteColorLines(l) {",
  `  function quoteColorLines(l) {
    return getQuoteRenderer().quoteColorLines(l);
  }`,
);
replaceFn(
  "  function quoteColorText(l) {",
  `  function quoteColorText(l) {
    return getQuoteRenderer().quoteColorText(l);
  }`,
);
replaceFn(
  "  function formatQuoteDate(iso) {",
  `  function formatQuoteDate(iso) {
    return getQuoteRenderer().formatQuoteDate(iso);
  }`,
);
replaceFn(
  "  function renderQuotePreview() {",
  `  function renderQuotePreview() {
    if (!qEls.qPreview) return;
    qEls.qPreview.innerHTML = getQuoteRenderer().renderPreviewHtml(ensureCurrentQuote());
  }`,
);

/* Shared layout + canvas block: from Q_IMG through drawQuoteCanvas. */
const qImgStart = html.indexOf("  var Q_IMG = { w: 1000, scale: 2, pad: 56 };");
if (qImgStart < 0) throw new Error("Q_IMG missing");
const draw = sliceFn("  function drawQuoteCanvas(q, opts) {");
const bridge = `
  /* Buyer-image paint lives in lib/quote-renderer.mjs (Phase 2 #8). */
  var quoteRenderer = null;
  function getQuoteRenderer() {
    if (!quoteRenderer) {
      quoteRenderer = createQuoteRenderer({
        lineColorParts: lineColorParts,
        lineProduction: lineProduction,
        linePrintShown: linePrintShown,
        tightUnits: tightUnits,
        quoteDisplayNumber: quoteDisplayNumber,
        createCanvas: function () { return document.createElement("canvas"); },
        getLogo: function () { return quoteLogoImg; }
      });
    }
    return quoteRenderer;
  }
  var Q_IMG = { w: 1000, scale: 2, pad: 56 };
  function quoteDiscountIsMoney(q) { return getQuoteRenderer().quoteDiscountIsMoney(q); }
  function quoteColumns(showDiscount, moneyDiscount) {
    return getQuoteRenderer().quoteColumns(showDiscount, moneyDiscount);
  }
  function quoteColumnBoxes(contentW, showDiscount, moneyDiscount) {
    return getQuoteRenderer().quoteColumnBoxes(contentW, showDiscount, moneyDiscount);
  }
  function quoteNameColumnWidth(contentW, showDiscount, moneyDiscount) {
    return getQuoteRenderer().quoteNameColumnWidth(contentW, showDiscount, moneyDiscount);
  }
  function quoteLayout(contentW, showDiscount, moneyDiscount) {
    return getQuoteRenderer().quoteLayout(contentW, showDiscount, moneyDiscount);
  }
  function quoteAmountBoxes(boxes, unitText, totalText, measure, discountText) {
    return getQuoteRenderer().quoteAmountBoxes(boxes, unitText, totalText, measure, discountText);
  }
  function wrapQuoteName(ctx, text, maxW, maxLines) {
    return getQuoteRenderer().wrapQuoteName(ctx, text, maxW, maxLines);
  }
  var quoteLogoImg = new Image();
  quoteLogoImg.src = "/logo.png";
  function quoteLogoReady() {
    if (quoteLogoImg.complete) return Promise.resolve();
    return new Promise(function (resolve) {
      quoteLogoImg.addEventListener("load", function () { resolve(); }, { once: true });
      quoteLogoImg.addEventListener("error", function () { resolve(); }, { once: true });
    });
  }
  function drawQuoteCanvas(q, opts) {
    return getQuoteRenderer().drawCanvas(q, opts);
  }
`;

html = html.slice(0, qImgStart) + bridge + html.slice(draw.end);

/* Q_IMG should sync from renderer once created — keep local constant matching module. */
writeFileSync(path, html);
console.log("wired webapp/index.html");
