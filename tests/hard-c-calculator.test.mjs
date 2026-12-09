import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("blob bridge exposes calculator view channel", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /calculatorView\s*\(/);
  assert.match(html, /buildCalculatorShopView/);
  assert.match(html, /calculatorReactPeelActive/);
  assert.match(html, /shopViews\s*=\s*\{[^}]*calculator/);
});

test("blob bridge exposes calculator actions", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /calculator:\s*\{/);
  assert.match(html, /setPanelOpen:/);
  assert.match(html, /applyReactCalculatorField/);
  assert.match(html, /addPrinterFromUi/);
  assert.match(html, /removePrinterWithConfirm/);
  assert.match(html, /clearSelectPrinterName:/);
});

test("add and remove printer mark the open rate slot dirty", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const add = html.indexOf("function addPrinterFromUi");
  const remove = html.indexOf("function removePrinterWithConfirm");
  assert.ok(add >= 0 && remove > add);
  const addBody = html.slice(add, remove);
  assert.match(addBody, /rateMarkEdited\s*\(/);
  const removeEnd = html.indexOf("function notifyShopSection", remove);
  const removeBody = html.slice(remove, removeEnd > remove ? removeEnd : remove + 2000);
  assert.match(removeBody, /rateMarkEdited\s*\(/);
});

test("KmlabsShopBridge types include calculator actions", async () => {
  const src = await readFile(new URL("../components/shop/kmlabs-shop.ts", import.meta.url), "utf8");
  assert.match(src, /calculator:\s*\{/);
  assert.match(src, /setPanelOpen/);
  assert.match(src, /clearSelectPrinterName/);
  assert.match(src, /addPrinter/);
});

test("ShopShell mounts CalculatorPanel when calculator section", async () => {
  const src = await readFile(new URL("../components/shop/shop-shell.tsx", import.meta.url), "utf8");
  assert.match(src, /CalculatorPanel/);
  assert.match(src, /calculatorReact/);
  assert.match(src, /dataset\.calculatorReact/);
});

test("calculator vanilla surface wrapper and react peel CSS", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /id="calculatorVanillaSurface"/);
  assert.match(html, /html\[data-calculator-react="1"\]\s*#calculatorVanillaSurface/);
  const rate = html.indexOf('id="rateHeader"');
  const host = html.indexOf('id="calculatorReactHost"');
  const surface = html.indexOf('id="calculatorVanillaSurface"');
  const strip = html.indexOf('id="rateStrip"');
  const close = html.indexOf("<!-- ============ MATERIALS");
  assert.ok(rate >= 0 && host > rate && surface > host, "react host sits under the rate bar, outside the vanilla surface");
  assert.ok(surface >= 0 && strip > surface, "rateStrip sits inside the vanilla surface");
  assert.ok(strip < close, "calculator surface ends before materials");
  const panel = await readFile(new URL("../components/shop/calculator-panel.tsx", import.meta.url), "utf8");
  assert.match(panel, /createPortal/);
  assert.match(panel, /calculatorReactHost/);
});
