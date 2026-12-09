import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("blob bridge exposes orders view channel", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /subscribeView/);
  assert.match(html, /getView/);
  assert.match(html, /notifyShopView/);
  assert.match(html, /shopViews/);
  assert.match(html, /ordersView\s*\(/);
});

test("blob bridge exposes orders actions", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /orders:\s*\{/);
  assert.match(html, /setSearch:/);
  assert.match(html, /setSort:/);
  assert.match(html, /setShowCompleted:/);
  assert.match(html, /setMonth:/);
  assert.match(html, /clearCustomerFilter:/);
  assert.match(html, /openDemand:/);
  assert.match(html, /openCost:/);
});

test("KmlabsShopBridge types include orders view channel", async () => {
  const src = await readFile(new URL("../components/shop/kmlabs-shop.ts", import.meta.url), "utf8");
  assert.match(src, /getView/);
  assert.match(src, /subscribeView/);
  assert.match(src, /orders:\s*\{/);
  assert.match(src, /setSearch/);
  assert.match(src, /clearCustomerFilter/);
});

test("a filtered quote list says whose quotes it is showing, and clears from the same strip", async () => {
  const src = await readFile(new URL("../components/shop/orders-panel.tsx", import.meta.url), "utf8");

  /* The filter is visible while it is on, and clears from the same strip. */
  assert.match(src, /data-customer-filter=/);
  assert.match(src, /orders\?\.clearCustomerFilter\(\)/);
  assert.match(src, /Show all quotes/);
});

test("order Load and Delete live under a kebab with row hover", async () => {
  const src = await readFile(new URL("../components/shop/orders-panel.tsx", import.meta.url), "utf8");
  assert.match(src, /RowActionsMenu/);
  assert.match(src, /data-order-load/);
  assert.match(src, /data-order-delete/);
  assert.match(src, /hover:bg-muted\/40/);
  assert.doesNotMatch(src, />Actions<\/span>/);
});

test("the Orders panel no longer paints the customer directory", async () => {
  const src = await readFile(new URL("../components/shop/orders-panel.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(src, /data-orders-mode/);
  assert.doesNotMatch(src, /setMode\("customers"\)/);
  assert.doesNotMatch(src, /customerRows/);
  assert.doesNotMatch(src, /snap\.customers/);
});

test("orders vanilla surface wrapper and react peel CSS", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /id="ordersVanillaSurface"/);
  assert.match(html, /html\[data-orders-react="1"\]\s*#ordersVanillaSurface/);
  assert.match(html, /ordersReactPeelActive/);
  const overlayAfterPanel = html.indexOf('id="demandOverlay"') > html.indexOf("ordersVanillaSurface");
  assert.ok(overlayAfterPanel, "demand overlay stays outside vanilla surface wrapper");
});

test("ShopShell mounts OrdersPanel when orders section", async () => {
  const src = await readFile(new URL("../components/shop/shop-shell.tsx", import.meta.url), "utf8");
  assert.match(src, /OrdersPanel/);
  assert.match(src, /ordersReact/);
  assert.match(src, /dataset\.ordersReact/);
});

test("both sortable tables are painted by one helper, not a copy each", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /function syncSortHeaders\(selector, attr, mode, neutralKey\)/);
  assert.match(
    html,
    /syncSortHeaders\("#custTable", "data-cust-sort", ui\.custSort \|\| "date-asc", ""\)/,
    "the Orders list still marks its column through the shared painter",
  );
  assert.doesNotMatch(html, /function syncCustSortHeaders/, "no second copy of the painter is left behind");
  assert.doesNotMatch(html, /function syncCustDirSortHeaders/, "nor the directory's");
});
