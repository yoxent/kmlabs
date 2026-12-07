import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("blob bridge exposes production view channel", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /subscribeView/);
  assert.match(html, /getView/);
  assert.match(html, /notifyShopView/);
  assert.match(html, /shopViews\.production|shopViews\s*=\s*\{[^}]*production/);
  assert.match(html, /productionView\s*\(/);
  assert.match(html, /buildProductionShopView/);
  assert.match(html, /productionReactPeelActive/);
  assert.match(html, /prodFocusQuoteId/);
});

test("blob bridge exposes production actions", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /production:\s*\{/);
  assert.match(html, /setPrints:/);
  assert.match(html, /setSetDate:/);
  assert.match(html, /setEntryDate:/);
  assert.match(html, /clearFocus:/);
  assert.match(html, /setSoonDays:/);
  assert.match(html, /setFold:/);
  assert.match(html, /setProdStatus:/);
  assert.match(html, /addLegacyDate:/);
  assert.match(html, /removeLegacyDate:/);
});

test("production date wrappers re-render on refuse", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const setSet = html.match(/setSetDate:\s*function\s*\([^)]*\)\s*\{[^}]+\}/);
  const setEntry = html.match(/setEntryDate:\s*function\s*\([^)]*\)\s*\{[^}]+\}/);
  assert.ok(setSet, "setSetDate wrapper present");
  assert.ok(setEntry, "setEntryDate wrapper present");
  assert.match(setSet[0], /if\s*\(\s*!setProductionSetDate\([^)]*\)\s*\)\s*renderProduction\s*\(\s*\)/);
  assert.match(setEntry[0], /if\s*\(\s*!setProductionDate\([^)]*\)\s*\)\s*renderProduction\s*\(\s*\)/);
});

test("production snap path bumps paintToken for date remount", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const panel = await readFile(
    new URL("../components/shop/production-panel.tsx", import.meta.url),
    "utf8",
  );
  const start = html.indexOf("function buildProductionShopView()");
  assert.ok(start >= 0, "buildProductionShopView exists");
  const end = html.indexOf("\n  function ", start + 1);
  const body = html.slice(start, end > start ? end : start + 1200);
  assert.match(html, /var\s+prodPaintToken\s*=\s*0/);
  assert.match(body, /paintToken\s*=\s*\+\+prodPaintToken/);
  assert.match(panel, /paintToken/);
  assert.match(panel, /PaintTokenContext/);
  assert.match(panel, /key=\{`\$\{.*paintToken.*\}`\}|key=\{`[^`]*\$\{paintToken\}[^`]*`\}/);
});

test("KmlabsShopBridge types include production view channel", async () => {
  const src = await readFile(new URL("../components/shop/kmlabs-shop.ts", import.meta.url), "utf8");
  assert.match(src, /getView/);
  assert.match(src, /subscribeView/);
  assert.match(src, /production:\s*\{/);
  assert.match(src, /setPrints/);
  assert.match(src, /setSetDate/);
  assert.match(src, /setEntryDate/);
  assert.match(src, /clearFocus/);
});

test("ShopShell mounts ProductionPanel when production section", async () => {
  const src = await readFile(new URL("../components/shop/shop-shell.tsx", import.meta.url), "utf8");
  assert.match(src, /ProductionPanel/);
  assert.match(src, /productionReact/);
  assert.match(src, /dataset\.productionReact/);
});

test("production vanilla surface wrapper and react peel CSS", async () => {
  const raw = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  /* Windows checkouts may store CRLF; compare on normalized newlines. */
  const html = raw.replace(/\r\n/g, "\n");
  assert.match(html, /id="productionVanillaSurface"/);
  assert.match(html, /html\[data-production-react="1"\]\s*#productionVanillaSurface/);
  assert.match(html, /productionReactPeelActive/);
  const surface = html.indexOf('id="productionVanillaSurface"');
  const board = html.indexOf('id="prodBoard"');
  const empty = html.indexOf('id="prodEmpty"');
  const close = html.indexOf("</div>\n    </section>\n\n    <!-- ============ CALENDAR");
  assert.ok(surface >= 0 && board > surface && empty > surface, "board+empty sit inside vanilla surface");
  assert.ok(close > empty, "vanilla surface closes before calendar panel");
});

test("calendar See Production uses focus channel not board scroll", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const start = html.indexOf("function openCalendarProduction()");
  assert.ok(start >= 0, "openCalendarProduction exists");
  const end = html.indexOf("\n  function ", start + 1);
  const body = html.slice(start, end > start ? end : start + 2500);
  assert.match(body, /prodFocusQuoteId/);
  assert.match(body, /productionVisible\s*\(/);
  assert.match(body, /clearFocus|setTab\("production"/);
  assert.doesNotMatch(body, /prodEls\.board/);
  assert.doesNotMatch(body, /querySelector\([^)]*data-prod-row/);
  assert.doesNotMatch(body, /scrollIntoView/);
  assert.doesNotMatch(body, /markProdSeg/);
});

/* ---------- fold toggles ---------- */

/* Every Production fold mounts open, and a <details> fires a toggle event when it
   is created open. The panel reports each one to setFold, so a fold that did not
   change must not rebuild the whole board: on a real book that was one full
   rebuild per fold (162 folds, seconds of frozen page) every time the tab opened. */
function cutBlobFunction(source, name) {
  const at = source.indexOf("function " + name + "(");
  assert.ok(at >= 0, "blob has no function " + name);
  const open = source.indexOf("{", source.indexOf(")", at));
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === "{") depth += 1;
    if (source[i] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(at, i + 1);
    }
  }
  throw new Error("unbalanced braces in " + name);
}

async function foldHarness() {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const body = cutBlobFunction(html, "prodFoldMap") + "\n" + cutBlobFunction(html, "setProductionFold");
  const calls = { renders: 0 };
  const maps = {
    PROD_CARD_CLOSED: {},
    PROD_MAT_CLOSED: {},
    PROD_PRODUCT_CLOSED: {},
    PROD_COLOR_CLOSED: {},
    PROD_COLOR_PANEL_CLOSED: {},
    PROD_COLOR_PRODUCT_CLOSED: {},
  };
  const make = new Function(
    "maps",
    "calls",
    `
    var PROD_CARD_CLOSED = maps.PROD_CARD_CLOSED, PROD_MAT_CLOSED = maps.PROD_MAT_CLOSED,
      PROD_PRODUCT_CLOSED = maps.PROD_PRODUCT_CLOSED, PROD_COLOR_CLOSED = maps.PROD_COLOR_CLOSED,
      PROD_COLOR_PANEL_CLOSED = maps.PROD_COLOR_PANEL_CLOSED, PROD_COLOR_PRODUCT_CLOSED = maps.PROD_COLOR_PRODUCT_CLOSED;
    function renderProduction() { calls.renders += 1; }
    ${body}
    return setProductionFold;`,
  );
  return { html, setFold: make(maps, calls), calls, maps };
}

test("setFold: a toggle that reports the state the fold already has rebuilds nothing", async () => {
  const { setFold, calls, maps } = await foldHarness();
  /* the mount-time toggles: every fold is open and says so */
  for (let i = 0; i < 50; i++) setFold("colors", "key-" + i, true);
  setFold("card", "q1", true);
  assert.equal(calls.renders, 0, "50 open-on-mount toggles must not rebuild the board");
  assert.deepEqual(maps.PROD_COLOR_CLOSED, {});
  /* closing an already closed fold is also nothing */
  setFold("card", "q1", false);
  assert.equal(calls.renders, 1);
  setFold("card", "q1", false);
  assert.equal(calls.renders, 1, "closing a fold that is already closed rebuilds nothing");
});

test("setFold: a real change still rebuilds once and is remembered", async () => {
  const { setFold, calls, maps } = await foldHarness();
  setFold("colors", "k", false);
  assert.equal(calls.renders, 1);
  assert.equal(maps.PROD_COLOR_CLOSED.k, true, "a closed fold is stored");
  setFold("colors", "k", true);
  assert.equal(calls.renders, 2);
  assert.equal(Object.prototype.hasOwnProperty.call(maps.PROD_COLOR_CLOSED, "k"), false, "an open fold has no entry");
  setFold("product", 7, false);
  assert.equal(maps.PROD_PRODUCT_CLOSED["7"], true, "a numeric key is stored as text");
});

test("setFold: an unknown kind or an empty key does nothing", async () => {
  const { setFold, calls } = await foldHarness();
  setFold("nope", "k", false);
  setFold("colors", "", false);
  setFold("colors", null, false);
  assert.equal(calls.renders, 0);
});

test("the production bridge's setFold goes through setProductionFold", async () => {
  const { html } = await foldHarness();
  const at = html.indexOf("setFold: function (kind, key, open)");
  assert.ok(at >= 0);
  assert.match(html.slice(at, at + 200), /setProductionFold\(kind, key, open\)/);
});
