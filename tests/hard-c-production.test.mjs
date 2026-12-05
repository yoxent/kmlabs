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
