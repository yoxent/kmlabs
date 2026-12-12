/* The Overview's six-month chart, rendered for real.

   A chart that draws nothing still passes a typecheck: recharts asks its box for a
   size, and a box that reports 0 (a hidden tab, a flex parent, a headless DOM) gets
   an empty SVG. So this mounts the panel's chart component in a headless DOM and
   reads the bars it draws. It fails if no bars appear, if a month with money has a
   column of no height, or if the columns stop scaling with the figures.

   The component files are TypeScript, and the test runner has no loader for them:
   they are transpiled with the project's own TypeScript into `node_modules/.cache`
   so their imports resolve, then mounted with `react-dom/client`. No server, no
   database, no browser: the same component the panel uses, drawn in jsdom. */

import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import { JSDOM } from "jsdom";

const OUT = "node_modules/.cache/kmlabs-chart-render";

function transpile(srcPath, outName, rewrites) {
  let js = ts.transpileModule(readFileSync(srcPath, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  for (const [from, to] of rewrites || []) js = js.split(from).join(to);
  writeFileSync(`${OUT}/${outName}`, js);
}

/* Six months with one empty month, and a clear biggest month, so the ranking and a
   zero column can both be read. */
const ROWS = [
  { key: "2026-07", label: "July 2026", value: 5000, cost: 2000, profit: 3000, costLabel: "C5", profitLabel: "P5" },
  { key: "2026-08", label: "August 2026", value: 0, cost: 0, profit: 0, costLabel: "C0", profitLabel: "P0" },
  { key: "2026-09", label: "September 2026", value: 12000, cost: 5000, profit: 7000, costLabel: "C12", profitLabel: "P12" },
  { key: "2026-10", label: "October 2026", value: 3000, cost: 1000, profit: 2000, costLabel: "C3", profitLabel: "P3" },
  { key: "2026-11", label: "November 2026", value: 8000, cost: 3000, profit: 5000, costLabel: "C8", profitLabel: "P8" },
  { key: "2026-12", label: "December 2026", value: 15000, cost: 6000, profit: 9000, costLabel: "C15", profitLabel: "P15" },
];

/* The DOM recharts needs. `boxWidth` is what the chart's box reports: 0 is the case
   that leaves a measuring chart blank, so the fallback is what gets tested first. */
function headlessDom(boxWidth) {
  const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
    pretendToBeVisual: true,
  });
  const win = dom.window;
  globalThis.window = win;
  globalThis.document = win.document;
  Object.defineProperty(globalThis, "navigator", { value: win.navigator, configurable: true });
  globalThis.HTMLElement = win.HTMLElement;
  globalThis.Element = win.Element;
  globalThis.SVGElement = win.SVGElement;
  globalThis.getComputedStyle = win.getComputedStyle.bind(win);
  globalThis.requestAnimationFrame = (cb) => win.setTimeout(cb, 0);
  globalThis.ResizeObserver = class {
    constructor(callback) {
      this.callback = callback;
    }
    observe(element) {
      this.callback(
        [{ target: element, contentRect: { width: boxWidth, height: 220, top: 0, left: 0, bottom: 0, right: 0, x: 0, y: 0 } }],
        this,
      );
    }
    unobserve() {}
    disconnect() {}
  };
  /* jsdom reports every rect as 0. The chart reads its box, so both readings are
     stubbed: the rect the component asks for, and the observer above. */
  win.Element.prototype.getBoundingClientRect = function () {
    return { width: boxWidth, height: 220, top: 0, left: 0, bottom: 220, right: boxWidth, x: 0, y: 0, toJSON() {} };
  };
  return dom;
}

/* The bars recharts draws, as `{ height, width }` in SVG units. A column is the sum
   of its segments (cost and profit), which is what the mission wants to see: a real
   column, not a zero-height sliver. */
function barsIn(root) {
  /* Each drawn segment is a `<path class="recharts-rectangle">` inside its own
     `.recharts-bar-rectangle` group; the path carries the height in SVG units. */
  const shapes = [...root.querySelectorAll(".recharts-bar-rectangle .recharts-rectangle")];
  return shapes.map((shape) => ({
    height: Number(shape.getAttribute("height") ?? 0),
    width: Number(shape.getAttribute("width") ?? 0),
    x: Math.round(Number(shape.getAttribute("x") ?? 0) * 10) / 10,
    visibility: shape.getAttribute("visibility") || "",
  }));
}

/* Column heights per month: the segments of one month share an x. */
function columnsIn(bars) {
  const columns = new Map();
  for (const bar of bars) {
    if (bar.visibility === "hidden" || !(bar.height > 0)) continue;
    columns.set(bar.x, (columns.get(bar.x) || 0) + bar.height);
  }
  return [...columns.values()].sort((a, b) => a - b);
}

async function mountChart(boxWidth) {
  mkdirSync(OUT, { recursive: true });
  transpile("components/ui/chart.tsx", "chart.mjs", [['"@/lib/utils"', '"cn"']]);
  transpile("components/shop/overview-months-chart.tsx", "overview-months-chart.mjs", [
    ['"@/components/ui/chart"', '"./chart.mjs"'],
  ]);
  transpile("components/shop/share-bar.tsx", "share-bar.mjs");

  headlessDom(boxWidth);
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const chart = await import(pathToFileURL(`${OUT}/overview-months-chart.mjs`).href);
  const root = createRoot(document.getElementById("root"));
  root.render(React.createElement(chart.OverviewMonthsChart, { rows: ROWS }));
  await new Promise((resolve) => setTimeout(resolve, 250));
  return { dom: globalThis.document, root };
}

/* jsdom keeps timers alive; closing the window lets the test process end. */
function closeDom() {
  if (globalThis.window && typeof globalThis.window.close === "function") {
    globalThis.window.close();
  }
}

test("the six-month chart draws a column for every month with money", async () => {
  /* A box that reports 0 is the case that leaves a measuring chart blank. */
  const { dom } = await mountChart(0);
  const svg = dom.querySelector("[data-overview-chart] svg");
  assert.ok(svg, "the chart drew its SVG");

  const bars = barsIn(dom);
  /* Five months carry money, and each draws a cost segment and a profit segment;
     the empty month draws nothing at all. */
  assert.equal(bars.length, 10, `ten segments for five months, saw ${bars.length}`);
  assert.ok(
    bars.every((bar) => bar.height > 0 && bar.width > 0),
    "every segment drawn has height and width",
  );

  const columns = columnsIn(bars);
  assert.equal(columns.length, 5, "one column per month with money, and none for the empty month");

  /* Scale: a column is money in, so the 15,000 month is five times the 3,000 one.
     A chart drawing flat bars, or bars from the wrong field, is caught here. */
  const tallest = columns[columns.length - 1];
  const shortest = columns[0];
  assert.ok(tallest > shortest * 4.5, `15000 against 3000 draws five times the column, saw ${tallest} and ${shortest}`);

  closeDom();

  /* The chart is drawn at the box's width once the box has one: a fixed 640 would
     make the panel's chart the wrong size on a wide screen. */
  const measured = await mountChart(900);
  const measuredSvg = measured.dom.querySelector("[data-overview-chart] svg");
  assert.equal(Number(measuredSvg.getAttribute("width")), 900, "the chart takes the box's width");
  closeDom();
});

test("the share bars take their width from the figure they print", async () => {
  mkdirSync(OUT, { recursive: true });
  transpile("components/shop/share-bar.tsx", "share-bar.mjs");
  headlessDom(900);
  const React = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { ShareBar } = await import(pathToFileURL(`${OUT}/share-bar.mjs`).href);

  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  root.render(
    React.createElement(
      React.Fragment,
      null,
      [0, 42.3, 100, 140, -5].map((pct) => React.createElement(ShareBar, { key: String(pct), pct })),
    ),
  );
  await new Promise((resolve) => setTimeout(resolve, 50));

  const widths = [...host.querySelectorAll("[data-share-bar]")].map((bar) => bar.getAttribute("data-share-bar"));
  assert.deepEqual(widths, ["0", "42.3", "100", "100", "0"], "the bar follows the percentage, clamped to 0-100");
  const fills = [...host.querySelectorAll("[data-share-bar] > span")].map((bar) => bar.style.width);
  assert.deepEqual(fills, ["0%", "42.3%", "100%", "100%", "0%"]);
  closeDom();
});
