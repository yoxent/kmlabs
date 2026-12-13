/* The Overview panel, actually rendered.

   The source pins in `view-overview.test.mjs` prove the words and the hooks exist;
   they cannot prove the component paints them. This test renders `OverviewContent`
   with `react-dom/server` on a fixture snapshot, so every panel the approved plan
   lists must appear in real markup. Remove a panel and this file goes red.

   The panel is a `.tsx`; `jiti` is the repo's installed TypeScript loader, so no
   build step and no browser are needed. `OverviewContent` is the pure half of
   `OverviewPanel`: it takes the snapshot and runs no effect, which is what makes a
   headless render show data instead of "Loading". */

import test from "node:test";
import assert from "node:assert/strict";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createJiti } from "jiti";
import { fileURLToPath } from "node:url";
import { deriveRates } from "../lib/shop-model.mjs";
import { overviewView } from "../lib/view-overview.mjs";

/* jiti compiles JSX to the classic runtime, and the components rely on Next's
   automatic runtime (they import no React). One global makes the classic call
   resolve while the panel is loaded. */
globalThis.React = React;

const root = fileURLToPath(new URL("..", import.meta.url));
const jiti = createJiti(import.meta.url, { jsx: true, alias: { "@": root } });
const panel = await jiti.import("../components/shop/overview-panel.tsx");

const PLA = { id: "pla", name: "PLA", pricePerKg: 1000, density: 1.24, netGrams: 1000 };
const RATES = deriveRates({ filaments: [PLA] });

/* A book that fills every panel: money this month, an open order, a flagged order,
   a delivered-short order, free labour, ads, and seven saves so the recent-orders
   limit has something to cut. */
function book() {
  const quote = (id, over) => ({
    id,
    number: "",
    buyer: "Buyer " + id,
    contact: "09170000000",
    address: "1 Test St",
    orderStatus: "Pending",
    payStatus: "Pending",
    deliveryStatus: "Pending",
    statusDates: {},
    payments: [],
    specialRequests: [],
    savedAt: "2026-12-01T10:00:00.000Z",
    lines: [{ id: "l-" + id, qty: 2, unitPrice: 1000, productId: "p1", name: "Case" }],
    ...over,
  });

  const paid = quote("q-pay", {
    number: "KM00001",
    statusDates: { payment: { "DP paid": "2026-12-05" } },
    payments: [{ id: "p1", amount: 1000, date: "2026-12-05" }],
  });
  const flagged = quote("q-flag", {
    number: "KM00002",
    buyer: "Flagged Buyer",
    lines: [
      {
        id: "l-flag",
        qty: 1,
        unitPrice: 800,
        productId: "p1",
        name: "Case",
        colors: [],
        printTexts: [],
      },
    ],
    savedAt: "2026-12-02T10:00:00.000Z",
  });
  const deliveredShort = quote("q-short", {
    number: "KM00003",
    buyer: "Delivered Buyer",
    payStatus: "Pending",
    deliveryStatus: "Delivered",
    statusDates: {},
    savedAt: "2026-12-03T10:00:00.000Z",
  });
  /* Six more saves, newest last, so seven records compete for six rows. */
  const saved = Array.from({ length: 6 }, (_, i) =>
    quote("q-save-" + i, {
      buyer: "Saved Buyer " + i,
      savedAt: "2026-12-1" + (i + 2) + "T10:00:00.000Z",
    }),
  );
  saved[5].number = "KM00009";

  return {
    quotes: [paid, flagged, deliveredShort, ...saved],
    products: [
      {
        id: "p1",
        name: "Case",
        laborCost: 20,
        parts: [{ id: "pt1", name: "Body", minutes: 10, materialId: "pla", grams: 20 }],
        materialRequirements: [
          { id: "pt1", label: "Body", grams: 20, materialId: "pla", measurementBasis: "per_unit" },
        ],
      },
      { id: "p2", name: "Free", laborCost: 0 },
    ],
    adWeeks: [{ id: "w1", start: "2026-12-02", end: "2026-12-08", amount: 250 }],
    invoices: [
      {
        id: "i1",
        number: "INV00001",
        quoteId: "q-pay",
        issuedAt: "2026-12-05T11:00:00.000Z",
        buyer: "Buyer q-pay",
        total: 2000,
      },
    ],
    inputs: { filaments: [PLA], capacityHoursPerDay: 8 },
    inventory: {
      warnGrams: 250,
      movements: [
        {
          id: "m1",
          kind: "receive",
          at: "2026-12-04T09:00:00.000Z",
          materialName: "PLA",
          colorName: "Black",
          deltaGrams: 1000,
        },
      ],
      skipped: [],
    },
  };
}

function snapshot() {
  const state = book();
  return overviewView(state, {
    findProduct: (id) => state.products.find((p) => p.id === id) || null,
    rates: RATES,
    lineColorParts: (line) =>
      (line.productId === "p1"
        ? [{ key: "pt1", label: "Body", materialId: "pla" }]
        : []),
    todayISO: "2026-12-15",
  });
}

function render() {
  return renderToStaticMarkup(createElement(panel.OverviewContent, { snap: snapshot() }));
}

const count = (html, needle) => (html.match(new RegExp(needle, "g")) || []).length;

test("the panel renders all seven cards from the snapshot", () => {
  const html = render();
  assert.equal(count(html, 'data-overview-card="'), 7, "seven cards");
  for (const label of [
    "Money in",
    "Profit",
    "Open orders",
    "Needs attention",
    "Production",
    "Stock",
    "Ads",
  ]) {
    assert.ok(html.includes(label), "the panel prints the " + label + " card");
  }
  assert.match(html, /data-overview-card="money"/);
  assert.match(html, /data-overview-labour/, "the free-labour line is drawn");
  assert.match(html, /cost at today(?:&#x27;|')s rates/, "the profit caveat is drawn");
});

test("the panel renders the Last 6 months table and its chart", () => {
  const html = render();
  assert.match(html, /data-overview-months=/, "the table has its hook");
  assert.equal(count(html, 'data-overview-month="'), 6, "six month rows");
  for (const head of ["Month", "Money in", "Cost", "Profit", "Ads", "Ads / sales"]) {
    assert.ok(html.includes(">" + head + "<"), "the table prints the " + head + " column");
  }
  assert.match(html, /data-overview-chart/, "the CSS column chart is drawn");
  assert.equal(count(html, 'data-overview-bar="'), 6, "one column per month");
});

test("the panel renders six recent orders, newest save first", () => {
  const snap = snapshot();
  const html = render();
  assert.match(html, /data-overview-recent-orders/, "the panel has its Recent orders list");
  assert.equal(count(html, 'data-overview-recent-order="'), 6, "six rows, the plan's limit");
  assert.deepEqual(snap.recentOrders.map((row) => row.id), [
    "q-save-5",
    "q-save-4",
    "q-save-3",
    "q-save-2",
    "q-save-1",
    "q-save-0",
  ]);

  /* Every row prints the quote number, buyer, total and status word the crop
     hands it. The rows are cut in order, so the first is the newest save. */
  const rows = html.split('data-overview-recent-order="').slice(1);
  const expected = snap.recentOrders;
  rows.forEach((markup, index) => {
    const row = expected[index];
    assert.ok(markup.includes(row.numberLabel), "row " + index + " prints its quote number");
    assert.ok(markup.includes(row.buyer), "row " + index + " prints its buyer");
    assert.ok(markup.includes(row.statusLabel), "row " + index + " prints its status word");
    assert.match(markup, /data-overview-recent-total/);
    assert.ok(markup.includes(row.totalLabel), "row " + index + " prints its total");
    assert.ok(markup.includes(row.dayLabel), "row " + index + " prints its day");
    /* The total cell holds the money and nothing else. The day is its own cell, so
       a reader that strips every digit from this one cannot pick the day up. */
    const cell = markup.match(/data-overview-recent-total="true">([^<]*)<\/span>/);
    assert.ok(cell, "row " + index + " holds one text and no nested element in its total cell");
    assert.equal(cell[1], row.totalLabel, "row " + index + " prints only its total there");
  });
});

test("the panel renders Top products and Recent activity", () => {
  const html = render();
  assert.match(html, /data-overview-top-products/, "the ranking is drawn");
  assert.ok(count(html, "<li") >= 2, "at least one ranking row and one activity row");
  assert.match(html, /data-overview-recent-total|Top products/);
  assert.ok(html.includes("Top products"), "the ranking is named");
  assert.match(html, /data-overview-activity/, "the timeline is drawn");
  assert.ok(html.includes("Recent activity"), "the timeline is named");
  assert.ok(html.includes("Order saved"), "a saved order is a dated fact");
  assert.ok(html.includes("Payment") || html.includes("Bill issued"), "money is a dated fact");
  assert.ok(html.includes("not an edit log"), "the panel states its limit");
});
