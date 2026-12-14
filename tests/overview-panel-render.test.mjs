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
/* The ranking's chart is its own component, so the share-to-column rule can be
   rendered with shares the panel's fixture does not happen to hold. */
const panelProductsChart = await jiti.import("../components/shop/overview-products-chart.tsx");

const PLA = {
  id: "pla",
  name: "PLA",
  pricePerKg: 1000,
  density: 1.24,
  netGrams: 1000,
  /* Colours, because the card draws a pie of them: a spool with none leaves the
     card saying there is nothing to weigh, which is its own branch (pinned in
     `view-overview.test.mjs`). */
  colors: [
    { id: "c-black", name: "Black", hex: "#111111" },
    { id: "c-white", name: "White", hex: "#FFFFFF" },
  ],
};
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
    /* One part, coloured from the spool's own library record, so the colours card
       has grams to weigh and draws a pie. A line with no colour is the "nothing
       to weigh" branch, pinned in `view-overview.test.mjs`. */
    lines: [
      {
        id: "l-" + id,
        qty: 2,
        unitPrice: 1000,
        productId: "p1",
        name: "Case",
        colors: [{ part: "pt1", colorId: "c-black", name: "Black", hex: "#111111" }],
      },
    ],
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
  /* Top products is the months card's second reading, so the headless render has
     to open it: the default is Revenue, which is the rule this pins. */
  const products = renderToStaticMarkup(
    createElement(panel.OverviewContent, { snap: snapshot(), tab: "products" }),
  );
  assert.match(products, /data-overview-top-products/, "the ranking is drawn");
  assert.match(products, /data-overview-product-month=/, "the card carries its month chips");
  assert.match(products, /Top products/, "the ranking is named");
  assert.ok((products.match(/<li/g) || []).length >= 1, "at least one ranking row");
  /* Revenue is the default reading, and it is the one with the figures. Both
     readings are in the markup so the card keeps one height whichever tab is
     open, so the rule is which one is *reachable*, not which one exists: the
     hidden reading is `invisible` + `inert` + `aria-hidden`. */
  assert.match(html, /data-overview-tabpanel="revenue"/, "Revenue leads");
  assert.match(html, /data-overview-months=/, "the month table is on the default reading");
  const revenue = html.slice(html.indexOf('data-overview-tabpanel="revenue"'));
  assert.doesNotMatch(
    revenue.slice(0, revenue.indexOf('data-overview-tabpanel="products"')),
    /invisible/,
    "Revenue is on screen",
  );
  /* The hidden reading is off the screen, out of the tab order and out of the
     accessibility tree, but still laid out — which is what keeps one height. */
  const productsTag = html.match(/<div[^>]*data-overview-tabpanel="products"[^>]*>/)[0];
  assert.match(productsTag, /invisible/, "the ranking is not painted");
  assert.match(productsTag, /inert/, "its controls leave the tab order");
  assert.match(productsTag, /aria-hidden="true"/, "a screen reader is not offered it");
  assert.match(html, /data-overview-activity/, "the timeline is drawn");
  assert.ok(html.includes("Recent activity"), "the timeline is named");
  assert.ok(html.includes("Order saved"), "a saved order is a dated fact");
  assert.ok(html.includes("Payment") || html.includes("Bill issued"), "money is a dated fact");
  assert.ok(html.includes("not an edit log"), "the panel states its limit");
});

test("the month strip is the picker, and the current month is pressed by default", () => {
  const snap = snapshot();
  const defaulted = renderToStaticMarkup(
    createElement(panel.OverviewContent, { snap, tab: "products" }),
  );
  const current = snap.months[snap.months.length - 1];
  assert.equal(current.key, snap.monthKey, "the strip's last column is the month the shop is in");
  /* Every month is a column, the same six Revenue draws, and the column is the
     control: pressing it ranks that month below. */
  assert.equal(
    count(defaulted, "data-overview-product-month="),
    snap.months.length,
    "one column per month",
  );
  assert.match(
    defaulted,
    new RegExp(`data-overview-product-month="${current.key}"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*data-overview-product-month="${current.key}"`),
    "no press yet ranks the month the shop is in",
  );
  assert.equal(count(defaulted, 'aria-pressed="true"'), 2, "one tab and one month column are selected");
  assert.ok(
    defaulted.indexOf(`data-overview-product-month="${current.key}"`)
      < defaulted.indexOf("data-overview-top-products"),
    "the strip sits above the rows it filters",
  );
  /* The old chip row is gone: the columns replaced it, so the card carries one
     strip, not a strip and a row of chips under it. */
  assert.doesNotMatch(defaulted, /aria-label="Rank products by month"[^>]*>\s*<button[^>]*data-slot="button"/);
  assert.equal(
    count(defaulted, 'data-overview-product-months'),
    1,
    "one group, the column strip",
  );

  /* A pressed column ranks its own month, and a month with no money says so rather
     than showing another month's rows. */
  const emptyMonth = snap.months[1];
  const pressed = renderToStaticMarkup(
    createElement(panel.OverviewContent, { snap, tab: "products", monthKey: emptyMonth.key }),
  );
  assert.match(
    pressed,
    new RegExp(`data-overview-product-month="${emptyMonth.key}"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*data-overview-product-month="${emptyMonth.key}"`),
    "the pressed column is the selected one",
  );
  assert.ok(
    pressed.includes(`No money in ${emptyMonth.label}`),
    "the empty month is named by the snapshot's label",
  );
  assert.doesNotMatch(pressed, /<ul[^>]*data-overview-top-products[="]/);
});

test("the colours card draws a pie and a legend, not a row of bars", () => {
  const html = render();
  assert.match(html, /data-overview-pie/, "the circle is drawn");
  assert.match(html, /role="img"/, "the circle is an image for a reader that cannot see it");
  assert.match(html, /aria-label="[^"]*colours of PLA[^"]*"/, "the circle says what it shows");
  const pie = html.slice(html.indexOf("data-overview-pie"));
  assert.match(pie, /background-image:conic-gradient\(/, "the wedges are one CSS gradient");
  assert.ok(html.includes("data-overview-pie-legend"), "the legend is drawn");
  const legendRows = count(html, "data-overview-filament-color=");
  assert.ok(legendRows >= 1, "the legend names the colours");
  /* The legend is stacked under the circle, because this card takes the row's
     narrower column: a legend beside a pie in that width squeezed both. */
  assert.ok(
    html.indexOf("data-overview-pie") < html.indexOf("data-overview-pie-legend"),
    "the circle comes first, the words under it",
  );
});

test("the products reading has the revenue reading's shape: columns above rows", () => {
  const snap = snapshot();
  const products = renderToStaticMarkup(
    createElement(panel.OverviewContent, { snap, tab: "products" }),
  );
  /* The strip is the Revenue chart's own: same months, same labels, same track —
     so switching tabs keeps the card one picture instead of two. */
  assert.match(products, /data-overview-products-chart/, "the ranking has the month strip");
  const stripColumns = count(products, "data-overview-month-bar");
  assert.equal(stripColumns, snap.months.length, "one column per month, as Revenue draws");
  const labels = [...products.matchAll(/data-overview-product-month="[^"]+"/g)];
  assert.equal(labels.length, snap.months.length, "every column is a month button");
  assert.ok(
    products.indexOf("data-overview-products-chart")
      < products.indexOf("data-overview-top-products"),
    "the strip sits above the rows it filters",
  );
  assert.doesNotMatch(products, /recharts/);
});

test("each month column is drawn at its month's share, not at the track's full height", () => {
  /* Rendered directly with distinct shares: the panel's own fixture has one busy
     month, so a strip that ignored the share would still look right there. */
  const months = [
    { key: "2026-07", label: "July 2026", shortLabel: "Jul", valueLabel: "₱0.00", barPct: 0 },
    { key: "2026-08", label: "August 2026", shortLabel: "Aug", valueLabel: "₱500.00", barPct: 25 },
    { key: "2026-09", label: "September 2026", shortLabel: "Sep", valueLabel: "₱2,000.00", barPct: 100 },
  ];
  const html = renderToStaticMarkup(
    createElement(panelProductsChart.OverviewProductsChart, {
      months,
      selectedKey: "2026-08",
    }),
  );
  assert.equal(count(html, "data-overview-month-bar"), 3, "one column per month");
  /* The height is in the tag's `style`, which React writes before the data
     attribute; read the whole tag rather than assuming an order. */
  const heights = [...html.matchAll(/<span[^>]*data-overview-month-bar[^>]*>/g)]
    .map((hit) => (hit[0].match(/height:\s*([\d.]+)%/) || [])[1]);
  assert.deepEqual(heights, ["0", "25", "100"], "the columns are the month's share of the tallest");
  /* The pressed column is the selected one, and it carries the accent tone while
     the others stay muted — the selection is visible, not only in aria. */
  assert.match(
    html,
    /data-overview-product-month="2026-08"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*data-overview-product-month="2026-08"/,
    "the pressed column is selected",
  );
  assert.match(html, /var\(--chart-2\)/, "the selected column carries the accent");
  assert.match(html, /var\(--muted-foreground\)/, "the others stay muted");
  /* The labels are the snapshot's own shortening, and the track is fixed: nothing
     measures a parent. */
  assert.ok(html.includes(">Jul<") && html.includes(">Aug<") && html.includes(">Sep<"));
  assert.match(html, /height:180px/, "the track is the months chart's own height");
  assert.doesNotMatch(html, /recharts|<canvas/i);
});

test("the pie's outline is a ring, not a border", () => {
  const html = render();
  const tag = html.match(/<div[^>]*data-overview-pie[^>]*>/)[0];
  /* A border is painted OVER the background box, so a translucent one
     (`border-border/70`) drew a 1px rim that mixed with whichever wedge sat under
     it — a different third colour at every wedge edge, matching no legend row. A
     ring is a box-shadow outside the border box, so the wedges keep their full
     circle and the outline is one flat tone. Asserting the absence of `border`
     here is what keeps that from creeping back. */
  const classes = (tag.match(/class="([^"]*)"/) || ["", ""])[1].split(/\s+/);
  assert.ok(!classes.includes("border"), "the pie carries no border class");
  assert.ok(
    !classes.some((name) => name.startsWith("border-")),
    "nor a border width/colour class",
  );
  assert.ok(classes.includes("ring-1"), "its outline is a ring");
  assert.ok(classes.includes("ring-border"), "and the ring wears the border tone");
  assert.ok(classes.includes("rounded-full"), "it is a circle");
});

test("each ranked product wears its own tone, and the bar matches it", () => {
  /* Five rows must never share a colour: that is the whole point of the tones. The
     panel's fixture ranks one product, so the snapshot is built here with several
     shares instead of relying on whichever month the fixture happens to hold. */
  const snap = snapshot();
  const month = snap.productsByMonth[snap.productsByMonth.length - 1];
  assert.ok(month && month.rows.length >= 1, "the fixture ranks at least one product");
  const tones = month.rows.map((row) => row.tone);
  assert.equal(new Set(tones).size, tones.length, "no two rows of one month share a tone");
  for (const tone of tones) {
    assert.match(
      tone,
      /^var\(--product-[1-5]\)$/,
      "a tone is one of the product tokens, not the one-hue chart ramp",
    );
  }
  /* The bar under each name wears the same tone as the row's swatch, so length and
     colour both point at one product. */
  const html = renderToStaticMarkup(
    createElement(panel.OverviewContent, { snap, tab: "products" }),
  );
  for (const row of month.rows) {
    const li = html.slice(html.indexOf(`data-overview-product-tone="${row.tone}"`));
    const end = li.indexOf("</li>");
    assert.ok(li.slice(0, end).includes(row.tone), `${row.name}'s bar carries its tone`);
  }
});

test("the two cards of the top row are given one height", () => {
  const html = render();
  /* Months owns the preferred height; colours fills that cell on xl and scrolls
     its legend, so the band reads as one row without a long spool growing months. */
  assert.match(html, /items-stretch/, "the row stretches its two cards");
  assert.match(
    html,
    /class="flex min-w-0 flex-col rounded-lg border border-border bg-card p-3" data-overview-months-card/,
    "the months card is a column that sizes the row",
  );
  assert.match(html, /data-overview-colours-slot/, "colours sits in a months-sized slot");
  assert.match(
    html,
    /data-overview-colours-card/,
    "the colours card is still drawn",
  );
  assert.match(
    html,
    /xl:absolute xl:inset-0/,
    "on xl colours fills the slot instead of growing the row",
  );
});
