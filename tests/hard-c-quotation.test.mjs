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

/* Slice 2 of the customer-identity plan. `normalizeQuote` rebuilds every quote
   from an explicit list, so a key it does not name is dropped on the next
   open-and-save. These are source checks: the client script has no module
   boundary to import, and the failure is "a key is not in a list". */

const clientHtml = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");

const quoteNormalizer = (() => {
  const start = clientHtml.indexOf("var out = {", clientHtml.indexOf("function normalizeQuote(q)"));
  assert.ok(start > 0, "normalizeQuote still builds the stored shape explicitly");
  return clientHtml.slice(start, start + 6000);
})();

test("normalizeQuote keeps a picked customer", () => {
  assert.match(
    quoteNormalizer,
    /customerId: typeof q\.customerId === "string" \? q\.customerId\.trim\(\) : ""/,
    "an id written by any route must survive load and save",
  );
});

test("normalizeQuote keeps each tick's own time", () => {
  assert.match(
    quoteNormalizer,
    /printsAt: normalizePrintStamps\(q\.printsAt, q\.completedPrints\)/,
    "a stamp the stock writer wrote must survive load and save, or the audit goes blind",
  );
});

test("a duplicated order starts with no tick stamps", () => {
  const at = clientHtml.indexOf("q.completedPrints = [];");
  assert.ok(at > 0, "the duplicate path still clears the ticked prints");
  assert.match(
    clientHtml.slice(at, at + 160),
    /printsAt = \{\};/,
    "a copied order is not the one that was ticked, so it inherits no stamp",
  );
});

test("a new draft starts with no customer", () => {
  const start = clientHtml.indexOf("function newQuote()");
  assert.ok(start > 0, "newQuote is still in the client");
  const body = clientHtml.slice(start, start + 1200);
  assert.match(body, /customerId: ""/, "a fresh quote names no customer");
});

test("only a minted id or none can be written", () => {
  const start = clientHtml.indexOf("function quotationSetField(key, raw)");
  assert.ok(start > 0, "quotationSetField is still the one write path");
  const end = clientHtml.indexOf("var QUOTATION_TRACKS", start);
  const body = clientHtml.slice(start, end > start ? end : start + 4000);
  assert.match(body, /key === "customerId"/, "the field has its own branch");
  assert.match(body, /!isCustomerId\(v\)/, "anything that is not a minted id is refused");
  assert.match(body, /q\.customerId = v \? v\.trim\(\) : ""/, "and the empty string clears it");
});

test("editing the buyer name does not move the customer", () => {
  const start = clientHtml.indexOf("function quotationSetField(key, raw)");
  const buyerAt = clientHtml.indexOf('key === "buyer"', start);
  const customerAt = clientHtml.indexOf('key === "customerId"', start);
  assert.ok(buyerAt > start && customerAt > buyerAt, "both branches are in the setter");
  const buyerBranch = clientHtml.slice(buyerAt, customerAt);
  assert.equal(buyerBranch.includes("q.customerId"), false, "a rename is not a re-file");
});

test("the Buyer card picks a customer and cannot name a new one", async () => {
  /* Creating a customer is Customers → Add Customer's job and nothing else's.
     Add Customer is therefore the only mint left in the client. */
  assert.equal(clientHtml.includes("newCustomer: function ()"), false, "the quotation bridge has no mint");
  assert.equal(
    (clientHtml.match(/newCustomerId\(\)/g) || []).length,
    1,
    "the only mint in the client is Add Customer's",
  );
  const panel = await readFile(new URL("../components/shop/quotation-panel.tsx", import.meta.url), "utf8");
  /* The free-text buyer box is gone: a quote's buyer is the customer it is filed
     under, so no typed name can become a customer. */
  assert.equal(panel.includes('id="qBuyerReact"'), false, "no free-text buyer name");
  assert.equal(panel.includes("qBuyerSuggestions"), false, "and no name datalist");
  assert.match(panel, /id="qCustomerSearchReact"/, "a search over the customer list");
  assert.match(panel, /data-customer-pick=\{pick\.key\}/, "one row per customer");
  assert.match(panel, /onPick=\{\(key\) => q\?\.pickCustomer\(key\)\}/, "pressing a row files the quote");
  assert.match(panel, /function CustomerPicker\(/, "the picker is one component, not the card's markup");
  assert.match(panel, /data-new-customer/, "New Customer is a row of the same list");
  assert.match(panel, /getKmlabsShop\(\)\?\.customers\?\.openAdd\(\)/, "and it opens /customers/new");
  /* A dropdown, not a permanent box: focus or typing opens it, a pick or a blur
     closes it. */
  assert.match(panel, /const \[open, setOpen\] = React\.useState\(false\)/, "the list has an open state");
  assert.match(panel, /onFocus=\{\(\) => setOpen\(true\)\}/, "focus opens it");
  assert.match(panel, /onBlur=\{\(\) => setOpen\(false\)\}/, "a blur closes it");
  assert.match(panel, /onPick\(key\);[\s\S]{0,80}?setOpen\(false\)/, "a pick closes it");
  assert.match(panel, /onMouseDown=\{\(e\) => e\.preventDefault\(\)\}/, "a press on a row lands before the blur");
  /* One write for the pair: the id and the name come from the same row. */
  const start = clientHtml.indexOf("pickCustomer: function (key)");
  assert.ok(start > 0, "the bridge files a quote under a picked row");
  const body = clientHtml.slice(start, start + 1700);
  assert.match(body, /q\.customerId = String\(group\.customerId \|\| ""\)/, "the row's id is the field");
  assert.match(body, /q\.buyer = String\(group\.displayName\)/, "and its name is the buyer");
  /* The pick loads the customer's details with the name, and only the ones the
     customer has: a field it never had is left as typed. */
  assert.match(body, /if \(group\.contact\) q\.contact = String\(group\.contact\)/);
  assert.match(body, /if \(group\.address\) q\.address = String\(group\.address\)/);
  assert.match(body, /if \(Array\.isArray\(group\.socials\) && group\.socials\.length\)/);
  assert.match(body, /q\.socials = group\.socials\.map\(/, "handles are copied, not shared");
  assert.match(body, /quotationEdited\(\)/, "one commit for the pair");
});

test("a reorder keeps the customer it was filed under", () => {
  const start = clientHtml.indexOf("function duplicateCompletedQuote()");
  assert.ok(start > 0, "duplicateCompletedQuote is still in the client");
  const body = clientHtml.slice(start, start + 900);
  assert.equal(body.includes("q.customerId"), false, "the copy must not clear the customer");
  assert.match(body, /q\.id = uid\("q"\)/, "it is a new record for the same buyer");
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
  assert.match(src, /quotationToolbarHost/);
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
  assert.match(html, /id="quotationToolbarHost"/);
  assert.match(html, /id="quotationPreviewSettingsHost"/);
  assert.match(html, /html\[data-quotation-react="1"\]\s*#quotationVanillaSurface/);
  const toolbar = html.indexOf('id="quotationToolbarHost"');
  const host = html.indexOf('id="quotationReactHost"');
  const surface = html.indexOf('id="quotationVanillaSurface"');
  const preview = html.indexOf('id="qPreview"');
  const settings = html.indexOf('id="quotationPreviewSettingsHost"');
  assert.ok(toolbar >= 0 && host > toolbar, "toolbar host spans layout above the react editor host");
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
  assert.match(html, /quotationColorsSummarySnap/);
  assert.match(html, /summaryChips/);
  assert.match(html, /colorwayAllocationNotice/);
  assert.match(html, /alloc:\s*allocNotice/);
  assert.doesNotMatch(html, /of " \+ parts\.length \+ " set/);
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

test("quotation peel print-text fold mirrors vanilla flagged parts", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /quotationLinePrintSnap/);
  assert.match(html, /setLinePrintOpen:/);
  assert.match(html, /setPrintText:/);
  assert.match(html, /setPrintPreset:/);
  assert.match(html, /row\.print\s*=\s*quotationLinePrintSnap/);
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
  assert.match(src, /colorway-alloc/);
  assert.match(src, /qty-alloc-/);
  assert.match(src, /line\.colors\.alloc/);
  assert.match(src, /colorHeadChips/);
  assert.match(src, /colorway-chip/);
  assert.match(src, /colorway-text/);
  assert.match(src, /litem-peek/);
  assert.match(src, /litem-peek-print/);
  assert.match(src, /ColorSummaryView/);
  assert.match(src, /setLinePrintOpen/);
  assert.match(src, /setPrintText/);
  assert.match(src, /Print text/);
  assert.match(src, /line-print-input/);
  /* Summary chips live inside the toggle so empty head space still folds. */
  const colorsToggle = src.indexOf('className="line-colors-toggle"');
  assert.ok(colorsToggle >= 0);
  const colorsToggleEnd = src.indexOf("</button>", colorsToggle);
  assert.ok(src.slice(colorsToggle, colorsToggleEnd).includes("ColorSummaryView"));
  const summaryFn = src.indexOf("function ColorSummaryView");
  assert.ok(summaryFn >= 0);
  assert.ok(src.slice(summaryFn, summaryFn + 800).includes("colorHeadChips"));
  /* Collapsed card reuses that summary; the peek hides while the line is open. */
  const peek = src.indexOf('className="litem-peek"');
  assert.ok(peek >= 0);
  assert.ok(src.slice(peek, peek + 400).includes("ColorSummaryView"));
  assert.ok(src.slice(peek, peek + 400).includes("litem-peek-print"));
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
