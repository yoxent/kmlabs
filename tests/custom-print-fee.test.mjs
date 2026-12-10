import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_CUSTOM_PRINT_FEE,
  derivePayStatusFromPayments,
  ensureCustomPrintFee,
  normalizeQuotePrintFees,
  quoteChargeLines,
  quoteCustomPrintTotal,
  quoteDownPaymentBase,
  quoteGrandTotal,
  quoteLineCustomPrintFee,
  quotePaymentsTotal,
} from "../lib/shop-model.mjs";
import { applyPayStatusShortcut } from "../lib/domain-status.mjs";
import { createQuoteRenderer } from "../lib/quote-renderer.mjs";
import { setLinePrintFee, setLinePrintText } from "../lib/domain-line-fields.mjs";
import { normalizePrintTexts } from "../lib/quote-print.mjs";

const PRESETS = [{ id: "t1", text: "Happy birthday" }];

test("live stamp: custom words take ₱15 before Save, a preset drops the fee", () => {
  const custom = { part: "Case", text: "For Ana" };
  ensureCustomPrintFee(custom, PRESETS);
  assert.equal(custom.customFee, DEFAULT_CUSTOM_PRINT_FEE);
  const preset = { part: "Case", text: "Happy birthday", customFee: 40 };
  ensureCustomPrintFee(preset, PRESETS);
  assert.equal(preset.customFee, undefined);
  const kept = { part: "Case", text: "For Ana", customFee: 22 };
  ensureCustomPrintFee(kept, PRESETS);
  assert.equal(kept.customFee, 22);
});

/* The writer rebuilt every matching row as `{ part, text }`, so the first keystroke
   after typing a custom fee erased it. */
test("typing more words keeps the custom fee on the row", () => {
  const line = { printTexts: [{ part: "Case", text: "A", customFee: 25 }] };
  setLinePrintText(line, "Case", "AB");
  assert.deepEqual(line.printTexts, [{ part: "Case", text: "AB", customFee: 25 }]);
});

test("the writer keeps keys it does not know, so the next field added survives too", () => {
  const line = { printTexts: [{ part: "Case", text: "A", customFee: 25, printedBy: "press" }] };
  setLinePrintText(line, "Case", "AB");
  assert.equal(line.printTexts[0].printedBy, "press");
  assert.equal(line.printTexts[0].customFee, 25);
});

test("a preset write drops the fee, and clearing the words drops the row with it", () => {
  const line = { printTexts: [{ part: "Case", text: "Custom words", customFee: 20 }] };
  setLinePrintText(line, "Case", "Happy birthday", null);
  assert.deepEqual(line.printTexts, [{ part: "Case", text: "Happy birthday" }]);
  setLinePrintText(line, "Case", "");
  assert.deepEqual(line.printTexts, [], "the fee goes with the words, and the mode re-defaults");
});

test("the fee box writes only onto a row that has words", () => {
  const line = { printTexts: [] };
  assert.deepEqual(setLinePrintFee(line, "Case", 20), { ok: false, reason: "no-row" });
  setLinePrintText(line, "Case", "Hi");
  assert.deepEqual(setLinePrintFee(line, "Case", "20.5"), { ok: true, customFee: 20.5 });
  assert.equal(line.printTexts[0].customFee, 20.5);
  assert.deepEqual(setLinePrintFee(line, "Case", ""), { ok: false, reason: "missing-fee" });
});

/* Typing "0" on the way to "30" used to store ₱0. The paper lists a Custom print
   row only above zero, so the line vanished under Special requests and came back
   on the next keystroke. The stored figure now stays until a real one is typed. */
test("a typed zero keeps the stored fee, so the Custom print row cannot blink out", () => {
  const line = { id: "l1", productId: "p1", qty: 1, unitPrice: 100, printTexts: [] };
  const q = { lines: [line] };
  setLinePrintText(line, "Case", "For Ana", 15);
  assert.deepEqual(setLinePrintFee(line, "Case", "0"), { ok: false, reason: "missing-fee" });
  assert.equal(line.printTexts[0].customFee, 15, "the stored fee survives a zero");
  assert.equal(quoteCustomPrintTotal(q), 15);
  assert.equal(quoteLineCustomPrintFee(line), 15, "the item's own total keeps the charge");
  assert.deepEqual(setLinePrintFee(line, "Case", "30"), { ok: true, customFee: 30 });
  assert.equal(quoteCustomPrintTotal(q), 30);
});

test("save normalizes: a preset phrase loses the fee and custom words take 15", () => {
  const q = {
    lines: [
      {
        printTexts: [
          { part: "Case", text: "Happy birthday", customFee: 40 },
          { part: "Lid", text: "For Ana" },
          { part: "Base", text: "For Mia", customFee: 22.5 },
          { part: "Tag", text: "For Lea", customFee: -5 },
          { part: "Blank", text: "   " },
        ],
      },
    ],
  };
  normalizeQuotePrintFees(q, PRESETS);
  const rows = q.lines[0].printTexts;
  assert.equal(rows[0].customFee, undefined, "a preset carries no fee");
  assert.equal(rows[1].customFee, DEFAULT_CUSTOM_PRINT_FEE, "custom words with no fee take the default");
  assert.equal(rows[2].customFee, 22.5, "a typed fee is kept");
  assert.equal(rows[3].customFee, DEFAULT_CUSTOM_PRINT_FEE, "a negative fee is not a discount");
  assert.equal(rows[4].customFee, undefined, "a blank row is asked for no fee");
});

test("normalizePrintTexts keeps a fee and a real zero", () => {
  assert.deepEqual(normalizePrintTexts([{ part: "Case", text: "Hi", customFee: 15 }]), [
    { part: "Case", text: "Hi", customFee: 15 },
  ]);
  assert.deepEqual(normalizePrintTexts([{ part: "Case", text: "Hi", customFee: 0 }]), [
    { part: "Case", text: "Hi", customFee: 0 },
  ]);
  assert.deepEqual(normalizePrintTexts([{ part: "Case", text: "Hi" }]), [{ part: "Case", text: "Hi" }]);
});

test("the goods total carries the print fees, and so does the grand total", () => {
  const q = {
    lines: [{ qty: 2, unitPrice: 100, printTexts: [{ part: "Case", text: "Hi", customFee: 15 }] }],
    packing: 50,
  };
  assert.equal(quoteCustomPrintTotal(q), 15);
  assert.equal(quoteDownPaymentBase(q), 215, "the fee is in the goods half, not with packing");
  assert.equal(quoteGrandTotal(q), 265);
});

/* The paper names a custom print on the item itself: "Custom Text: <words>" under the
   colour set, with the fee inside that item's Total. A preset phrase stands alone
   and costs nothing extra, so there is no separate Custom print charge group. */
function stubRenderer(overrides) {
  return createQuoteRenderer({
    lineColorParts: () => [],
    lineProduction: () => "",
    linePrintShown: (line) => (line && typeof line.printText === "string" ? line.printText.trim() : ""),
    quoteDisplayNumber: (quote) => (quote && quote.number) || "KM00001",
    createCanvas: () => ({ width: 0, height: 0, getContext: () => ({}) }),
    getLogo: () => null,
    ...overrides,
  });
}

function paperRows(q) {
  return stubRenderer().quoteRows(q);
}

test("the paper puts a custom print on its item row, not in a charge group", () => {
  const long = "Happy birthday to the best sister in the whole wide world";
  const q = {
    lines: [{ qty: 1, unitPrice: 10, printTexts: [{ part: "Case", text: long, customFee: 15 }] }],
  };
  assert.deepEqual(quoteChargeLines(q), [], "no Custom print row under the items");
  const row = paperRows(q)[0];
  assert.deepEqual(row.printLines, [{ text: "Custom Text: " + long, fee: 15 }], "the words are named, not peeked");
  assert.equal(row.total, 10, "the item total stays the line's own price");
});

test("a preset phrase prints alone and adds nothing to the item total", () => {
  const q = { lines: [{ qty: 2, unitPrice: 10, printTexts: [{ part: "Case", text: "Happy birthday" }] }] };
  const row = paperRows(q)[0];
  assert.deepEqual(row.printLines, [{ text: "Happy birthday", fee: 0 }], "no fee on a preset line");
  assert.equal(row.total, 20);
  assert.equal(quoteLineCustomPrintFee(q.lines[0]), 0);
});

test("a quote saved before per-part rows still prints its one string", () => {
  const row = paperRows({ lines: [{ qty: 1, unitPrice: 10, printText: "Hello" }] })[0];
  assert.deepEqual(row.printLines, [{ text: "Hello", fee: 0 }]);
  assert.equal(row.total, 10);
});

/* The fee span must stay inside the print line span, and before the words: the
   absolute span takes its top from where the words start, so last in the span
   would put the fee on the last line of a wrapped phrase while the PNG draws it
   on the first. A move into the Total cell drops it under the item total, which
   is the layout the owner rejected. */
test("the paper's HTML puts the fee span inside its custom print line", () => {
  const html = stubRenderer().renderPreviewHtml({
    number: "KM00042", date: "2026-12-09", buyer: "Ada Buyer", showPrint: true,
    lines: [{ qty: 1, unitPrice: 200, printTexts: [{ part: "Case", text: "HELLO", customFee: 15 }] }],
  });
  assert.match(
    html,
    /<span class="qprod qprint"><span class="qprintfee">\u20b115\.00<\/span>Custom Text: HELLO<\/span>/,
    "the fee span sits inside the print line span, on the line the words start"
  );
  assert.match(html, /<td class="r">\u20b1200\.00<\/td>/, "the Total cell holds the item total alone");
  assert.equal(html.split("qprintfee").length - 1, 1, "one fee span, not a copy in the Total cell");
});

test("the PNG draws the fee on its print line, not inside the item total", () => {
  const drawn = [];
  const ctx = {
    font: "", fillStyle: "", strokeStyle: "", lineWidth: 1, textAlign: "left", textBaseline: "alphabetic",
    measureText: (text) => ({ width: String(text || "").length * 8, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3 }),
    fillRect() {}, fillText(text, x, y) { drawn.push({ text: String(text), x, y }); }, stroke() {}, beginPath() {},
    moveTo() {}, lineTo() {}, closePath() {}, save() {}, restore() {}, clip() {}, arc() {}, drawImage() {}, scale() {},
  };
  const renderer = stubRenderer({ createCanvas: () => ({ width: 0, height: 0, getContext: () => ctx }) });
  renderer.drawCanvas({
    number: "KM00042", date: "2026-12-09", buyer: "Ada Buyer", showPrint: true, showColors: false,
    showProduction: false, showDiscount: false, showNotes: false, showPayments: false,
    lines: [{ qty: 1, unitPrice: 200, printTexts: [{ part: "Case", text: "HELLO", customFee: 15 }] }],
  });
  const words = drawn.find((d) => d.text === "Custom Text: HELLO");
  const fee = drawn.find((d) => d.text === "₱15.00");
  const total = drawn.find((d) => d.text === "₱200.00");
  assert.ok(words && fee && total, "the words, the fee and the item total are all drawn");
  assert.equal(fee.y, words.y, "the fee sits on the same line as its custom text");
  assert.ok(fee.y > total.y, "the fee is not stacked under the item total");
  assert.ok(fee.x > total.x, "the fee is right of the item total, in its column");
});

/* The placement lives in the CSS as well as the markup: the table must be the
   containing block (position:relative) and the fee span must take its top from
   the words (no top, bottom or left of its own). A fixed `top` would put the fee
   beside the header, or on the wrong line. */
test("the paper's CSS anchors the fee to the table and the print line", async () => {
  const { readFile } = await import("node:fs/promises");
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const table = html.match(/\.qpaper table\.qtable\{([^}]*)\}/);
  assert.ok(table, "the paper's table rule exists");
  assert.match(table[1], /position:relative/, "the table is the containing block");
  const fee = html.match(/\.qpaper table\.qtable \.qprintfee\{([^}]*)\}/);
  assert.ok(fee, "the fee rule exists");
  assert.match(fee[1], /position:absolute/);
  assert.match(fee[1], /right:0/, "it ends at the Total column's right edge");
  assert.match(fee[1], /white-space:nowrap/, "the amount stays on one line");
  assert.doesNotMatch(fee[1], /(^|;)\s*(top|bottom|left)\s*:/, "its top comes from the words, not a fixed offset");
});

/* Slice 4.2: the client imports normalizePrintTexts from quote-print.mjs. A local
   copy that forgot customFee used to strip the fee on sync adopt / load / save. */
test("the client uses quote-print.mjs, not a local normalizePrintTexts", async () => {
  const { readFile } = await import("node:fs/promises");
  const { createHash } = await import("node:crypto");
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.equal(html.indexOf("function normalizePrintTexts(raw)"), -1, "no blob mirror");
  assert.equal(html.indexOf("function migrateLegacyPrintText("), -1, "no blob migrate");
  const mod = await readFile(new URL("../lib/quote-print.mjs", import.meta.url), "utf8");
  assert.match(mod, /row\.customFee != null && String\(row\.customFee\)\.trim\(\) !== ""/);
  assert.match(mod, /next\.customFee = Math\.round\(fee \* 100\) \/ 100/);
  const hash = createHash("sha256").update(mod).digest("hex").slice(0, 12);
  const client = await readFile(new URL("../public/kmlabs.js", import.meta.url), "utf8");
  assert.match(
    client,
    new RegExp(
      String.raw`import\s*\{\s*migrateLegacyPrintText\s*,\s*normalizePrintTexts\s*\}\s*from\s*"/quote-print\.mjs\?v=` +
        hash.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    ),
    "kmlabs.js imports both names from the hashed quote-print module",
  );
});

/* The owner's report: a record set to Fully Paid came back as DP paid after the
   reload, but only some records — the ones whose custom print fee was not stamped
   yet. The shortcut added the shortfall of a total that the fee rule was about to
   raise, so the saved ledger stayed short of the paper by the fee. */
test("Fully Paid reaches the total only when the fee rule runs first", () => {
  const make = () => ({
    lines: [{ qty: 2, unitPrice: 1890, printTexts: [{ part: "Case", text: "For Ana" }] }],
    payments: [{ id: "p1", amount: 1890, date: "2026-11-28" }],
    payStatus: "DP paid",
  });

  const fixed = make();
  normalizeQuotePrintFees(fixed, PRESETS);
  applyPayStatusShortcut(fixed, "Fully Paid", "2026-12-10");
  assert.equal(quoteGrandTotal(fixed), 3795, "goods 3780 plus the ₱15 custom print fee");
  assert.equal(quotePaymentsTotal(fixed), 3795, "the shortfall counts the fee");
  assert.equal(fixed.payStatus, "Fully Paid");
  assert.equal(derivePayStatusFromPayments(fixed), "Fully Paid", "the reload derives the same");

  /* The order that shipped: pick on the total before the fee, then the save stamps
     the fee. Paid stays 3780 on a 3795 paper, and the next load derives DP paid. */
  const flown = make();
  applyPayStatusShortcut(flown, "Fully Paid", "2026-12-10");
  normalizeQuotePrintFees(flown, PRESETS);
  assert.equal(quotePaymentsTotal(flown), 3780, "the added row was the pre-fee remainder");
  assert.equal(quoteGrandTotal(flown), 3795);
  assert.equal(derivePayStatusFromPayments(flown), "DP paid", "the record comes back DP paid");
});

/* The fee is stamped where a quote enters the page: the adopted state, the loaded
   draft, and each Orders row. A lookup reads only, so it writes nothing. */
test("the print fee is stamped where a quote enters, not on a lookup", async () => {
  const { readFile } = await import("node:fs/promises");
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.equal((html.match(/normalizeQuotePrintFees\(/g) || []).length, 1, "one call in the page");
  const seam = html.indexOf("function stampPrintFees(q, presets)");
  assert.ok(seam > -1, "the seam exists, and takes the preset list it must judge by");
  assert.ok(
    html.indexOf("normalizeQuotePrintFees(", seam) > seam
      && html.indexOf("normalizeQuotePrintFees(", seam) < html.indexOf("function ensureCurrentQuote()"),
    "and the one call sits inside stampPrintFees",
  );
  const ensure = html.slice(html.indexOf("function ensureCurrentQuote()"), html.indexOf("function ensureCurrentQuote()") + 400);
  const find = html.slice(html.indexOf("function findRecord(id)"), html.indexOf("function findRecord(id)") + 400);
  assert.match(ensure, /stampPrintFees\(state\.current\)/, "the open draft is stamped when it is loaded");
  assert.doesNotMatch(
    find,
    /stampPrintFees/,
    "a lookup reads: a record reached by id is never written by the read",
  );
  /* The third way a quote enters the page: a whole state adopted at boot, on a
     pull or on a save's reply. Every direct reader of `state.quotes` — the
     Orders total, the Customers value, the calendar, the invoices picker label
     and its replacement question — reads those objects and nothing else, so a
     fee-less record from before the fee existed read ₱15 under the paper there. */
  const rebuildAt = html.indexOf("var texts = normalizeTextPresets(raw.texts);");
  assert.ok(rebuildAt > 0, "the state rebuild is where it was");
  const rebuild = html.slice(rebuildAt, rebuildAt + 900);
  assert.match(rebuild, /var feePresets = textPresetsByName\(texts\);/, "this state's own library decides");
  assert.match(
    rebuild,
    /quotes\.forEach\(function \(q\) \{ stampPrintFees\(q, feePresets\); \}\);/,
    "every stored record in the adopted state is stamped",
  );
  assert.match(rebuild, /if \(current\) stampPrintFees\(current, feePresets\);/, "and the draft that came with it");
  /* The Orders list reads `state.quotes` rows itself, so it stamps them itself
     before the row totals are built: a book that never passed the rebuild read
     the pre-fee figure there while the editor showed the stamped one. */
  const ordersAt = html.indexOf("function buildOrdersShopView()");
  assert.ok(ordersAt > 0, "the Orders snapshot builder is where it was");
  const orders = html.slice(ordersAt, ordersAt + 1400);
  assert.ok(orders.indexOf("ordersView(state, ui") > 0, "the window reaches the read");
  assert.match(orders, /stampPrintFees\(listed\[i\]\);/, "the list stamps every row it reads");
  assert.ok(
    orders.indexOf("stampPrintFees(listed[i])") < orders.indexOf("ordersView(state, ui"),
    "and the stamp lands before any row total is read",
  );
});

/* What the row gate is worth, in money: the list's own row and summary read the
   fee-less figure until the fee rule runs, and that is the figure the shop
   compared with the balance beside it. */
test("an Orders row takes the fee before it reads a total", async () => {
  const { ordersView } = await import("../lib/view-orders.mjs");
  const { createUi } = await import("../lib/presentation-state.mjs");
  const { deriveRates } = await import("../lib/shop-model.mjs");
  const record = {
    id: "q1",
    number: "KM00001",
    buyer: "Ana",
    date: "2026-12-01",
    orderStatus: "Quote Sent",
    payStatus: "Fully Paid",
    deliveryStatus: "Pending",
    payments: [{ id: "p1", amount: 100, date: "2026-12-01" }],
    lines: [{ qty: 1, unitPrice: 100, printTexts: [{ part: "Case", text: "For Ana" }] }],
  };
  const state = { quotes: [record], current: null, inputs: { filaments: [] } };
  const opts = {
    findProduct: () => null,
    rates: deriveRates({ filaments: [] }),
    todayYm: "2026-12",
    lineColorParts: () => [],
  };
  const before = ordersView(state, createUi(), opts);
  assert.equal(before.rows[0].totalLabel, "₱100.00", "unstamped: the row read its own figure");
  assert.equal(before.summary.totalLabel, "₱100.00", "and the summary did too");
  /* The gate the page applies, then the same read: the row agrees with the paper. */
  normalizeQuotePrintFees(state.quotes[0], PRESETS);
  const after = ordersView(state, createUi(), opts);
  assert.equal(after.rows[0].totalLabel, "₱115.00", "stamped: the row carries the fee");
  assert.equal(after.summary.totalLabel, "₱115.00");
  /* The badge word is the derived one, like the editor's: a stored Fully Paid
     over the paper the fee raised would sit above a balance it does not cover. */
  assert.equal(
    after.rows[0].statuses.find((s) => s.track === "payment").label,
    "DP paid",
    "the row prints the word the ledger supports",
  );
  assert.equal(derivePayStatusFromPayments(state.quotes[0]), "DP paid", "the same word the ledger derives");
});

/* The size of the error the state seam closes, in money: a record that predates
   the fee reads and bills its own figure, then the editor reads ₱15 more. A
   direct reader (the invoices picker, the Orders total) saw the smaller one. */
test("an unstamped record reads ₱15 under the paper", () => {
  const record = { lines: [{ qty: 1, unitPrice: 100, printTexts: [{ part: "Case", text: "For Ana" }] }] };
  assert.equal(quoteGrandTotal(record), 100, "unstamped: what a direct reader of state.quotes got");
  normalizeQuotePrintFees(record, PRESETS);
  assert.equal(quoteGrandTotal(record), 115, "stamped: what the editor and a save use");
});
