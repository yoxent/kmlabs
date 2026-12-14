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

/* The ₱15 bug this pins: "Keri Pa Ba?" typed against a preset reading "Keri pa
   ba?" missed the preset, so the row read as custom work and charged for a phrase
   the shop had already written down. The lookup ignores case now
   (`findTextPreset`), so the fee must not be stamped on a re-cased copy. */
test("a preset typed in another casing carries no ₱15, and a stale one is cleared", () => {
  const presets = [{ id: "keri", text: "Keri pa ba?" }];
  for (const typed of ["Keri Pa Ba?", "KERI PA BA?", "keri pa ba?"]) {
    const fresh = { part: "Case", text: typed };
    ensureCustomPrintFee(fresh, presets);
    assert.equal(fresh.customFee, undefined, `"${typed}" takes no fee`);

    /* A row stamped before this rule existed loses the fee it should never have
       had, exactly as a preset spelled identically already did. */
    const stale = { part: "Case", text: typed, customFee: DEFAULT_CUSTOM_PRINT_FEE };
    ensureCustomPrintFee(stale, presets);
    assert.equal(stale.customFee, undefined, `"${typed}" keeps no stale fee`);
  }
  /* Case folding must not become substring matching: real custom words still pay. */
  const custom = { part: "Case", text: "Keri Pa Ba? Salamat" };
  ensureCustomPrintFee(custom, presets);
  assert.equal(custom.customFee, DEFAULT_CUSTOM_PRINT_FEE);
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

/* ₱15 is the default for a new custom row, not a minimum (owner, 2026-12-14).
   Zero is a deliberate free print; an empty box still snaps back; negatives are
   refused. */
test("a typed zero stores free custom print, and a negative is refused", () => {
  const line = { id: "l1", productId: "p1", qty: 1, unitPrice: 100, printTexts: [] };
  const q = { lines: [line] };
  setLinePrintText(line, "Case", "For Ana", 15);
  assert.deepEqual(setLinePrintFee(line, "Case", "0"), { ok: true, customFee: 0 });
  assert.equal(line.printTexts[0].customFee, 0);
  assert.equal(quoteCustomPrintTotal(q), 0);
  assert.equal(quoteLineCustomPrintFee(line), 0);
  assert.deepEqual(setLinePrintFee(line, "Case", "-1"), { ok: false, reason: "missing-fee" });
  assert.equal(line.printTexts[0].customFee, 0, "a negative leaves the stored zero");
  assert.deepEqual(setLinePrintFee(line, "Case", "30"), { ok: true, customFee: 30 });
  assert.equal(quoteCustomPrintTotal(q), 30);
  assert.deepEqual(setLinePrintFee(line, "Case", ""), { ok: false, reason: "missing-fee" });
  assert.equal(line.printTexts[0].customFee, 30, "an empty box snaps back");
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

test("a free custom print still reads Custom Text on the paper", () => {
  const q = {
    lines: [{ qty: 1, unitPrice: 10, printTexts: [{ part: "Case", text: "TEAM KIKO", customFee: 0 }] }],
  };
  const row = paperRows(q)[0];
  assert.deepEqual(
    row.printLines,
    [{ text: "Custom Text: TEAM KIKO", fee: 0 }],
    "zero fee is custom work, not a preset",
  );
  assert.equal(row.total, 10);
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
  assert.equal(derivePayStatusFromPayments(flown), "DP paid", "the badge reads DP paid");
  assert.equal(flown.payStatus, "Fully Paid", "the word the shop picked stands, so the order stays closed");
});

/* The fee is stamped where a quote enters the page: the adopted state, the loaded
   draft, and each Orders row. A lookup reads only, so it writes nothing. */
test("the print fee is stamped on load, on a pick and on adoption, never on a lookup", async () => {
  const { readFile } = await import("node:fs/promises");
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.equal((html.match(/normalizeQuotePrintFees\(/g) || []).length, 1, "one call in the page");
  const seamAt = html.indexOf("function stampPrintFees(q, presets)");
  assert.ok(seamAt > -1, "the seam exists, and takes the preset list it must judge by");
  const seam = html.slice(seamAt, html.indexOf("\n  function ", seamAt + 10));
  assert.match(seam, /normalizeQuotePrintFees\(q, presets \|\|/, "and the one call sits inside it");
  /* A function's body runs to the next top-level `function`, never for a fixed
     number of characters: a fixed window cut the body short once it grew, and a
     longer one would spill into the next function and pass on its words. */
  const fnBody = (name) => {
    const at = html.indexOf("function " + name);
    if (at < 0) return "";
    const next = html.indexOf("\n  function ", at + 10);
    return html.slice(at, next > at ? next : undefined);
  };
  const ensure = fnBody("ensureCurrentQuote()");
  const find = fnBody("findRecord(id)");
  assert.match(ensure, /stampPrintFees\(state\.current\)/, "the open draft is stamped when it is loaded");
  assert.doesNotMatch(
    find,
    /stampPrintFees/,
    "a lookup reads: a record reached by id is never written by the read",
  );
  /* The saved-quote picker opens a stored record as its own draft, so that draft
     is stamped where it enters the editor, before the paint below reads it. */
  const pickerOpen = fnBody("openSavedQuoteById(id)");
  assert.match(
    pickerOpen,
    /stampPrintFees\(state\.current\)/,
    "the saved-quote picker stamps the draft it opens",
  );
  assert.ok(
    pickerOpen.indexOf("stampPrintFees(state.current)") < pickerOpen.indexOf("renderQuote()"),
    "and the stamp runs before the paint reads it",
  );

  /* The Orders row's Load is another way a stored record reaches the editor: it
     copies the record into the draft itself, so it stamps that copy before the
     paint below reads a total. The bridge's `open` is the same copy, kept for the
     specs. */
  const load = fnBody("loadRecord(id)");
  assert.match(load, /stampPrintFees\(state\.current\)/, "the Orders Load stamps the draft it opens");
  assert.ok(
    load.indexOf("stampPrintFees(state.current)") < load.indexOf("renderQuote()"),
    "and the stamp runs before the paint reads it",
  );
  const bridgeAt = html.indexOf("open: function (id)");
  const bridgeOpen = html.slice(bridgeAt, bridgeAt + 600);
  assert.match(bridgeOpen, /stampPrintFees\(state\.current\)/, "the bridge's open stamps the copy it hands back");
  /* The third way a quote enters the page: a whole state adopted at boot, on a
     pull or on a save's reply. Every direct reader of `state.quotes` — the
     Orders total, the Customers value, the calendar, the invoices picker label
     and its replacement question — reads those objects and nothing else, so a
     fee-less record from before the fee existed read ₱15 under the paper there. */
  const rebuildAt = html.indexOf("var texts = normalizeTextPresets(raw.texts);");
  assert.ok(rebuildAt > 0, "the state rebuild is where it was");
  const rebuildEnd = html.indexOf("\n  function ", rebuildAt);
  const rebuild = html.slice(rebuildAt, rebuildEnd > rebuildAt ? rebuildEnd : undefined);
  /* The rebuild names its own library before either stamp reads it: `state`
     is not assigned yet, so the preset list must come from this state's
     `texts`, and a stamp above the declaration would pass the wrong one. */
  const presetsAt = rebuild.indexOf("var feePresets = textPresetsByName(texts);");
  const firstStamp = Math.min(
    rebuild.search(/stampPrintFees\(\w+, feePresets\)/),
    rebuild.indexOf("stampPrintFees(current, feePresets)"),
  );
  assert.ok(presetsAt > -1, "this state's own library decides");
  assert.ok(
    firstStamp > presetsAt,
    "and both stamps read it: the library is named before either runs",
  );
  /* Two facts, not one formatted line: the adopted records are walked, and each
     is stamped with this state's library. A loop written another way still holds
     those two facts, so the check must still hold with it. */
  assert.match(rebuild, /quotes\.forEach\(/, "the adopted records are walked");
  assert.match(rebuild, /stampPrintFees\(\w+, feePresets\)/, "and each one is stamped by this state's library");
  assert.match(rebuild, /if \(current\) stampPrintFees\(current, feePresets\)/, "the draft that came with it too");
  /* Order: no read of the adopted book may run above the stamps. The page reads
     `state.quotes` all over — the Orders total, the Customers value, the
     calendar, the invoices picker — and one of those reads above the stamps
     would hand out a fee-less record. Both stamps therefore sit above the
     rebuilt state's return, and no `state.quotes` read sits above them. */
  const lastStamp = Math.max(
    rebuild.search(/stampPrintFees\(\w+, feePresets\)/),
    rebuild.indexOf("stampPrintFees(current, feePresets)"),
  );
  const retAt = rebuild.indexOf("return {");
  assert.ok(lastStamp > 0, "both stamps are in the rebuild");
  assert.ok(retAt > lastStamp, "both stamps run before the rebuilt state is handed out");
  /* Comments are not reads: the note above the stamps names `state.quotes` to
     say why they are there, and the check is about code. */
  const stripComments = (text) =>
    text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
  assert.ok(
    stripComments(rebuild.slice(0, lastStamp)).indexOf("state.quotes") < 0,
    "and no read of the adopted book sits above them",
  );
  /* The Orders list is a read. It paints the quotes adoption left, and it must
     not stamp them while it renders: a paint that wrote changed the stored
     records under the reader. */
  const ordersAt = html.indexOf("function buildOrdersShopView()");
  assert.ok(ordersAt > 0, "the Orders snapshot builder is where it was");
  const orders = html.slice(ordersAt, html.indexOf("\n  function ", ordersAt + 10));
  assert.doesNotMatch(orders, /stampPrintFees|normalizeQuotePrintFees/, "the paint stamps nothing");
  assert.match(orders, /ordersView\(state, ui/, "and it still builds the rows");
});

/* The paint is a read. The rows show what adoption left in `state.quotes`, and a
   render that stamped would write fee figures onto the stored records it was
   only asked to draw. The state used here is the one adoption makes impossible:
   a fee-less record already in the book. The second half shows where that record
   is caught — when the state is adopted, before any row reads it. */
test("an Orders row reads the fee adoption left, and the paint writes none", async () => {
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
  assert.equal(before.rows[0].totalLabel, "₱100.00", "the row reads what the book holds");
  assert.equal(before.summary.totalLabel, "₱100.00");
  assert.equal(
    record.lines[0].printTexts[0].customFee,
    undefined,
    "the paint wrote a fee onto the stored record",
  );
  /* Adoption is where a fee-less record is caught, and the next read carries it. */
  normalizeQuotePrintFees(state.quotes[0], PRESETS);
  assert.equal(
    record.lines[0].printTexts[0].customFee,
    DEFAULT_CUSTOM_PRINT_FEE,
    "adopting the state stamps the fee",
  );
  const after = ordersView(state, createUi(), opts);
  assert.equal(after.rows[0].totalLabel, "₱115.00", "then the row reads the fee");
  assert.equal(after.summary.totalLabel, "₱115.00");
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

/* The migration writes its own figures, and SQL cannot import the constant. Two
   figures are legitimate since 2026-12-13: the default for a custom row with no
   fee, and 0 for the four early-phase quotes that were deliberately not charged.
   Any other number would be a typo this catches. */
test("the migration writes the default and the early-quote zero, and nothing else", async () => {
  const { readFile } = await import("node:fs/promises");
  const sql = await readFile(new URL("../migrations/010_custom_print_fee.sql", import.meta.url), "utf8");
  /* The figure each write actually stores, read where the SQL names it rather
     than from the surrounding control flow: `jsonb_build_object('customFee', N)`
     is the one shape every branch uses, so moving a branch cannot hide a number
     from this check. */
  const figures = new Set(
    [...sql.matchAll(/'customFee'\s*,\s*(-?\d+(?:\.\d+)?)/g)].map((m) => Number(m[1])),
  );
  assert.ok(
    figures.has(DEFAULT_CUSTOM_PRINT_FEE),
    "the migration still writes the default onto a custom row that has no fee",
  );
  assert.ok(
    figures.has(0),
    "and it writes 0 for the early quotes, which is the decision this file records",
  );
  for (const fee of figures) {
    assert.ok(
      fee === 0 || fee === DEFAULT_CUSTOM_PRINT_FEE,
      `the migration writes ${fee}, which is neither the default nor the early-quote 0`,
    );
  }
});

test("the four early quotes take 0, and every other quote takes the default", async () => {
  /* The decision (owner, 2026-12-13): KM00002, KM00003, KM00004 and KM00015 were
     priced before the shop charged the custom print fee, so their custom rows get
     an explicit 0. Every other quote still gets the default, which is the half of
     this that must not drift. */
  const payload = {
    texts: [{ id: "t1", text: "Happy birthday" }],
    quotes: [
      { id: "a", number: "KM00004", lines: [{ printTexts: [{ part: "Case", text: "KAPATIDS" }] }] },
      { id: "b", number: "KM00015", lines: [{ printTexts: [{ part: "Case", text: "Micha" }] }] },
      { id: "c", number: "KM00002", lines: [{ printTexts: [{ part: "Case", text: "John 3:16" }] }] },
      { id: "d", number: "KM00003", lines: [{ printTexts: [{ part: "Case", text: "TEAM KIKO" }] }] },
      /* Not on the list: takes the default, exactly as before. */
      { id: "e", number: "KM00020", lines: [{ printTexts: [{ part: "Case", text: "Brand new" }] }] },
      /* On the list, but a preset: the correction still applies, and a preset is
         never custom work whatever the quote is. */
      { id: "f", number: "KM00004", lines: [{ printTexts: [{ part: "Case", text: "Happy birthday", customFee: 15 }] }] },
    ],
  };
  const { once, twice } = await runMigration(payload);
  const byId = new Map(once.payload.quotes.map((q) => [q.id, q]));
  const feeOf = (id, i = 0) => byId.get(id).lines[0].printTexts[i].customFee;

  for (const id of ["a", "b", "c", "d"]) {
    assert.equal(feeOf(id), 0, `${byId.get(id).number}: an early quote's custom row is 0, not 15`);
    assert.ok(
      Object.prototype.hasOwnProperty.call(byId.get(id).lines[0].printTexts[0], "customFee"),
      `${byId.get(id).number}: the key is written, so the 0 is a decision rather than a gap`,
    );
  }
  assert.equal(feeOf("e"), DEFAULT_CUSTOM_PRINT_FEE, "a quote not on the list still takes the default");
  assert.equal(feeOf("f"), undefined, "a preset row loses its fee, even on an early quote");

  /* A second run changes nothing: the zeros it wrote are kept by the "0 stands"
     branch rather than being re-read as a gap. */
  assert.equal(twice.revision, once.revision, "a second run is a no-op");
});

/* The hole this pins: an early quote opened BEFORE the migration ran was stamped
   ₱15 by the page's rule, and the migration's "a figure above zero keeps it"
   branch ran before the exemption — so the stamped fee survived and those four
   quotes stayed billed. The exemption must win over a figure the old rule
   invented, while still leaving a figure a person deliberately typed. */
test("an early quote saved before the migration still ends at 0", async () => {
  const payload = {
    texts: [{ id: "t1", text: "Happy birthday" }],
    quotes: [
      /* Stamped by the page, as live rows are once a quote is opened. */
      { id: "a", number: "KM00003", lines: [{ printTexts: [{ part: "Case", text: "TEAM KIKO", customFee: 15 }] }] },
      /* Mixed: one stamped, one never touched. */
      {
        id: "b",
        number: "KM00002",
        lines: [{
          printTexts: [
            { part: "Case", text: "John 3:16", customFee: 15 },
            { part: "Case", text: "Romans 6:23" },
          ],
        }],
      },
      /* A figure the shop really chose, on an early quote: left alone. */
      { id: "c", number: "KM00004", lines: [{ printTexts: [{ part: "Case", text: "KAPATIDS", customFee: 40 }] }] },
      /* Not on the list, stamped: keeps it. */
      { id: "d", number: "KM00020", lines: [{ printTexts: [{ part: "Case", text: "Brand new", customFee: 15 }] }] },
    ],
  };
  const { once } = await runMigration(payload);
  const byId = new Map(once.payload.quotes.map((q) => [q.id, q]));
  const feeOf = (id, i = 0) => byId.get(id).lines[0].printTexts[i].customFee;

  assert.equal(feeOf("a"), 0, "a row the page stamped ₱15 before the run ends at 0");
  assert.equal(feeOf("b", 0), 0, "and the untouched sibling ends at 0 too");
  assert.equal(feeOf("b", 1), 0, "both rows of a mixed quote agree");
  assert.equal(feeOf("c"), 40, "a figure the shop typed is a decision, not the default, and is kept");
  assert.equal(feeOf("d"), DEFAULT_CUSTOM_PRINT_FEE, "a quote not on the list keeps its stamp");
});

/* A broken migration is otherwise found by `npm run migrate`, on the database.
   These run the real file on a throwaway PGlite, the engine `pg:dev` uses, so a
   syntax break or a rule that drifted from `ensureCustomPrintFee` fails here. */
const { readFile: readMigration } = await import("node:fs/promises");
const { PGlite } = await import("@electric-sql/pglite");
const MIGRATION_SQL = await readMigration(new URL("../migrations/010_custom_print_fee.sql", import.meta.url), "utf8");

/* A small shop: a custom row with no fee, one with its own figure, a zero, a
   blank row, figures stored as digits in text (one real, one that is no figure,
   one a zero), a quote with no lines and one with no lines key at all. */
function feeFixture() {
  return {
    texts: [{ id: "t1", text: "Happy birthday" }],
    quotes: [
      {
        id: "q1",
        number: "KM00001",
        lines: [
          {
            qty: 1,
            unitPrice: 100,
            printTexts: [
              { part: "Case", text: "For Ana" },
              { part: "Lid", text: "For Mia", customFee: 22.5 },
              { part: "Base", text: "   " },
              { part: "Sleeve", text: "Happy birthday" },
              { part: "Cuff", text: "For Nio", customFee: "18.75" },
              { part: "Band", text: "For Gio", customFee: "lots" },
              { part: "Stud", text: "For Bea", customFee: "0" },
              /* A preset typed in another casing: the page reads it as the preset
                 (`findTextPreset` ignores case), so this file must not stamp it. */
              { part: "Plate", text: "HAPPY BIRTHDAY" },
            ],
          },
          { qty: 2, unitPrice: 50, printTexts: [{ part: "Case", text: "For Lea", customFee: 0 }] },
        ],
      },
      { id: "q2", number: "KM00002", lines: [] },
      { id: "q3", number: "KM00003" },
    ],
  };
}

async function runMigration(payload) {
  const db = await new PGlite();
  await db.exec(
    "create table app_state (id text primary key, payload jsonb not null,"
    + " revision bigint not null default 1, updated_at timestamptz not null default now())",
  );
  await db.query("insert into app_state (id, payload) values ($1, $2)", ["shared", payload]);
  await db.exec(MIGRATION_SQL);
  const once = (await db.query("select payload, revision from app_state where id = 'shared'")).rows[0];
  await db.exec(MIGRATION_SQL);
  const twice = (await db.query("select payload, revision from app_state where id = 'shared'")).rows[0];
  await db.close();
  return { once, twice };
}

/* Every `customFee` key out, so a rebuild that drops a line or turns an empty
   array into null cannot pass as "only the fee moved". */
function withoutFees(value) {
  if (Array.isArray(value)) return value.map(withoutFees);
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const [key, inner] of Object.entries(value)) {
    if (key === "customFee") continue;
    out[key] = withoutFees(inner);
  }
  return out;
}

test("the migration parses and stamps what ensureCustomPrintFee would", async () => {
  const { once } = await runMigration(feeFixture());
  /* The fixture as written, kept so the row-by-row check can ask which fee was
     text before `ensureCustomPrintFee` read it: only those rows compare by value. */
  const typed = feeFixture();
  const expected = feeFixture();
  expected.quotes.forEach((q) => {
    (q.lines || []).forEach((l) => (l.printTexts || []).forEach((row) => ensureCustomPrintFee(row, PRESETS)));
  });
  const after = once.payload.quotes;
  assert.equal(after.length, expected.quotes.length, "every quote survives");
  expected.quotes.forEach((q, qi) => {
    assert.equal(after[qi].number, q.number, "the quotes keep their order");
    (q.lines || []).forEach((l, li) => {
      (l.printTexts || []).forEach((row, ri) => {
        const got = after[qi].lines[li].printTexts[ri];
        assert.equal(got.text, row.text, "the words are unchanged");
        /* The figure, not its type, only where a fee is text: "18.75" is a figure
           the page keeps, `ensureCustomPrintFee` reads it as a number and the
           migration keeps it as written, so that one row compares by value.
           Every other row compares exactly, so a fee stored as the wrong type
           still fails here. */
        const written = typed.quotes[qi].lines[li].printTexts[ri].customFee;
        const textFee = typeof written === "string";
        if (textFee) {
          assert.equal(
            Number(got.customFee),
            Number(row.customFee),
            `${q.number} "${row.text}": the migration agrees with ensureCustomPrintFee`,
          );
        } else {
          assert.deepEqual(
            got.customFee,
            row.customFee,
            `${q.number} "${row.text}": the migration agrees with ensureCustomPrintFee`,
          );
        }
      });
    });
  });
  const rows = after[0].lines[0].printTexts;
  assert.equal(rows[0].customFee, DEFAULT_CUSTOM_PRINT_FEE, "custom words with no fee take the default");
  assert.equal(rows[1].customFee, 22.5, "a typed figure is kept");
  assert.equal(rows[2].customFee, undefined, "a blank row takes no fee");
  assert.equal(rows[3].customFee, undefined, "a preset phrase takes no fee");
  assert.equal(Number(rows[4].customFee), 18.75, "digits in text are a figure, not a missing one");
  assert.equal(rows[4].customFee, "18.75", "and the row is not restyled by the read");
  assert.equal(rows[5].customFee, DEFAULT_CUSTOM_PRINT_FEE, "a word in that field is no figure");
  /* An explicit 0 is a decision, not a gap (owner, 2026-12-13): it means the print
     is charged nothing, which is how the four early-phase orders are recorded. The
     key stays and the figure stays 0; only a MISSING figure takes the default. */
  assert.equal(rows[6].customFee, "0", "a zero in text is kept as written, not replaced");
  assert.equal(Number(rows[6].customFee), 0, "and it charges nothing");
  assert.equal(Number(after[0].lines[1].printTexts[0].customFee), 0, "an explicit zero is kept, not defaulted");
  assert.ok(
    Object.prototype.hasOwnProperty.call(after[0].lines[1].printTexts[0], "customFee"),
    "the key is kept, so a later read reads the decision rather than a gap",
  );
  assert.deepEqual(after[1].lines, [], "a quote with no lines keeps its empty array");
  assert.equal(after[2].lines, undefined, "a quote with no lines key gets none");
});

test("the migration moves nothing but the fee, and a second run is a no-op", async () => {
  const fixture = feeFixture();
  const { once, twice } = await runMigration(fixture);
  assert.deepEqual(withoutFees(once.payload), withoutFees(fixture), "only customFee changed");
  assert.equal(twice.revision, once.revision, "the second run does not stamp again");
  assert.deepEqual(twice.payload, once.payload, "and writes the same payload");
});

/* Both sides agree now: a preset phrase carries no fee, so a leftover figure on one
   is cleared by the page's rule and by this file. Pinned so a change on either side
   shows up here. The file had not run on the live database, so clearing it here
   costs nothing and keeps the stamping write honest about the paper it leaves. */
test("a preset row's leftover fee is cleared, as the page's rule clears it", async () => {
  const fixture = feeFixture();
  const tag = { part: "Tag", text: "Happy birthday", customFee: 40 };
  fixture.quotes[0].lines[0].printTexts.push(tag);
  const { once } = await runMigration(fixture);
  const rows = once.payload.quotes[0].lines[0].printTexts;
  const got = rows[rows.length - 1];
  assert.equal(got.customFee, undefined, "the leftover figure is gone");
  assert.equal(got.text, "Happy birthday", "and the words stand");
  const page = { part: "Tag", text: "Happy birthday", customFee: 40 };
  ensureCustomPrintFee(page, PRESETS);
  assert.deepEqual(got.customFee, page.customFee, "the page's rule agrees");
});
