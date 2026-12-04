import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("blob bridge exposes quotation view channel", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /quotationView\s*\(/);
  assert.match(html, /buildQuotationShopView/);
  assert.match(html, /quotationReactPeelActive/);
  assert.match(html, /shopViews\s*=\s*\{[^}]*quotation/);
});

test("blob bridge exposes quotation actions", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /quotation:\s*\{/);
  assert.match(html, /refresh:/);
  assert.match(html, /newQuote:/);
  assert.match(html, /saveQuote:/);
  assert.match(html, /setPreviewFlag:/);
  assert.match(html, /openLineColors:/);
  assert.match(html, /setPaymentFocus:/);
});

test("renderQuoteEditor skips vanilla paint when peel active but keeps preview", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const fn = html.indexOf("function renderQuoteEditor");
  assert.ok(fn >= 0);
  const end = html.indexOf("\n  function ", fn + "function renderQuoteEditor".length);
  const body = html.slice(fn, end > fn ? end : fn + 4000);
  assert.match(body, /quotationReactPeelActive/);
  assert.match(body, /renderQuotePreview/);
  assert.match(body, /buildQuotationShopView/);
});

test("KmlabsShopBridge types include quotation actions", async () => {
  const src = await readFile(new URL("../components/shop/kmlabs-shop.ts", import.meta.url), "utf8");
  assert.match(src, /quotation:\s*\{/);
  assert.match(src, /refresh/);
  assert.match(src, /setPreviewFlag/);
  assert.match(src, /openLineColors/);
  assert.match(src, /setPaymentFocus/);
});

test("QuotationPanel portals into section hosts", async () => {
  const src = await readFile(new URL("../components/shop/quotation-panel.tsx", import.meta.url), "utf8");
  assert.match(src, /createPortal/);
  assert.match(src, /quotationReactHost/);
  assert.match(src, /quotationPreviewSettingsHost/);
  assert.doesNotMatch(src, /drawQuoteCanvas/);
  assert.doesNotMatch(src, /innerHTML/);
});

test("ShopShell mounts QuotationPanel when quotation section", async () => {
  const src = await readFile(new URL("../components/shop/shop-shell.tsx", import.meta.url), "utf8");
  assert.match(src, /QuotationPanel/);
  assert.match(src, /quotationReact/);
  assert.match(src, /dataset\.quotationReact/);
});

test("quotation vanilla surface wrapper and react peel CSS", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /id="quotationVanillaSurface"/);
  assert.match(html, /id="quotationReactHost"/);
  assert.match(html, /id="quotationPreviewSettingsHost"/);
  assert.match(html, /html\[data-quotation-react="1"\]\s*#quotationVanillaSurface/);
  const host = html.indexOf('id="quotationReactHost"');
  const surface = html.indexOf('id="quotationVanillaSurface"');
  const preview = html.indexOf('id="qPreview"');
  const settings = html.indexOf('id="quotationPreviewSettingsHost"');
  assert.ok(host >= 0 && surface > host, "react host sits above the vanilla surface");
  assert.ok(preview > surface, "preview paper sits after vanilla editor surface");
  assert.ok(settings > preview, "settings host wraps preview toggles beside the paper");
});

test("blob wires createQuoteRenderer for dual paint", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /createQuoteRenderer\s*\(/);
  assert.match(html, /function getQuoteRenderer/);
  assert.match(html, /renderPreviewHtml/);
  assert.match(html, /drawCanvas/);
  assert.match(html, /function qImgFont/);
  assert.match(html, /function qCanvasFont/);
});

test("wireQuote save path still exists for peel click-through", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const wire = html.indexOf("function wireQuote");
  assert.ok(wire >= 0);
  const end = html.indexOf("\n  function syncSaveQuoteButton", wire);
  const body = html.slice(wire, end > wire ? end : wire + 20000);
  assert.match(body, /btnSaveQuote/);
  assert.match(body, /beforeunload/);
});

test("quotation peel exposes saved and product combobox intents", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /openSavedPicker:/);
  assert.match(html, /closeSavedPicker:/);
  assert.match(html, /pickSaved:/);
  assert.match(html, /moveSavedPick:/);
  assert.match(html, /openProductPick:/);
  assert.match(html, /setProductSearch:/);
  assert.match(html, /pickProduct:/);
  assert.match(html, /quotationSavedPickSnap/);
  assert.match(html, /quotationProductPickSnap/);
});

test("quotation peel colors fold opens every part via openLineColor", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /quotationLineColorsSnap/);
  assert.match(html, /openLineColor:/);
  assert.match(html, /setLineColorsOpen:/);
  assert.match(html, /addColorway:/);
  assert.match(html, /removeColorway:/);
  const open = html.indexOf("openLineColors: function");
  assert.ok(open >= 0);
  const body = html.slice(open, open + 400);
  assert.doesNotMatch(body, /parts\[0\]\.key/);
  assert.match(body, /setQuoteLineColorsOpen/);
});

test("QuotationPanel paints combobox lists and color picks", async () => {
  const src = await readFile(new URL("../components/shop/quotation-panel.tsx", import.meta.url), "utf8");
  assert.match(src, /qSavedListReact/);
  assert.match(src, /pickSaved/);
  assert.match(src, /product-list-react-/);
  assert.match(src, /pickProduct/);
  assert.match(src, /openLineColor/);
  assert.match(src, /setLineColorsOpen/);
  assert.match(src, /addColorway/);
});

test("quotationView footNote matches vanilla preview copy", async () => {
  const { quotationView } = await import("../lib/view-quotation.mjs");
  const snap = quotationView(
    { current: { lines: [] }, quotes: [], rateSets: [] },
    { saveLabel: "Save quote", folds: {}, lineOpen: {}, completedLocked: false },
  );
  assert.match(snap.footNote, /Copy image pastes the PNG/);
  assert.match(snap.footNote, /Messenger/);
});
