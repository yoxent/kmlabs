import test from "node:test";
import assert from "node:assert/strict";
import { lineProductLabel } from "../lib/shop-model.mjs";
import { calendarView } from "../lib/view-calendar.mjs";
import { createQuoteRenderer } from "../lib/quote-renderer.mjs";
import { quotationView } from "../lib/view-quotation.mjs";

/* A Products rename has to show on every surface that names a line, without any
   quote being written again. The stored `line.name` is the title from the day the
   product was picked, so each read resolves through `productId` instead.

   The catalog is injected (`findProduct`) because shop-model is pure; these tests
   are the only place the two ends meet without a browser. */

const catalog = {
  "p-case": { id: "p-case", name: "Katinko 3g Hinge Type Case" },
  "p-blank": { id: "p-blank", name: "   " },
};

function findProduct(id) {
  return catalog[id] || null;
}

test("the live catalog name wins over the stored line name", () => {
  const line = { id: "l1", productId: "p-case", name: "Old Case" };
  assert.equal(lineProductLabel(line, findProduct), "Katinko 3g Hinge Type Case");
});

test("a deleted product keeps the stored name — the memorial title", () => {
  assert.equal(lineProductLabel({ productId: "gone", name: "Old Case" }, findProduct), "Old Case");
});

test("a line that never picked a product is its stored name", () => {
  assert.equal(lineProductLabel({ name: "Rush fee item" }, findProduct), "Rush fee item");
});

test("a picked product with no title reads Untitled; nothing known reads empty", () => {
  assert.equal(lineProductLabel({ productId: "p-blank" }, findProduct), "Untitled");
  assert.equal(lineProductLabel({}, findProduct), "");
  assert.equal(lineProductLabel(null, findProduct), "");
});

test("no findProduct injected falls back to the stored name", () => {
  assert.equal(lineProductLabel({ productId: "p-case", name: "Old Case" }), "Old Case");
});

test("a production set tooltip prints the live catalog name, not the stored one", () => {
  const printKey = ["line-1", "way-1", "Case", "#111111", "Black", "mat-1", ""].join("\u001f");
  const quote = {
    id: "q-set",
    number: "KM00001",
    buyer: "Ada",
    payStatus: "Pending",
    orderStatus: "Quote Sent",
    deliveryStatus: "Pending",
    productionStatus: "Pending",
    deliveryDate: "2026-12-20",
    production: [{ date: "2026-12-10", minutes: 60, setKey: printKey }],
    lines: [{ id: "line-1", productId: "p-case", name: "Stale Case", qty: 1 }],
  };
  const snap = calendarView(
    { quotes: [quote], inputs: { capacityHoursPerDay: 8 } },
    {
      year: 2026,
      month: 11,
      todayIso: "2026-12-04",
      lineColorPieces: () => [
        {
          lineId: "line-1",
          wayId: "way-1",
          part: "Case",
          hex: "#111111",
          name: "Black",
          materialId: "mat-1",
          text: "",
        },
      ],
      findProduct,
    },
  );
  const prod = snap.days.find((d) => d.iso === "2026-12-10").events.find((e) => e.kind === "production");
  assert.match(prod.title, /Katinko 3g Hinge Type Case · Black/);
  assert.doesNotMatch(prod.title, /Stale Case/);
});

test("the buyer paper rows print the live catalog name", () => {
  const renderer = createQuoteRenderer({
    lineColorParts: () => [],
    lineProduction: () => "",
    linePrintShown: () => "",
    quoteDisplayNumber: () => "KM00001",
    getLogo: () => null,
    findProduct,
  });
  const rows = renderer.quoteRows({
    lines: [{ productId: "p-case", name: "Stale Case", qty: 1, unitPrice: 100 }],
  });
  assert.equal(rows[0].name, "Katinko 3g Hinge Type Case");
});

/* The editor row reads one resolve twice: the heading and the Item box. They used
   to come from different places — the heading from the stored copy, the box
   overwritten by the blob — so a renamed product showed two titles in one row. */
function editorState() {
  return {
    current: {
      id: "q1",
      number: "KM00001",
      buyer: "Ada",
      date: "2026-12-01",
      deliveryDate: "2026-12-20",
      lines: [
        {
          id: "l1",
          productId: "p-case",
          name: "Stale Case",
          qty: 1,
          unitPrice: 100,
          colors: [],
          printTexts: [],
        },
      ],
    },
    quotes: [],
  };
}

test("a quotation row's heading and Item box both print the live title", () => {
  const snap = quotationView(editorState(), {
    saveLabel: "Save",
    folds: {},
    lineOpen: {},
    findProduct,
  });
  assert.equal(snap.lines[0].productLabel, "Katinko 3g Hinge Type Case");
  assert.equal(snap.lines[0].name, "Katinko 3g Hinge Type Case");
});

test("without findProduct the editor row keeps its stored title, as before", () => {
  const snap = quotationView(editorState(), { saveLabel: "Save", folds: {}, lineOpen: {} });
  assert.equal(snap.lines[0].productLabel, "Stale Case");
  assert.equal(snap.lines[0].name, "Stale Case");
});

test("a paper row with nothing to resolve still prints Item", () => {
  const renderer = createQuoteRenderer({
    lineColorParts: () => [],
    lineProduction: () => "",
    linePrintShown: () => "",
    quoteDisplayNumber: () => "KM00001",
    getLogo: () => null,
    findProduct,
  });
  const rows = renderer.quoteRows({ lines: [{ name: "", qty: 1, unitPrice: 100 }] });
  assert.equal(rows[0].name, "Item");
});
