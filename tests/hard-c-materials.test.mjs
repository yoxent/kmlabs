import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("blob bridge exposes materials view channel", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /materialsView\s*\(/);
  assert.match(html, /buildMaterialsShopView/);
  assert.match(html, /materialsReactPeelActive/);
  assert.match(html, /shopViews\s*=\s*\{[^}]*materials/);
});

test("blob bridge exposes materials actions", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /materials:\s*\{/);
  assert.match(html, /setField:/);
  assert.match(html, /blurField:/);
  assert.match(html, /setEditing:/);
  assert.match(html, /setOpen:/);
  assert.match(html, /openColor:/);
  assert.match(html, /removeColor:/);
  assert.match(html, /clearSelectName:/);
  assert.match(html, /removeFilamentWithConfirm/);
});

test("KmlabsShopBridge types include materials actions", async () => {
  const src = await readFile(new URL("../components/shop/kmlabs-shop.ts", import.meta.url), "utf8");
  assert.match(src, /materials:\s*\{/);
  assert.match(src, /setField/);
  assert.match(src, /openColor/);
  assert.match(src, /clearSelectName/);
});

test("MaterialsPanel portals into the section host", async () => {
  const src = await readFile(new URL("../components/shop/materials-panel.tsx", import.meta.url), "utf8");
  assert.match(src, /createPortal/);
  assert.match(src, /materialsReactHost/);
});

test("material Remove lives under a kebab, not a labelled Actions column", async () => {
  const src = await readFile(new URL("../components/shop/materials-panel.tsx", import.meta.url), "utf8");
  assert.match(src, /RowActionsMenu/);
  assert.match(src, /data-material-remove/);
  assert.match(src, /sr-only">Row actions</);
  assert.doesNotMatch(src, />Remove<\/th>/);
});

test("ShopShell mounts MaterialsPanel when materials section", async () => {
  const src = await readFile(new URL("../components/shop/shop-shell.tsx", import.meta.url), "utf8");
  assert.match(src, /MaterialsPanel/);
  assert.match(src, /materialsReact/);
  assert.match(src, /dataset\.materialsReact/);
});

test("Deleting a color asks first, on both surfaces", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const from = html.indexOf('var delColor = t.closest("[data-color-del]")');
  assert.ok(from > 0, "the palette's × still goes through one branch");
  const branch = html.slice(from, html.indexOf("/* A swatch is a span", from));
  assert.match(branch, /openConfirm\(\{/, "the vanilla × asks before it deletes");
  assert.match(branch, /title: "Delete color\?"/);
  assert.match(branch, /removeMaterialColor\(delFilId, delColorId\)/, "the confirm still deletes");
  const bareDelete = html.indexOf('removeMaterialColor(delFilId, delColor.getAttribute("data-color-del"))');
  assert.equal(bareDelete, -1, "no bare delete is left beside the button");

  const panel = await readFile(new URL("../components/shop/materials-panel.tsx", import.meta.url), "utf8");
  const at = panel.indexOf("aria-label={`Remove ${color.name}`}");
  assert.ok(at > 0, "the React × is still the Remove button");
  const onClick = panel.slice(at, panel.indexOf("</Button>", at));
  assert.match(onClick, /openConfirm/, "the React × asks by way of the page's shared dialog");
  assert.match(onClick, /title: "Delete color\?"/);
  assert.doesNotMatch(onClick, /onClick=\{\(\) => materials\?\.removeColor/, "no bare delete is left beside the button");
});

test("materials vanilla surface wrapper and react peel CSS", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /id="materialsVanillaSurface"/);
  assert.match(html, /html\[data-materials-react="1"\]\s*#materialsVanillaSurface/);
  const rate = html.indexOf('id="rateHeader"');
  const host = html.indexOf('id="materialsReactHost"');
  const surface = html.indexOf('id="materialsVanillaSurface"');
  const table = html.indexOf('id="matTable"');
  assert.ok(rate >= 0 && host > rate && surface > host, "react host sits under the rate bar, outside the vanilla surface");
  const close = html.indexOf("<!-- ============ PRODUCTS");
  assert.ok(surface >= 0 && table > surface, "table sits inside the vanilla surface");
  assert.ok(close > table, "vanilla surface closes before the products panel");
  const colorModal = html.indexOf('id="colorOverlay"');
  assert.ok(colorModal > close, "color modal stays outside the materials surface");
});
