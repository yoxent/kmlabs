import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("blob bridge exposes customers view channel", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /subscribeView/);
  assert.match(html, /getView/);
  assert.match(html, /notifyShopView/);
  assert.match(html, /shopViews/);
  assert.match(html, /customersView\s*\(/);
});

test("blob bridge exposes customers actions", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /customers:\s*\{/);
  assert.match(html, /setSearch:/);
  assert.match(html, /setSort:/);
  assert.match(html, /setShowCompleted:/);
  assert.match(html, /setMonth:/);
  assert.match(html, /openDemand:/);
  assert.match(html, /openCost:/);
});

test("KmlabsShopBridge types include customers view channel", async () => {
  const src = await readFile(new URL("../components/shop/kmlabs-shop.ts", import.meta.url), "utf8");
  assert.match(src, /getView/);
  assert.match(src, /subscribeView/);
  assert.match(src, /customers:\s*\{/);
  assert.match(src, /setSearch/);
});

test("customers vanilla surface wrapper and react peel CSS", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /id="customersVanillaSurface"/);
  assert.match(html, /html\[data-customers-react="1"\]\s*#customersVanillaSurface/);
  assert.match(html, /customersReactPeelActive/);
  const overlayAfterPanel = html.indexOf('id="demandOverlay"') > html.indexOf("customersVanillaSurface");
  assert.ok(overlayAfterPanel, "demand overlay stays outside vanilla surface wrapper");
});

test("ShopShell mounts CustomersPanel when customers section", async () => {
  const src = await readFile(new URL("../components/shop/shop-shell.tsx", import.meta.url), "utf8");
  assert.match(src, /CustomersPanel/);
  assert.match(src, /customersReact/);
  assert.match(src, /dataset\.customersReact/);
});