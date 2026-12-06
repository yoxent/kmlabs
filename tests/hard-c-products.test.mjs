import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("blob bridge exposes products view channel", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /productsView\s*\(/);
  assert.match(html, /buildProductsShopView/);
  assert.match(html, /productsReactPeelActive/);
  assert.match(html, /shopViews\s*=\s*\{[^}]*products/);
});

test("blob bridge exposes products actions", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /products:\s*\{/);
  assert.match(html, /toggleFoldAll:/);
  assert.match(html, /applyReactProductField/);
  assert.match(html, /addProductFromUi/);
  assert.match(html, /clearSelectName:/);
  assert.match(html, /setTextsOpen:/);
});

test("KmlabsShopBridge types include products actions", async () => {
  const src = await readFile(new URL("../components/shop/kmlabs-shop.ts", import.meta.url), "utf8");
  assert.match(src, /products:\s*\{/);
  assert.match(src, /toggleFoldAll/);
  assert.match(src, /setTextsOpen/);
  assert.match(src, /clearSelectName/);
  assert.match(src, /filterCategory/);
});

test("the panel renders a chip per category and files the label in the card", async () => {
  const src = await readFile(new URL("../components/shop/products-panel.tsx", import.meta.url), "utf8");
  assert.match(src, /snap\.categories\.map/);
  assert.match(src, /products\?\.filterCategory\(/);
  assert.match(src, /product:" \+ pid \+ ":category"/);
});

test("the blob keeps the category label and the filter", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /bits\[2\] === "category"/);
  assert.match(html, /prod\.category = normalizeCategory\(value\)/);
  assert.match(html, /filterCategory: function \(name\)/);
  assert.match(html, /ui\.productCategory = normalizeCategory\(name\)/);
  assert.match(html, /name: "_New product", category: ""/);
  /* The whitelist normalizer drops anything it does not name, so a category that
     is not listed here disappears on the next load. */
  assert.match(html, /category: normalizeCategory\(p\.category\)/);
});

test("ShopShell mounts ProductsPanel when products section", async () => {
  const src = await readFile(new URL("../components/shop/shop-shell.tsx", import.meta.url), "utf8");
  assert.match(src, /ProductsPanel/);
  assert.match(src, /productsReact/);
  assert.match(src, /dataset\.productsReact/);
});

test("the React Texts × asks before removing a preset", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const at = html.indexOf("removeText: function");
  assert.ok(at > 0, "the bridge exposes removeText");
  assert.match(html.slice(at, at + 300), /removeTextWithConfirm\(id, trigger \|\| null\)/,
    "the bridge asks through the shared confirmation instead of removing at once");
  const panel = await readFile(
    new URL("../components/shop/products-panel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(panel, /products\?\.removeText\(item\.id, e\.currentTarget\)/,
    "the React × passes its button as the dialog trigger");
});

test("products vanilla surface wrapper and react peel CSS", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /id="productsVanillaSurface"/);
  assert.match(html, /html\[data-products-react="1"\]\s*#productsVanillaSurface/);
  const surface = html.indexOf('id="productsVanillaSurface"');
  const list = html.indexOf('id="plist"');
  const texts = html.indexOf('id="textsCard"');
  const close = html.indexOf("<!-- ============ QUOTATION");
  assert.ok(surface >= 0 && list > surface, "plist sits inside the vanilla surface");
  assert.ok(texts > list && texts < close, "texts card sits inside products before quotation");
});
