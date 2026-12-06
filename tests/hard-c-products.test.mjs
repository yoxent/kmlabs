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
  assert.match(src, /addCategory:/);
  assert.match(src, /renameCategory:/);
  assert.match(src, /removeCategory:/);
});

test("the panel chips every category, files products by id, and manages the list", async () => {
  const src = await readFile(new URL("../components/shop/products-panel.tsx", import.meta.url), "utf8");
  assert.match(src, /snap\.categories\.map/);
  assert.match(src, /products\?\.filterCategory\(/);
  /* A pick from the shop's list, never a typed label. */
  assert.match(src, /<select/);
  assert.match(src, /product:" \+ pid \+ ":categoryId"/);
  /* The list itself: add, rename on blur, delete after a second press. */
  assert.match(src, /data-category-manager/);
  assert.match(src, /products\?\.addCategory\(/);
  assert.match(src, /products\?\.renameCategory\(/);
  assert.match(src, /products\?\.removeCategory\(/);
});

test("the blob stores the category list and files products by id", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  /* The list is state, not derived: a save carries it, or a reload loses it.
     Both whitelists have to name it — the product normalizer for the filing, and
     normalizeState, because it rebuilds the state every later write sends. */
  assert.match(html, /categories: \[\],/);
  assert.match(html, /var collapsed = collapseCategories\(raw\.categories\)/);
  assert.match(html, /var categories = collapsed\.categories;/);
  /* Two rows differing only in case are one label; the loader moves products off
     the dropped id, so a chip never silently unfiles them. */
  assert.match(html, /collapsed\.remap\[p\.categoryId\]/);
  assert.match(html, /rateSets: rateSets, texts: texts,\s*categories: categories/);
  assert.match(html, /function addCategoryFromUi/);
  assert.match(html, /function renameCategoryFromUi/);
  assert.match(html, /function removeCategoryFromUi/);
  /* The list rules are the model's, pure and unit-tested: refuse a duplicate
     name, keep the id on rename, and unfile a deleted category's products. The
     blob only commits, renders and clears its filter. */
  const model = await readFile(new URL("../lib/shop-model.mjs", import.meta.url), "utf8");
  assert.match(model, /export function addCategory\(/);
  assert.match(model, /export function renameCategory\(/);
  assert.match(model, /export function removeCategory\(/);
  assert.match(model, /if \(p && p\.categoryId === id\) p\.categoryId = ""/);
  assert.match(html, /var next = addCategory\(state\.categories, name\)/);
  assert.match(html, /var next = renameCategory\(state\.categories, id, name\)/);
  assert.match(html, /var next = removeCategory\(state\.categories, id, state\.products \|\| \[\]\)/);
  assert.match(html, /bits\[2\] === "categoryId"/);
  assert.match(html, /filterCategory: function \(id\)/);
  assert.match(html, /ui\.productCategory = isCategoryId\(id\)/);
  assert.match(html, /name: "_New product", categoryId: ""/);
  /* The whitelist normalizer drops anything it does not name, so the filing link
     disappears on the next load unless it is listed here. */
  assert.match(html, /categoryId: isCategoryId\(p\.categoryId\)/);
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
