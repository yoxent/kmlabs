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

test("the paper prints the colour's live name and hex, not the stored copy", () => {
  const parts = [{ key: "case", label: "Shell", materialId: "pla" }];
  const spools = [
    { id: "pla", name: "PLA", colors: [{ id: "c1", name: "Black Charcoal", hex: "#101010" }] },
  ];
  const renderer = createQuoteRenderer(stubDeps({
    lineColorParts: () => parts,
    findFilament: (id) => spools.find((f) => f.id === id) || null,
  }));
  const rows = renderer.quoteRows({
    lines: [{
      id: "l1",
      name: "Case",
      qty: 1,
      unitPrice: 100,
      colors: [{ part: "case", materialId: "pla", colorId: "c1", name: "Black", hex: "#342e2e" }],
    }],
  });
  assert.match(rows[0].colors, /Black Charcoal/);
  assert.doesNotMatch(rows[0].colors, /\bBlack\b(?! Charcoal)/);
});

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
  assert.match(html, /class="qtotal-lab" colspan="2">TOTAL</);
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

/* Records every baseline and every full-width rule, so the drawn sheet can be
   measured after the fact. A hairline that sits on a line of text shows up as a
   small gap here. */
function gapCanvas(log) {
  const ctx = {
    font: "",
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    textAlign: "left",
    textBaseline: "alphabetic",
    measureText(text) {
      return {
        width: String(text || "").length * 8,
        actualBoundingBoxAscent: 10,
        actualBoundingBoxDescent: 3,
      };
    },
    fillRect() {},
    fillText(text, x, y) { log.push({ kind: "text", text: String(text), y }); },
    beginPath() { this._from = null; },
    moveTo(x, y) { this._from = { x: x, y: y }; },
    lineTo(x, y) {
      /* Full-width rules only: a strike-through is a short line of its own. */
      if (this._from && this._from.y === y && Math.abs(x - this._from.x) >= 400) {
        log.push({ kind: "rule", y: y });
      }
    },
    stroke() {},
    closePath() {},
    save() {},
    restore() {},
    clip() {},
    arc() {},
    drawImage() {},
    scale() {},
  };
  return { width: 0, height: 0, getContext: () => ctx };
}

test("no rule crowds the text above or below it in the PNG", () => {
  const log = [];
  const r = createQuoteRenderer(stubDeps({ createCanvas: () => gapCanvas(log) }));
  r.drawCanvas(
    sampleQuote({
      packing: 120,
      rushFee: 60,
      shipping: 80,
      payments: [{ id: "p1", amount: 500, date: "2026-12-05" }],
      specialRequests: [{ id: "s1", label: "Rush job", amount: 50 }],
    }),
    { scale: 1 },
  );
  const rules = log.filter((e) => e.kind === "rule");
  const texts = log.filter((e) => e.kind === "text");
  assert.ok(rules.length >= 3, "the sheet draws its rules (" + rules.length + ")");
  const ASCENT = 10;
  const DESCENT = 3;
  const GAP = 8;
  for (const rule of rules) {
    for (const t of texts) {
      if (t.y <= rule.y) {
        assert.ok(
          rule.y - (t.y + DESCENT) >= GAP,
          `rule at ${rule.y} crowds "${t.text}" above it`,
        );
      } else {
        assert.ok(
          (t.y - ASCENT) - rule.y >= GAP,
          `rule at ${rule.y} crowds "${t.text}" below it`,
        );
      }
    }
  }
});

test("formatQuoteDate and drawCanvas run without throwing", () => {
  const r = createQuoteRenderer(stubDeps());
  assert.equal(r.formatQuoteDate("2026-12-04"), "4 Dec 2026");
  const canvas = r.drawCanvas(sampleQuote(), { scale: 1 });
  assert.ok(canvas);
  assert.ok(canvas.width > 0);
  assert.ok(canvas.height > 0);
});

/* The PNG draws item names from the name column's left edge. The paper's shared
   `th,td` rule right-aligns every cell, so the name cell has to say left or the
   two copies of the same paper disagree: names right on screen, left in the image. */
test("the paper's item column is left-aligned, as the PNG draws it", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const rule = html.match(/\.qpaper table\.qtable td\.qname\{([^}]*)\}/);
  assert.ok(rule, "the name cell rule exists");
  assert.match(rule[1], /text-align:left/, "names read from the left");
  /* The gutter rides on the right of each cell, so the text starts at the
     image's column edge instead of 12px inside it. */
  assert.match(html, /\.qpaper table\.qtable th\{[^}]*padding:0 3% 9px 0/, "the header keeps the 3% gutter on its right");
  assert.match(html, /\.qpaper table\.qtable td\{[^}]*padding:9px 3% 9px 0/, "the cells keep it too");
  assert.match(
    html,
    /\.qpaper table\.qtable th:last-child,\.qpaper table\.qtable td:last-child\{padding-right:0\}/,
    "the last column ends the sheet, with no gutter after it",
  );
  assert.match(html, /th,td\{text-align:right/, "the shared rule still right-aligns the amounts");
  /* First-child left beats the shop sheet's bare right, so "#" sits on the
     hairline the way the PNG draws it at the index column's left. */
  assert.match(
    html,
    /\.qpaper table\.qtable thead th:first-child,\s*\.qpaper table\.qtable tbody td:first-child\{text-align:left\}/,
    "the # column stays left on the paper",
  );
});

test("the # column is left on the paper and in the image", () => {
  const r = createQuoteRenderer(stubDeps());
  const boxes = r.quoteColumnBoxes(888, false, false).boxes;
  const index = boxes.find((b) => b.key === "index");
  assert.equal(index.align, "left", "the shared column model is left");
  const html = r.renderPreviewHtml(sampleQuote());
  assert.match(html, /<th>#<\/th>/, "the header has no right-align class");
  assert.match(html, /<td>1<\/td>/, "the row index has no right-align class");
  const drawn = [];
  createQuoteRenderer(stubDeps({ createCanvas: () => recordingCanvas(drawn) }))
    .drawCanvas(sampleQuote(), { scale: 1 });
  const mark = drawn.find((d) => d.text === "#");
  assert.ok(mark, "the image draws the # header");
  assert.equal(mark.align, "left", "the image's # is left-aligned");
  /* Index column left edge is pad (56) + 0 — was pad + index.width when right. */
  assert.ok(mark.x != null && mark.x <= 60, "the # sits at the content left, not the column's right");
});

/* The paper used to declare only the image's raw shares and let the browser
   spread the spare 12% equally: Item 58%, Line total 16.5%. The image gives the
   spare to its last column: Item 53%, Line total 11.8%. Each paper column now
   carries its image column plus the gutter after it, so every column starts at
   the image's own left edge, and the last column takes the rest. */
test("the paper's columns start where the image's columns start", () => {
  const r = createQuoteRenderer(stubDeps());
  const contentW = r.Q_IMG.w - r.Q_IMG.pad * 2;
  for (const discount of [false, true]) {
    const html = r.renderPreviewHtml(sampleQuote({ showDiscount: discount }));
    const group = html.match(/<table class="qtable"><colgroup>([\s\S]*?)<\/colgroup>/)[1];
    const widths = [...group.matchAll(/width:([\d.]+)%/g)].map((m) => Number(m[1]));
    const boxes = r.quoteColumnBoxes(contentW, discount, false).boxes;
    assert.equal(widths.length, boxes.length - 1, "every column but the last sets its width");
    let paperLeft = 0;
    boxes.forEach((b, i) => {
      const imageLeft = (b.left / contentW) * 100;
      assert.ok(
        Math.abs(paperLeft - imageLeft) < 0.4,
        `${b.key} starts at ${imageLeft.toFixed(1)}% in the image and ${paperLeft.toFixed(1)}% on the paper`,
      );
      paperLeft += widths[i] || 0;
    });
    assert.ok(paperLeft > 80 && paperLeft < 92, "the last column starts where the image's does");
  }
});

/* A blank buyer must read the same on the paper and in the image. The paper
   printed "Buyer name" and the PNG drew "Buyer", so the same draft looked like
   two different documents. */
test("the paper and the image share one buyer placeholder, drawn muted", () => {
  const html = createQuoteRenderer(stubDeps()).renderPreviewHtml(sampleQuote({ buyer: "" }));
  assert.match(html, /<span class="ph">Buyer name<\/span>/, "the paper says Buyer name");
  const drawn = [];
  const r = createQuoteRenderer(stubDeps({ createCanvas: () => recordingCanvas(drawn) }));
  r.drawCanvas(sampleQuote({ buyer: "" }), { scale: 1 });
  assert.ok(drawn.some((d) => d.text === "Buyer name"), "the image draws Buyer name too");
  assert.equal(drawn.some((d) => d.text === "Buyer"), false, "no second placeholder");
  /* Muted ink, as the paper's <span class="ph"> has: a draft must not look
     filled in. A real name keeps the full buyer ink. */
  const placeholder = drawn.find((d) => d.text === "Buyer name");
  assert.equal(placeholder.fill, "#64748b", "the placeholder is muted");
  const named = [];
  createQuoteRenderer(stubDeps({ createCanvas: () => recordingCanvas(named) }))
    .drawCanvas(sampleQuote({ buyer: "Ada Buyer" }), { scale: 1 });
  assert.equal(named.find((d) => d.text === "Ada Buyer").fill, "#0f172a", "a real name keeps full ink");
});

/* A fake <html> for the renderer's theme read: its tokens answer
   getComputedStyle, and its `dark` class can be on. `tokens` is one map, or
   `{ light, dark }` when the two themes differ. */
function fakeDocument(initial, tokens) {
  const classes = new Set(initial);
  globalThis.document = {
    documentElement: {
      classList: {
        contains: (name) => classes.has(name),
        remove: (name) => classes.delete(name),
        add: (name) => classes.add(name),
      },
    },
  };
  globalThis.getComputedStyle = () => ({
    getPropertyValue: (name) => {
      const map = tokens.light ? (classes.has("dark") ? tokens.dark : tokens.light) : tokens;
      return map[name] || "";
    },
  });
  return classes;
}
function restoreDocument() {
  delete globalThis.document;
  delete globalThis.getComputedStyle;
}

/* The image's ink and muted greys come from the shop theme, so a pasted PNG
   matches the paper on screen. The old hexes stay as the fallback for Node,
   which has no document and never draws a pixel. */
test("the image takes its greys from the shop theme", () => {
  const tokens = {
    "--ink": "rgb(10, 20, 30)",
    "--ink-2": "rgb(40, 50, 60)",
    "--km-muted": "rgb(110, 120, 130)",
    "--line": "rgb(150, 160, 170)",
    "--line-2": "rgb(190, 200, 210)",
  };
  fakeDocument([], tokens);
  const drawn = [];
  const r = createQuoteRenderer(stubDeps({ createCanvas: () => recordingCanvas(drawn) }));
  try {
    r.resetFontCache();
    r.drawCanvas(sampleQuote({ buyer: "Ada Buyer" }), { scale: 1 });
    /* Two rows, so the hairline between them is drawn as well. */
    const two = sampleQuote({ buyer: "Ada Buyer" });
    two.lines = [two.lines[0], { ...two.lines[0], id: "l2", name: "Second" }];
    r.drawCanvas(two, { scale: 1 });
    assert.equal(drawn.find((d) => d.text === "Ada Buyer").fill, tokens["--ink"], "ink follows --ink");
    assert.equal(drawn.find((d) => d.text === "Case").fill, tokens["--ink-2"], "item names follow --ink-2");
    assert.equal(
      drawn.find((d) => d.text === "PREPARED FOR").fill,
      tokens["--km-muted"],
      "muted follows --km-muted",
    );
    const stroke = (color) => drawn.some((d) => d.kind === "stroke" && d.color === color);
    assert.ok(stroke(tokens["--line"]), "the header and balance rules follow --line");
    assert.ok(stroke(tokens["--line-2"]), "the row hairline follows --line-2");
  } finally {
    restoreDocument();
  }
});

/* The sheet is always white, so the image must take the light theme's ink even
   when the app is in dark mode. In dark mode the ink is near-white, and the
   image drew white on white: the preview looked empty. The dark class is off
   only for the read and must be put back. */
test("the image is a white sheet in dark mode too", () => {
  const light = { "--ink": "rgb(10, 20, 30)", "--ink-2": "rgb(40, 50, 60)", "--km-muted": "rgb(110, 120, 130)" };
  const dark = { "--ink": "rgb(250, 250, 250)", "--ink-2": "rgb(240, 240, 240)", "--km-muted": "rgb(200, 200, 200)" };
  const classes = fakeDocument(["dark"], { light, dark });
  const drawn = [];
  const r = createQuoteRenderer(stubDeps({ createCanvas: () => recordingCanvas(drawn) }));
  try {
    r.resetFontCache();
    r.drawCanvas(sampleQuote({ buyer: "Ada Buyer" }), { scale: 1 });
    assert.equal(drawn.find((d) => d.text === "Ada Buyer").fill, light["--ink"], "the image keeps dark ink");
    assert.ok(classes.has("dark"), "the page is still in dark mode");
  } finally {
    restoreDocument();
    r.resetFontCache();
  }
});

/* The paper draws item names and line totals at the regular weight (the shared
   `.qpaper` face) and a fee line's label at the mid weight. The image used 600
   and 400, so the same sheet read heavier in one and lighter in the other. */
test("the image draws names, line totals and fee labels at the paper's weights", () => {
  const drawn = [];
  const r = createQuoteRenderer(stubDeps({ createCanvas: () => recordingCanvas(drawn) }));
  r.drawCanvas(sampleQuote({ packing: 120 }), { scale: 1 });
  const font = (text) => {
    const hit = drawn.find((d) => d.text === text);
    assert.ok(hit, `${text} is drawn`);
    return hit.font;
  };
  assert.match(font("Case"), /^400 /, "item names are regular, as the paper draws them");
  assert.match(font("\u20b1180.00"), /^400 /, "line totals are regular too");
  assert.match(font("Packing"), /^500 /, "a fee label is mid weight, as the paper draws it");
});

/* A canvas that records every draw with the alignment it was drawn in. */
function recordingCanvas(drawn) {
  const ctx = {
    font: "",
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    textAlign: "left",
    textBaseline: "alphabetic",
    measureText: (text) => ({
      width: String(text || "").length * 8,
      actualBoundingBoxAscent: 10,
      actualBoundingBoxDescent: 3,
    }),
    fillRect() {},
    fillText(text, x, y) {
      drawn.push({ text: String(text), x, y, align: this.textAlign, fill: this.fillStyle, font: this.font });
    },
    stroke() {
      drawn.push({ kind: "stroke", color: this.strokeStyle, width: this.lineWidth });
    },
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
  return { width: 0, height: 0, getContext: () => ctx };
}

/* The other half of that pair: the image must draw the name at the name column's
   left edge, with left alignment. A right-aligned or right-edge draw would make
   the PNG disagree with the paper again, and the CSS pin would not see it. */
test("the PNG draws item names at the name column's left edge", () => {
  const drawn = [];
  const r = createQuoteRenderer(stubDeps({ createCanvas: () => recordingCanvas(drawn) }));
  r.drawCanvas(sampleQuote(), { scale: 1 });
  const boxes = r.quoteColumnBoxes(r.Q_IMG.w - r.Q_IMG.pad * 2, true, false);
  const nameLeft = r.Q_IMG.pad + boxes.boxes.find((b) => b.key === "name").left;
  const name = drawn.find((d) => d.text === "Case");
  assert.ok(name, "the item name is drawn");
  assert.equal(name.align, "left", "names read from the left");
  assert.equal(name.x, nameLeft, "at the name column's left edge");
});

/* One TOTAL line holds both numbers: the item count under the Qty column and the
   grand total on the Total column's edge. It is a one-row table with the item
   table's columns, because a full-width row cannot land on those edges. */
test("the paper's TOTAL row carries the count and the grand total", () => {
  const r = createQuoteRenderer(stubDeps());
  const html = r.renderPreviewHtml(sampleQuote());
  assert.match(html, /<table class="qtotal"><colgroup>/, "one row, the item table's columns");
  assert.match(
    html,
    /<td class="qtotal-lab" colspan="2">TOTAL<\/td><td class="r qtotal-qty">2<\/td>/,
    "the count sits in the Qty cell",
  );
  assert.match(
    html,
    /<td class="r qtotal-val" colspan="3">\u20b1180\.00<\/td>/,
    "the amount ends on the Total column and spans the columns left of it",
  );
  assert.equal(html.includes("Total qty"), false, "the separate Total qty row is gone");
  assert.equal(html.includes("qsum"), false, "no old sum row");
});

test("the PNG draws the count and the total on one TOTAL line", () => {
  const drawn = [];
  const r = createQuoteRenderer(stubDeps({ createCanvas: () => recordingCanvas(drawn) }));
  r.drawCanvas(sampleQuote(), { scale: 1 });
  const boxes = r.quoteColumnBoxes(r.Q_IMG.w - r.Q_IMG.pad * 2, true, false);
  const qtyRight = r.Q_IMG.pad + boxes.boxes.find((b) => b.key === "qty").right;
  const label = drawn.find((d) => d.text === "TOTAL");
  assert.ok(label, "the TOTAL label is drawn");
  assert.equal(label.x, r.Q_IMG.pad, "the label stays at the left edge");
  assert.equal(drawn.some((d) => d.text === "TOTAL QTY"), false, "no separate TOTAL QTY row");
  const count = drawn.find((d) => d.text === "2" && d.y === label.y);
  assert.ok(count, "the count is drawn on the TOTAL line");
  assert.equal(count.align, "right", "the count ends on its right edge");
  assert.equal(count.x, qtyRight, "at the Qty column's right edge");
  const amount = drawn.find((d) => d.text === "\u20b1180.00");
  assert.ok(amount, "the grand total is drawn");
  assert.equal(amount.x, r.Q_IMG.w - r.Q_IMG.pad, "on the Total column's edge");
});
