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
  assert.match(html, /showCustomer:/);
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
  assert.match(src, /setMode/);
  assert.match(src, /showCustomer/);
  assert.match(src, /clearCustomerFilter/);
});

test("a directory row opens that buyer's quotes, filtered and explained", async () => {
  const src = await readFile(new URL("../components/shop/orders-panel.tsx", import.meta.url), "utf8");

  /* The row and its name button are one intent, reached both ways. */
  assert.match(src, /orders\?\.showCustomer\(row\.key\)/);
  assert.match(src, /aria-label=\{`Show quotes for \$\{row\.name\}`\}/);

  /* The filter is visible while it is on, and clears from the same strip. */
  assert.match(src, /data-customer-filter=/);
  assert.match(src, /orders\?\.clearCustomerFilter\(\)/);
  assert.match(src, /Show all quotes/);
});

test("the panel paints the read-only customer directory", async () => {
  const src = await readFile(new URL("../components/shop/orders-panel.tsx", import.meta.url), "utf8");
  assert.match(src, /data-orders-mode/);
  assert.match(src, /setMode\("customers"\)/);
  assert.match(src, /customers\?\.empty/);
  assert.match(src, /customerRows\.map/);
});

test("a name-only customer row is tagged, and the copy says how to file it", async () => {
  const src = await readFile(new URL("../components/shop/orders-panel.tsx", import.meta.url), "utf8");

  /* One chip, filled from the id the row already carries: a filed row shows its
     id, an unfiled one shows the tag, so no new snapshot field was needed. */
  assert.match(src, /\{row\.customerId \|\| "by name"\}/);
  assert.match(src, /Pick the customer on one of this buyer's quotes to file it/);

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
  assert.ok(captionAt > 0, "the table carries the caption");
  /* Search from the caption, so an earlier table in the file cannot pass for this one. */
  const tableAt = src.indexOf("<table", captionAt);
  assert.ok(tableAt > captionAt, "the caption precedes the table it qualifies");

  /* The cards are read before the caption, so the scope has to sit above them
     too, and only in Customers mode — in Orders mode the table is the book. */
  const qualifierAt = flat.indexOf("Whole quote book — every saved quote, not only the buyers below");
  assert.ok(qualifierAt > 0, "the cards carry a whole-book qualifier");
  const cardsAt = flat.indexOf("<MetricCard");
  assert.ok(cardsAt > qualifierAt, "the qualifier sits above the cards");
  /* The mode test it sits inside is a short distance back, not somewhere earlier
     in the file: a window, because an unconditional sentence further down would
     still pass a whole-file search. */
  const beforeQualifier = flat.slice(Math.max(0, qualifierAt - 120), qualifierAt);
  assert.match(beforeQualifier, /mode === "customers"/);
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