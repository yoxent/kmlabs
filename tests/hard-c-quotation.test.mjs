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
   open-and-save. Owner is lib/quote-model.mjs (blob 4.3). */

const clientHtml = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
const quoteModelSrc = await readFile(new URL("../lib/quote-model.mjs", import.meta.url), "utf8");

const quoteNormalizer = (() => {
  const start = quoteModelSrc.indexOf("var out = {", quoteModelSrc.indexOf("export function normalizeQuote"));
  assert.ok(start > 0, "normalizeQuote still builds the stored shape explicitly");
  return quoteModelSrc.slice(start, start + 6000);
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

/* A new paper shows the buyer the colours and the printed words until the shop
   turns them off. Only a new draft is seeded: `normalizeQuote` still reads an
   absent key as off, so a stored record does not flip when it is reopened. */
test("a new draft shows colors and print text", () => {
  const start = clientHtml.indexOf("function newQuote()");
  assert.ok(start > 0, "newQuote is still in the client");
  const body = clientHtml.slice(start, start + 1500);
  assert.match(body, /showColors: true/, "a new quote shows its colours");
  assert.match(body, /showPrint: true/, "a new quote shows its printed words");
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
  /* First option, not last: add is reachable before scrolling the directory. */
  const newCustomerAt = panel.indexOf("data-new-customer");
  const pickRowAt = panel.indexOf("data-customer-pick={pick.key}");
  assert.ok(newCustomerAt > 0 && newCustomerAt < pickRowAt, "New Customer is the first option");
  /* Closed box shows the picked name; open, the typed text is only a filter. */
  assert.match(panel, /value=\{open \? search : pickedLabel\}/, "closed input shows the picked customer");
  /* A dropdown, not a permanent box: focus or typing opens it, a pick or a blur
     closes it. */
  assert.match(panel, /const \[open, setOpen\] = React\.useState\(false\)/, "the list has an open state");
  assert.match(panel, /setOpen\(true\)/, "focus opens it");
  assert.match(panel, /onBlur=\{\(\) => setOpen\(false\)\}/, "a blur closes it");
  /* Escape closes it and stops the browser's own clear: a `type="search"` box
     fires `input` when Chromium clears it, and the change handler would read
     that as typing and open the list again. */
  assert.match(
    panel,
    /if \(e\.key !== "Escape"\) return;[\s\S]{0,400}?e\.preventDefault\(\);[\s\S]{0,80}?setOpen\(false\)/,
    "Escape closes the list without the browser's clear",
  );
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
  /* The number is copied as the record holds it: this bridge has no digit rule
     (the module ships with the app bundle, not the prebuild). Typing in the
     field still lands digits. */
  assert.match(
    body,
    /if \(group\.contact\) q\.contact = String\(group\.contact\)/,
    "the pick loads the stored number",
  );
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

/* The Fulfillment fold belongs to its rule, not to the save path. The rule used
   to key on the quote id alone, and a save keeps that id, so a newly stored
   quote never got its card opened (`e2e/saved-picker.spec.mjs` timed out on
   `#qDownPaymentDueReact`). The key now carries the saved state, and a person's
   own Show/Hide for that quote outranks the rule, so a shut card stays shut
   through the save that used to force it open. */
test("the Fulfillment fold rule decides after a save, and a person's choice wins", () => {
  const at = clientHtml.indexOf("function buildQuotationShopView()");
  assert.ok(at > 0, "buildQuotationShopView is still one function");
  const end = clientHtml.indexOf("\n  function ", at + 10);
  const body = clientHtml.slice(at, end > at ? end : at + 6000);
  assert.match(
    body,
    /q\.id \+ \(findRecord\(q\.id\) \? ":saved" : ":draft"\)/,
    "the rule must decide again when the draft becomes a stored quote",
  );
  assert.match(
    body,
    /if \(quotationFoldChosen\.fulfillment !== q\.id\) \{/,
    "a person's Show/Hide for that quote must outrank the rule",
  );
  assert.match(body, /quotationFolds\.fulfillment = quoteFulfillmentDefaultOpen\(q\)/);
  const saveAt = clientHtml.indexOf("function saveQuote(");
  const saveEnd = clientHtml.indexOf("\n  function ", saveAt + 10);
  const saveBody = clientHtml.slice(saveAt, saveEnd > saveAt ? saveEnd : saveAt + 12000);
  assert.doesNotMatch(
    saveBody,
    /quotationFolds\.fulfillment\s*=/,
    "saveQuote must not open the fold itself",
  );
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
  assert.match(src, /quotationPaperActionsHost/);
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
  assert.match(html, /id="quotationPaperActionsHost"/);
  assert.match(html, /html\[data-quotation-react="1"\]\s*#quotationVanillaSurface/);
  /* The peel paints its own toolbar and paper actions. Each vanilla twin must be
     hidden under the peel, or both sets of buttons show at once. */
  assert.match(
    html,
    /html\[data-quotation-react="1"\]\s*#quotationToolbarHost\s*>\s*\[data-quotation-vanilla-toolbar\][\s\S]{0,160}?display:none/,
    "the vanilla quote actions hide under the peel",
  );
  assert.match(
    html,
    /html\[data-quotation-react="1"\]\s*#quotationPaperActionsHost\s*>\s*\[data-quotation-vanilla-toolbar\][\s\S]{0,160}?display:none/,
    "the vanilla paper actions hide under the peel",
  );
  const toolbar = html.indexOf('id="quotationToolbarHost"');
  const host = html.indexOf('id="quotationReactHost"');
  const surface = html.indexOf('id="quotationVanillaSurface"');
  const preview = html.indexOf('id="qPreview"');
  const settings = html.indexOf('id="quotationPreviewSettingsHost"');
  const paperActions = html.indexOf('id="quotationPaperActionsHost"');
  const editorCol = html.indexOf('class="quote-editor-col"');
  assert.ok(toolbar >= 0 && host > toolbar, "the editor bar sits above the react editor host");
  /* The bar lives inside the editor column. As a third grid child it took column
     one, pushed the editor to column two and wrapped the paper to the next row. */
  assert.ok(editorCol >= 0 && toolbar > editorCol, "the bar sits inside the editor column");
  const layoutRule = html.match(/\.quote-layout\{([^}]*)\}/);
  assert.ok(layoutRule, "the layout rule exists");
  assert.match(layoutRule[1], /grid-template-columns:minmax\(0,1fr\) minmax\(500px,520px\)/, "editor and paper keep their two columns");
  assert.ok(host >= 0 && surface > host, "react host sits above the vanilla surface");
  assert.ok(preview > surface, "preview paper sits after vanilla editor surface");
  assert.ok(settings > preview, "settings host wraps preview toggles beside the paper");
  assert.ok(paperActions > surface && paperActions < preview, "paper actions sit above the paper, outside the editor");
});

/* The direct <div> children of the first element with this opening tag. */
function directChildren(html, open) {
  const start = html.indexOf(open);
  if (start < 0) return null;
  const tag = /<div\b[^>]*>|<\/div>/g;
  tag.lastIndex = start + open.length;
  const children = [];
  let depth = 0;
  let m;
  while ((m = tag.exec(html))) {
    if (m[0] === "</div>") {
      if (depth === 0) return children;
      depth -= 1;
      continue;
    }
    if (depth === 0) children.push(m[0]);
    depth += 1;
  }
  return null;
}

/* The layout is a two-column grid: editor on the left, paper on the right. A
   third direct child takes column one, pushes the editor to column two and wraps
   the paper to the next row — which is what a toolbar outside the editor column
   did. Count the direct children, not the rules. */
test("the Quotation layout has exactly two children: editor and paper", () => {
  const children = directChildren(clientHtml, '<div class="quote-layout">');
  assert.ok(children, "the layout wrapper exists");
  assert.equal(children.length, 2, "two columns, no third child");
  assert.match(children[0], /class="quote-editor-col"/, "the editor column comes first");
  assert.match(children[1], /class="previewwrap"/, "the paper column comes second");
});

/* The paper starts level with the editor bar, not level with the quote card: the
   bar is the first thing in the editor column and the paper actions are the first
   thing in the paper column, so both columns begin at the top of the grid row.
   `align-items:start` keeps them there, and nothing pushes the paper down. */
test("the paper column starts level with the editor bar", () => {
  const editor = directChildren(clientHtml, '<div class="quote-editor-col">');
  assert.ok(editor && editor.length, "the editor column has children");
  assert.match(editor[0], /id="quotationToolbarHost"/, "the bar is the first thing in the editor column");
  const paper = directChildren(clientHtml, '<div class="previewwrap">');
  assert.ok(paper && paper.length, "the paper column has children");
  assert.match(paper[0], /id="quotationPaperActionsHost"/, "the paper actions are the first thing in the paper column");
  const layout = clientHtml.match(/\.quote-layout\{([^}]*)\}/);
  assert.ok(layout, "the layout rule exists");
  assert.match(layout[1], /align-items:start/, "both columns start at the top of the row");
  const wrap = clientHtml.match(/\.previewwrap\{([^}]*)\}/);
  assert.ok(wrap, "the paper column rule exists");
  assert.doesNotMatch(wrap[1], /margin-top|padding-top/, "nothing pushes the paper down");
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

test("Quotation and Production name the live library colour, not the stored copy", async () => {
  /* A stored line record keeps a copy of the colour's name and hex. The display
     reads the library by materialId + colorId so a rename shows everywhere; the
     tick key (`piecePrintKey`) still reads the stored copy. */
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /liveColorRecord\(findFilament, findColorwayColor/);
  assert.match(html, /liveColorRecord\(findFilament, lineColorFor/);
  assert.match(
    html,
    /findFilament: findFilament,[\s\S]{0,80}getLogo: function/,
    "the paper renderer reads the live library",
  );
  assert.match(
    html,
    /findFilament: findFilament,\s*\}\);\s*shopViews\.calendar/,
    "the calendar tooltip gets the library too",
  );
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

test("quotation polish: Address is labeled, empty lines prompt, dirty mark exists", async () => {
  const panel = await readFile(new URL("../components/shop/quotation-panel.tsx", import.meta.url), "utf8");
  assert.match(panel, /htmlFor="qAddressReact"/, "Address has a real label");
  assert.match(panel, /id="qAddressReact"/, "and a matching control");
  assert.equal(panel.includes('placeholder="Address"'), false, "placeholder is not the label");
  assert.match(panel, /data-quote-lines-empty/, "empty lines say what to do");
  assert.match(panel, /data-draft-dirty/, "unsaved work is marked on Save");
  assert.match(panel, /tabular-nums/, "payment balance uses tabular figures");
});

test("the Quotation toolbar carries one fill, and it is Save", async () => {
  const panel = await readFile(new URL("../components/shop/quotation-panel.tsx", import.meta.url), "utf8");
  const start = panel.indexOf("const toolbar =");
  const end = panel.indexOf("const paperActions =", start);
  assert.ok(start > 0 && end > start, "the toolbar is still one block");
  const toolbar = panel.slice(start, end);
  /* A fill is a <Button> with no variant: the default variant paints primary.
     Two of them (Save and Copy) sat side by side, so neither read as the act. */
  /* Each button's own opening tag, up to onClick: a variant from a neighbour is
     close enough that a window around the call would read it as this one's. */
  const buttons = toolbar.split("<Button").slice(1).map((chunk) => ({
    head: chunk.slice(0, chunk.indexOf("onClick")),
    whole: chunk,
  }));
  const filled = buttons.filter((b) => !/\bvariant=/.test(b.head));
  assert.equal(filled.length, 1, "only one filled button on the row");
  assert.match(filled[0].whole, /data-quotation-save/, "and the fill is Save, the guard on the draft");
  /* Copy and Download answer Yes with Save's own path, and that freezes the
     paper, so they wear Save's fill. Preview image sends nothing and stays quiet. */
  const paperStart = panel.indexOf("const paperActions =");
  const paperEnd = panel.indexOf("const editor =", paperStart);
  assert.ok(paperStart > 0 && paperEnd > paperStart, "the paper actions are their own block");
  const paper = panel.slice(paperStart, paperEnd);
  const paperButtons = paper.split("<Button").slice(1).map((chunk) => ({
    head: chunk.slice(0, chunk.indexOf("onClick")),
    whole: chunk,
  }));
  assert.equal(paperButtons.length, 3, "three paper actions, no more");
  const preview = paperButtons.find((x) => x.whole.includes("previewImage()"));
  assert.ok(preview, "previewImage is still in the paper actions");
  assert.match(preview.head, /variant="outline"/, "Preview stays quiet: it sends nothing");
  for (const fn of ["copyImage", "downloadPng"]) {
    const b = paperButtons.find((x) => x.whole.includes(fn + "()"));
    assert.ok(b, `${fn} is still in the paper actions`);
    assert.doesNotMatch(b.head, /variant="outline"/, `${fn} wears the Save fill: it freezes the paper`);
  }
  assert.equal(paperButtons.filter((b) => !/\bvariant=/.test(b.head)).length, 2, "Copy and Download are filled");
  /* The hidden vanilla twin keeps the same two weights, so the peel and the
     blob cannot disagree if the peel is off. */
  assert.match(clientHtml, /<button class="btn" id="btnPreviewImage"/, "vanilla Preview is not filled");
  assert.match(clientHtml, /<button class="btn blue" id="btnCopyImage"/, "vanilla Copy carries the fill");
  assert.match(clientHtml, /<button class="btn blue" id="btnDownloadPng"/, "vanilla Download carries the fill");
  assert.match(clientHtml, /<button class="btn blue" id="btnSaveQuote"/, "vanilla Save keeps the fill");
});

/* The TOTAL row's two figures each sit in a narrow column, so neither may wrap:
   a broken peso figure reads as a different number. */
test("the TOTAL row keeps its count and amount on one line", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /\.qtotal-qty\{[^}]*white-space:nowrap/, "the count never wraps");
  assert.match(html, /\.qtotal-qty\{[^}]*padding-right:3%/, "the count ends on the Qty amounts' edge");
  assert.match(html, /\.qtotal-val\{[^}]*white-space:nowrap/, "the amount never wraps");
  assert.match(html, /\.qtotal-lab\{[^}]*text-align:left/, "the label reads from the left edge");
});

test("custom print fee uses money padding and a focused draft", async () => {
  const panel = await readFile(new URL("../components/shop/quotation-panel.tsx", import.meta.url), "utf8");
  assert.match(panel, /function PrintFeeField/, "fee box keeps a draft while focused");
  /* A zero held back from the writer: ₱0 dropped the fee from the item total
     mid-type. */
  assert.match(panel, /function feeAboveZero\(raw: string\): boolean/);
  assert.match(panel, /if \(feeAboveZero\(raw\)\) onCommit\(raw\)/);
  assert.match(panel, /PrintFeeField/, "and the print fold uses it");
  assert.match(panel, /moneyFieldClass.*"line-print-fee"|cn\(moneyFieldClass,\s*"line-print-fee"\)/);
  assert.equal(panel.includes('list="qContactSuggestions"'), false, "contact uses a positioned list, not datalist");
  assert.match(panel, /function ContactNumberField/);
  assert.match(panel, /Special requests ·/, "special requests stay");
  assert.match(panel, /rounded-md border border-border/, "fee folds sit in bordered panels");
});

/* The editor bar keeps three controls: New quote, Save and Rate slot, in one
   wrapping group. The four paper actions moved beside the paper, so the preview
   column carries its own action row above #qPreview. The subgrid rule was stale —
   the toolbar lives in the editor column, which has no grid. */
test("the Quotation toolbar keeps the quote actions, and the paper actions left it", () => {
  const start = clientHtml.indexOf(".quote-toolbar{");
  assert.ok(start > 0, "the toolbar rule exists");
  const rule = clientHtml.slice(start, clientHtml.indexOf("}", start));
  assert.match(rule, /min-width:0/, "the bar guards its column width");
  assert.doesNotMatch(rule, /display:grid|subgrid|grid-column/, "no grid placement is left");
  assert.equal(clientHtml.includes(".quote-toolbar{row-gap"), false, "the dead row-gap is gone");
  const actionsAt = clientHtml.indexOf(".quote-actions,.preview-actions{");
  assert.ok(actionsAt > 0, "the action rows still share one rule");
  const actions = clientHtml.slice(actionsAt, clientHtml.indexOf("}", actionsAt));
  assert.match(actions, /gap:6px/, "the controls sit closer together");
  assert.match(actions, /flex-wrap:wrap/, "a narrow editor column wraps them");
  assert.equal(clientHtml.includes(".preview-actions{margin-left:auto}"), false, "no second push on the group");
  /* The paper actions sit above the paper, and print hides them with the rest. */
  const hostRule = clientHtml.match(/#quotationPaperActionsHost\{([^}]*)\}/);
  assert.ok(hostRule, "the paper-actions host has its own rule");
  assert.match(hostRule[1], /margin-bottom:8px/, "the row clears the paper below it");
  assert.match(clientHtml, /#quotationPaperActionsHost,\.qeditor/, "print hides the paper actions");
});
