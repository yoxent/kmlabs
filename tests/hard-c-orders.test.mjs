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
  assert.match(html, /setMode:/);
  assert.match(html, /openDemand:/);
  assert.match(html, /openCost:/);
});

test("KmlabsShopBridge types include orders view channel", async () => {
  const src = await readFile(new URL("../components/shop/kmlabs-shop.ts", import.meta.url), "utf8");
  assert.match(src, /getView/);
  assert.match(src, /subscribeView/);
  assert.match(src, /orders:\s*\{/);
  assert.match(src, /setSearch/);
  assert.match(src, /setMode/);
});

test("the panel paints the read-only customer directory", async () => {
  const src = await readFile(new URL("../components/shop/orders-panel.tsx", import.meta.url), "utf8");
  assert.match(src, /data-orders-mode/);
  assert.match(src, /setMode\("customers"\)/);
  assert.match(src, /customers\?\.empty/);
  assert.match(src, /customerRows\.map/);
});

test("a name-fallback customer row is tagged, and the copy says how to file it", async () => {
  const src = await readFile(new URL("../components/shop/orders-panel.tsx", import.meta.url), "utf8");

  /* The tag hangs off the id the row already carries: no new snapshot field, so a
     row is "filed" or "by name" for exactly the reason the model grouped it. */
  const cell = src.match(/\{row\.customerId \?([\s\S]*?)\) : \(([\s\S]*?)\)\}/);
  assert.ok(cell, "the customer name cell branches on customerId");
  assert.doesNotMatch(cell[1], /by name/, "a filed row shows the id, not the tag");
  assert.match(cell[2], /by name/);
  assert.match(cell[2], /Pick the customer on one of this buyer's quotes to file it/);

  /* And the line above the table says it too, for a reader who never hovers. */
  assert.match(src, /Pick the customer on a quote to file a .{1,3}by name.{1,3} row\./);
});

test("the directory says the cards above it count the whole book", async () => {
  const src = await readFile(new URL("../components/shop/orders-panel.tsx", import.meta.url), "utf8");

  /* The money cards and the month preview count every quote in the book, while the
     table below counts one row per buyer. The caption is what stops a directory
     row's value being read as part of those figures, so pin the sentence and that
     it sits above the table it qualifies. */
  const flat = src.replace(/\s+/g, " ");
  assert.match(
    flat,
    /The cards and month preview above are the whole quote book, not this table\./
  );
  const captionAt = src.indexOf("The cards and month preview above are the whole quote book");
  const tableAt = src.indexOf("<table");
  assert.ok(tableAt > captionAt, "the caption precedes the table it qualifies");

  /* The cards are read before the caption, so the scope has to sit above them
     too, and only in Customers mode — in Orders mode the table is the book. */
  const qualifierAt = flat.indexOf("Whole quote book — every saved quote, not only the buyers below");
  const cardsAt = flat.indexOf("<MetricCard");
  assert.ok(qualifierAt > 0, "the cards carry a whole-book qualifier");
  assert.ok(cardsAt > qualifierAt, "the qualifier sits above the cards");
  assert.match(
    flat,
    /mode === "customers" \? \( <p className="text-xs font-medium text-muted-foreground"> Whole quote book/
  );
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