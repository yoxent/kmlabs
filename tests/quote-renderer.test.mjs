import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createQuoteRenderer } from "../lib/quote-renderer.mjs";

function stubDeps(overrides) {
  return {
    lineColorParts: () => [],
    lineProduction: (line) => (line && line.production) || "",
    linePrintShown: (line) => {
      if (!line) return "";
      const list = Array.isArray(line.printTexts) ? line.printTexts : [];
      if (list.length) {
        return list
          .map((row) => row && String(row.text || "").trim())
          .filter(Boolean)
          .join(" / ");
      }
      return typeof line.printText === "string" ? line.printText.trim() : "";
    },
    tightUnits: (text) => String(text || ""),
    quoteDisplayNumber: (q) => (q && q.number) || "KM00001",
    createCanvas: () => fakeCanvas(),
    getLogo: () => null,
    ...overrides,
  };
}

function fakeCanvas() {
  const ctx = {
    font: "",
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    textAlign: "left",
    textBaseline: "alphabetic",
    measureText(text) {
      const w = String(text || "").length * 8;
      return {
        width: w,
        actualBoundingBoxAscent: 10,
        actualBoundingBoxDescent: 3,
      };
    },
    fillRect() {},
    fillText() {},
    stroke() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    save() {},
    restore() {},
    clip() {},
    arc() {},
    drawImage() {},
    scale() {},
  };
  return {
    width: 0,
    height: 0,
    getContext() {
      return ctx;
    },
  };
}

function sampleQuote(overrides) {
  return {
    number: "KM00042",
    date: "2026-12-04",
    buyer: "Ada Buyer",
    showNumber: true,
    showDiscount: true,
    showProduction: true,
    showColors: true,
    showPrint: true,
    showNotes: true,
    showSpecialRequest: true,
    showPayments: true,
    packing: 0,
    rushFee: 0,
    shipping: 0,
    notes: "Lead time note",
    payments: [],
    specialRequests: [],
    lines: [
      {
        id: "l1",
        name: "Case",
        qty: 2,
        unitPrice: 100,
        discountMode: "pct",
        discountPct: 10,
        discountAmount: 0,
        production: "PLA 20g · 30min",
        colors: [],
        colorways: [],
        printText: "Hello",
      },
    ],
    ...overrides,
  };
}

test("createQuoteRenderer is the sole export", async () => {
  const src = await readFile(new URL("../lib/quote-renderer.mjs", import.meta.url), "utf8");
  assert.match(src, /export function createQuoteRenderer/);
  assert.doesNotMatch(src, /^export (?!function createQuoteRenderer)/m);
});

test("qImgFont uses headless fallback when there is no document", () => {
  const r = createQuoteRenderer(stubDeps());
  r.resetFontCache();
  const font = r.qImgFont("600", 16);
  assert.match(font, /^600 16px .+/);
  assert.notEqual(font, "600 16px ");
});

test("qImgFont follows --font-sans when document exists", () => {
  const r = createQuoteRenderer(stubDeps());
  const prevDoc = globalThis.document;
  const prevGcs = globalThis.getComputedStyle;
  try {
    globalThis.document = { documentElement: {} };
    globalThis.getComputedStyle = () => ({
      getPropertyValue: (prop) => (prop === "--font-sans" ? '"Test Face", serif' : ""),
    });
    r.resetFontCache();
    const font = r.qImgFont("600", 16);
    assert.match(font, /Test Face/);
  } finally {
    if (prevDoc === undefined) {
      delete globalThis.document;
    } else {
      globalThis.document = prevDoc;
    }
    if (prevGcs === undefined) {
      delete globalThis.getComputedStyle;
    } else {
      globalThis.getComputedStyle = prevGcs;
    }
    r.resetFontCache();
  }
});

test("qImgFont keeps weight and pixel size in the CSS font string", () => {
  const r = createQuoteRenderer(stubDeps());
  assert.match(r.qImgFont("700", 40), /^700 40px /);
});

test("quoteColumns hides discount and widens for money discounts", () => {
  const r = createQuoteRenderer(stubDeps());
  const withDisc = r.quoteColumns(true, false);
  assert.ok(withDisc.some((c) => c.key === "discount"));
  const noDisc = r.quoteColumns(false, false);
  assert.ok(!noDisc.some((c) => c.key === "discount"));
  const nameNo = noDisc.find((c) => c.key === "name");
  const nameYes = withDisc.find((c) => c.key === "name");
  assert.ok(nameNo.frac > nameYes.frac);
  const money = r.quoteColumns(true, true);
  const disc = money.find((c) => c.key === "discount");
  assert.equal(disc.frac, 0.15);
});

test("quoteDiscountIsMoney only when showDiscount and amount mode", () => {
  const r = createQuoteRenderer(stubDeps());
  assert.equal(r.quoteDiscountIsMoney(sampleQuote({ showDiscount: false })), false);
  assert.equal(r.quoteDiscountIsMoney(sampleQuote()), false);
  assert.equal(
    r.quoteDiscountIsMoney(
      sampleQuote({
        lines: [
          {
            id: "l1",
            name: "Case",
            qty: 1,
            unitPrice: 50,
            discountMode: "amount",
            discountAmount: 5,
            discountPct: 0,
          },
        ],
      }),
    ),
    true,
  );
});

test("renderPreviewHtml carries columns, buyer, fees labels, and notes", () => {
  const r = createQuoteRenderer(stubDeps());
  const html = r.renderPreviewHtml(sampleQuote());
  assert.match(html, /KM Labs PH/);
  assert.match(html, /Ada Buyer/);
  assert.match(html, /KM00042/);
  assert.match(html, /qtable/);
  assert.match(html, />#</);
  assert.match(html, /Discount/);
  assert.match(html, /Case/);
  assert.match(html, /Hello/);
  assert.match(html, /PLA 20g/);
  assert.match(html, /Down payment/);
  assert.match(html, /Remaining balance/);
  assert.match(html, /Lead time note/);
});

test("show flags gate preview content", () => {
  const r = createQuoteRenderer(stubDeps());
  const hidden = r.renderPreviewHtml(
    sampleQuote({
      showNumber: false,
      showDiscount: false,
      showProduction: false,
      showColors: false,
      showPrint: false,
      showNotes: false,
    }),
  );
  assert.match(hidden, /is-hidden/);
  assert.doesNotMatch(hidden, /Discount/);
  assert.doesNotMatch(hidden, /PLA 20g/);
  assert.doesNotMatch(hidden, /Hello/);
  assert.doesNotMatch(hidden, /Lead time note/);
});

test("color lines stay one set per line in HTML", () => {
  const r = createQuoteRenderer(
    stubDeps({
      lineColorParts: () => [
        { key: "a", label: "Case", materialId: "m1" },
        { key: "b", label: "Lid", materialId: "m2" },
      ],
    }),
  );
  const q = sampleQuote({
    lines: [
      {
        id: "l1",
        name: "Kit",
        qty: 3,
        unitPrice: 10,
        discountMode: "pct",
        discountPct: 0,
        production: "",
        colorways: [
          {
            id: "w1",
            qty: 2,
            colors: [
              { part: "a", name: "Red", hex: "#f00", colorId: "c1", materialId: "m1" },
              { part: "b", name: "Blue", hex: "#00f", colorId: "c2", materialId: "m2" },
            ],
          },
          {
            id: "w2",
            qty: 1,
            colors: [
              { part: "a", name: "Green", hex: "#0f0", colorId: "c3", materialId: "m1" },
              { part: "b", name: "Yellow", hex: "#ff0", colorId: "c4", materialId: "m2" },
            ],
          },
        ],
      },
    ],
  });
  const lines = r.quoteColorLines(q.lines[0]);
  assert.equal(lines.length, 2);
  assert.match(lines[0], /×2/);
  assert.match(lines[1], /×1/);
  const html = r.renderPreviewHtml(q);
  assert.match(html, /qcolors/);
  const spans = html.match(/class="qprod qcolors"/g) || [];
  assert.equal(spans.length, 2);
});

test("formatQuoteDate and drawCanvas run without throwing", () => {
  const r = createQuoteRenderer(stubDeps());
  assert.equal(r.formatQuoteDate("2026-12-04"), "4 Dec 2026");
  const canvas = r.drawCanvas(sampleQuote(), { scale: 1 });
  assert.ok(canvas);
  assert.ok(canvas.width > 0);
  assert.ok(canvas.height > 0);
});
