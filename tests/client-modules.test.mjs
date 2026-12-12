import test from "node:test";
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { runPrebuild, tempBuildTree } from "./prebuild-fixture.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function exportNames(source) {
  const names = new Set();
  for (const m of source.matchAll(
    /^export (?:async )?(?:function\*?|const|let|var|class) ([A-Za-z0-9_$]+)/gm,
  )) {
    names.add(m[1]);
  }
  return [...names];
}

function shopModelImportBlock(clientJs) {
  const m = clientJs.match(/^import\s*\{([\s\S]*?)\}\s*from\s*["']\/shop-model\.mjs/);
  assert.ok(m, "kmlabs.js must start with a shop-model import block");
  return m[1];
}

function parseImportBindingNames(importBlock) {
  return importBlock
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

function importBlockForPublicModule(clientJs, moduleBasename) {
  const fromRe = new RegExp(
    `from\\s*["']\\/${moduleBasename}(?:\\?v=[a-f0-9]+)?["']`,
  );
  const fromMatch = clientJs.match(fromRe);
  assert.ok(fromMatch, `kmlabs.js must import from /${moduleBasename}`);
  const fromIdx = fromMatch.index;
  const openIdx = clientJs.lastIndexOf("import {", fromIdx);
  const closeIdx = clientJs.lastIndexOf("}", fromIdx);
  assert.ok(openIdx >= 0 && closeIdx > openIdx, "import block bounds for " + moduleBasename);
  return clientJs.slice(openIdx + "import {".length, closeIdx);
}

test("prebuild no longer defines stripExports", async () => {
  const prebuild = await readFile(join(root, "scripts/prebuild.mjs"), "utf8");
  assert.doesNotMatch(prebuild, /\bfunction stripExports\b/);
  assert.doesNotMatch(prebuild, /%%SHOP_MODEL%%/);
  assert.doesNotMatch(prebuild, /%%DOM_HELPERS%%/);
  assert.match(prebuild, /%%MODULE_IMPORTS%%/);
  assert.match(prebuild, /presentation-state\.mjs/);
  assert.match(prebuild, /domain-schedule\.mjs/);
  assert.match(prebuild, /domain-rate-slots\.mjs/);
  assert.match(prebuild, /domain-production-prints\.mjs/);
  assert.match(prebuild, /domain-quote-lines\.mjs/);
  assert.match(prebuild, /domain-colorways\.mjs/);
  assert.match(prebuild, /domain-products\.mjs/);
  assert.match(prebuild, /domain-status\.mjs/);
  assert.match(prebuild, /domain-line-fields\.mjs/);
  assert.match(prebuild, /domain-inventory\.mjs/);
  assert.match(prebuild, /sync\.mjs/);
});

test("AppScript loads the shop client as an ES module", async () => {
  const src = await readFile(join(root, "app/AppScript.tsx"), "utf8");
  assert.match(src, /script\.type\s*=\s*["']module["']/);
});

test("prebuild copies modules and emits named imports into kmlabs.js", async (t) => {
  /* A throwaway tree: the suite must not mutate what it is verifying. */
  const built = tempBuildTree(t);
  /* What a killed build leaves behind: a temp file it never renamed. The build
     empties `.prebuild-tmp/` as it starts, and never writes one inside public/. */
  mkdirSync(join(built, ".prebuild-tmp"), { recursive: true });
  writeFileSync(join(built, ".prebuild-tmp/stale.prebuild-tmp"), "stale", "utf8");

  const run = runPrebuild(built);
  assert.equal(run.status, 0, run.stderr || run.stdout);
  assert.equal(existsSync(join(built, ".prebuild-tmp/stale.prebuild-tmp")), false,
    "the build clears a temp file a killed build left behind");
  assert.deepEqual(
    readdirSync(join(built, "public")).filter((name) => name.includes("prebuild-tmp")),
    [],
    "no temp file is ever left inside public/, where it would be served and deployed",
  );

  await access(join(built, "public/shop-model.mjs"));
  await access(join(built, "public/dom.mjs"));
  await access(join(built, "public/section-path.mjs"));
  await access(join(built, "public/calculator-access.mjs"));
  await access(join(built, "public/presentation-state.mjs"));
  await access(join(built, "public/domain-schedule.mjs"));
  await access(join(built, "public/domain-rate-slots.mjs"));
  await access(join(built, "public/domain-production-prints.mjs"));
  await access(join(built, "public/domain-quote-lines.mjs"));
  await access(join(built, "public/domain-colorways.mjs"));
  await access(join(built, "public/domain-products.mjs"));
  await access(join(built, "public/domain-status.mjs"));
  await access(join(built, "public/domain-line-fields.mjs"));
  await access(join(built, "public/domain-inventory.mjs"));
  await access(join(built, "public/customer-search.mjs"));
  await access(join(built, "public/sync.mjs"));
  await access(join(built, "public/view-rate-slots.mjs"));
  await access(join(built, "public/view-orders.mjs"));
  await access(join(built, "public/view-customers.mjs"));
  await access(join(built, "public/view-production.mjs"));
  await access(join(built, "public/view-materials.mjs"));
  await access(join(built, "public/view-inventory.mjs"));
  await access(join(built, "public/overview-metrics.mjs"));
  await access(join(built, "public/view-overview.mjs"));
  await access(join(built, "public/view-products.mjs"));
  await access(join(built, "public/view-calculator.mjs"));
  await access(join(built, "public/view-calendar.mjs"));
  await access(join(built, "public/view-quotation.mjs"));
  await access(join(built, "public/quote-renderer.mjs"));
  await access(join(built, "public/quotation-social.mjs"));
  await access(join(built, "public/quote-print.mjs"));
  await access(join(built, "public/quote-model.mjs"));
  await access(join(built, "public/kmlabs.js"));

  const modelSrc = await readFile(join(root, "lib/shop-model.mjs"), "utf8");
  const domSrc = await readFile(join(root, "lib/dom.mjs"), "utf8");
  const sectionPathSrc = await readFile(join(root, "lib/section-path.mjs"), "utf8");
  const presentationSrc = await readFile(join(root, "lib/presentation-state.mjs"), "utf8");
  const publicModel = await readFile(join(built, "public/shop-model.mjs"), "utf8");
  const publicDom = await readFile(join(built, "public/dom.mjs"), "utf8");
  const publicSectionPath = await readFile(join(built, "public/section-path.mjs"), "utf8");
  const publicPresentation = await readFile(join(built, "public/presentation-state.mjs"), "utf8");
  const publicDomainSchedule = await readFile(join(built, "public/domain-schedule.mjs"), "utf8");
  const publicDomainRateSlots = await readFile(join(built, "public/domain-rate-slots.mjs"), "utf8");
  const publicDomainProductionPrints = await readFile(
    join(built, "public/domain-production-prints.mjs"),
    "utf8",
  );
  const publicDomainQuoteLines = await readFile(
    join(built, "public/domain-quote-lines.mjs"),
    "utf8",
  );
  const publicDomainColorways = await readFile(
    join(built, "public/domain-colorways.mjs"),
    "utf8",
  );
  const publicDomainProducts = await readFile(
    join(built, "public/domain-products.mjs"),
    "utf8",
  );
  const domainQuoteLinesSrc = await readFile(join(root, "lib/domain-quote-lines.mjs"), "utf8");
  const domainProductsSrc = await readFile(join(root, "lib/domain-products.mjs"), "utf8");
  const publicDomainStatus = await readFile(join(built, "public/domain-status.mjs"), "utf8");
  const publicDomainLineFields = await readFile(
    join(built, "public/domain-line-fields.mjs"),
    "utf8",
  );
  const publicDomainInventory = await readFile(
    join(built, "public/domain-inventory.mjs"),
    "utf8",
  );
  const publicSync = await readFile(join(built, "public/sync.mjs"), "utf8");
  const publicCustomerSearch = await readFile(join(built, "public/customer-search.mjs"), "utf8");
  const customerSearchSrc = await readFile(join(root, "lib/customer-search.mjs"), "utf8");
  const publicViewRateSlots = await readFile(join(built, "public/view-rate-slots.mjs"), "utf8");
  assert.equal(publicModel, modelSrc);
  assert.equal(publicDom, domSrc);
  assert.equal(publicSectionPath, sectionPathSrc);
  assert.equal(publicDomainQuoteLines, domainQuoteLinesSrc);
  assert.equal(publicDomainProducts, domainProductsSrc);
  assert.equal(publicCustomerSearch, customerSearchSrc, "the served term rule is the source, copied");
  assert.match(publicPresentation, /from\s+["']\.\/shop-model\.mjs\?v=[a-f0-9]+["']/);
  assert.doesNotMatch(publicPresentation, /from\s+["']\.\/shop-model\.mjs["']/);
  assert.match(publicDomainSchedule, /from\s+["']\.\/shop-model\.mjs\?v=[a-f0-9]+["']/);
  assert.match(publicDomainRateSlots, /from\s+["']\.\/shop-model\.mjs\?v=[a-f0-9]+["']/);
  assert.match(publicDomainProductionPrints, /from\s+["']\.\/shop-model\.mjs\?v=[a-f0-9]+["']/);
  assert.match(publicDomainProductionPrints, /from\s+["']\.\/domain-schedule\.mjs\?v=[a-f0-9]+["']/);
  assert.match(publicDomainProductionPrints, /from\s+["']\.\/domain-status\.mjs\?v=[a-f0-9]+["']/);
  assert.match(publicDomainProductionPrints, /from\s+["']\.\/domain-inventory\.mjs\?v=[a-f0-9]+["']/);
  assert.doesNotMatch(publicDomainProductionPrints, /from\s+["']\.\/domain-inventory\.mjs["']/);
  assert.match(publicDomainColorways, /from\s+["']\.\/shop-model\.mjs\?v=[a-f0-9]+["']/);
  assert.match(publicDomainStatus, /from\s+["']\.\/shop-model\.mjs\?v=[a-f0-9]+["']/);
  assert.doesNotMatch(publicDomainStatus, /from\s+["']\.\/shop-model\.mjs["']/);
  assert.match(publicDomainLineFields, /from\s+["']\.\/shop-model\.mjs\?v=[a-f0-9]+["']/);
  assert.match(
    publicDomainLineFields,
    /from\s+["']\.\/domain-colorways\.mjs\?v=[a-f0-9]+["']/,
  );
  assert.doesNotMatch(publicDomainLineFields, /from\s+["']\.\/domain-colorways\.mjs["']/);
  assert.match(publicDomainInventory, /from\s+["']\.\/shop-model\.mjs\?v=[a-f0-9]+["']/);
  assert.doesNotMatch(publicDomainInventory, /from\s+["']\.\/shop-model\.mjs["']/);
  assert.match(publicSync, /from\s+["']\.\/shop-model\.mjs\?v=[a-f0-9]+["']/);
  assert.match(publicSync, /from\s+["']\.\/dom\.mjs\?v=[a-f0-9]+["']/);
  assert.doesNotMatch(publicSync, /from\s+["']\.\/shop-model\.mjs["']/);
  assert.doesNotMatch(publicSync, /from\s+["']\.\/dom\.mjs["']/);
  assert.match(publicViewRateSlots, /from\s+["']\.\/shop-model\.mjs\?v=[a-f0-9]+["']/);
  assert.match(publicViewRateSlots, /from\s+["']\.\/dom\.mjs\?v=[a-f0-9]+["']/);
  assert.doesNotMatch(publicViewRateSlots, /from\s+["']\.\/shop-model\.mjs["']/);
  assert.doesNotMatch(publicViewRateSlots, /from\s+["']\.\/dom\.mjs["']/);
  assert.match(publicModel, /^export function /m);

  const client = await readFile(join(built, "public/kmlabs.js"), "utf8");
  assert.match(client, /^import \{/m);
  assert.match(client, /from\s+["']\/shop-model\.mjs\?v=[a-f0-9]+["']/);
  assert.match(client, /from\s+["']\/dom\.mjs\?v=[a-f0-9]+["']/);
  assert.match(client, /from\s+["']\/section-path\.mjs(?:\?v=[a-f0-9]+)?["']/);
  assert.match(client, /from\s+["']\/calculator-access\.mjs\?v=[a-f0-9]+["']/);
  assert.match(client, /from\s+["']\/presentation-state\.mjs\?v=[a-f0-9]+["']/);
  assert.match(client, /from\s+["']\/domain-schedule\.mjs\?v=[a-f0-9]+["']/);
  assert.match(client, /from\s+["']\/domain-rate-slots\.mjs\?v=[a-f0-9]+["']/);
  assert.match(client, /from\s+["']\/domain-production-prints\.mjs\?v=[a-f0-9]+["']/);
  assert.match(client, /from\s+["']\/domain-quote-lines\.mjs\?v=[a-f0-9]+["']/);
  assert.match(client, /from\s+["']\/domain-colorways\.mjs\?v=[a-f0-9]+["']/);
  assert.match(client, /from\s+["']\/domain-products\.mjs\?v=[a-f0-9]+["']/);
  assert.match(client, /from\s+["']\/domain-status\.mjs\?v=[a-f0-9]+["']/);
  assert.match(client, /from\s+["']\/domain-line-fields\.mjs\?v=[a-f0-9]+["']/);
  assert.match(client, /from\s+["']\/domain-inventory\.mjs\?v=[a-f0-9]+["']/);
  assert.match(client, /from\s+["']\/customer-search\.mjs\?v=[a-f0-9]+["']/);
  assert.match(client, /from\s+["']\/sync\.mjs\?v=[a-f0-9]+["']/);
  assert.match(client, /from\s+["']\/view-rate-slots\.mjs\?v=[a-f0-9]+["']/);
  assert.match(client, /from\s+["']\/view-quotation\.mjs\?v=[a-f0-9]+["']/);
  assert.match(client, /from\s+["']\/view-customers\.mjs\?v=[a-f0-9]+["']/);

  const sectionPathImportBlock = importBlockForPublicModule(client, "section-path.mjs");
  const sectionPathImportNames = parseImportBindingNames(sectionPathImportBlock);
  for (const name of [
    "sectionFromPathname",
    "pathForSection",
    "isShopSection",
    "DEFAULT_SECTION",
    "SHOP_SECTIONS",
    "pathForInventory",
    "inventoryViewFromPathname",
    "isInventoryView",
    "DEFAULT_INVENTORY_VIEW",
    "CUSTOMER_VIEWS",
    "DEFAULT_CUSTOMER_VIEW",
    "isCustomerView",
    "pathForCustomers",
    "customersViewFromPathname",
  ]) {
    assert.match(
      sectionPathImportBlock,
      new RegExp(`\\b${name}\\b`),
      name + " must appear in the section-path import list",
    );
    assert.ok(
      sectionPathImportNames.includes(name),
      name + " must be a named import binding",
    );
    assert.match(client, new RegExp(`\\b${name}\\b`), name + " must appear in kmlabs.js");
  }

  const presentationImportBlock = importBlockForPublicModule(client, "presentation-state.mjs");
  const presentationImportNames = parseImportBindingNames(presentationImportBlock);
  for (const name of [
    "createUi",
    "filterSortProducts",
    "productViewSignature",
    "compareMaterials",
    "compareCustomers",
    "compareProduction",
    "materialSortMode",
    "defaultMaterialSortDir",
    "defaultCustSortDir",
    "ORDER_STATUSES",
    "PAY_STATUSES",
    "DELIVERY_STATUSES",
    "recordItemCount",
    "statusRank",
  ]) {
    assert.ok(presentationImportNames.includes(name), name + " must be imported");
  }

  const scheduleImportNames = parseImportBindingNames(
    importBlockForPublicModule(client, "domain-schedule.mjs"),
  );
  for (const name of ["applyDeliveryDate", "findQuote"]) {
    assert.ok(scheduleImportNames.includes(name), name + " must be imported");
  }
  const rateSlotImportNames = parseImportBindingNames(
    importBlockForPublicModule(client, "domain-rate-slots.mjs"),
  );
  for (const name of [
    "isRateSlotDirty",
    "restoreWorkingCopyFromSlot",
    "ensureSlotHasProductBaseline",
    "applyOpenSlotFigures",
    "currentWorkingSlotFigures",
  ]) {
    assert.ok(rateSlotImportNames.includes(name), name + " must be imported");
  }
  const productionPrintsImportNames = parseImportBindingNames(
    importBlockForPublicModule(client, "domain-production-prints.mjs"),
  );
  for (const name of [
    "normalizeCompletedPrints",
    "completeAllPrints",
    "applyPrintCompletion",
    "applyProductionPrints",
    "applyStockChange",
    "completeAllPrintsWithStock",
    "applyStockForSave",
  ]) {
    assert.ok(productionPrintsImportNames.includes(name), name + " must be imported");
  }
  const quoteLinesImportNames = parseImportBindingNames(
    importBlockForPublicModule(client, "domain-quote-lines.mjs"),
  );
  for (const name of ["findLine", "addQuoteLine", "removeQuoteLine", "applyLineProduct"]) {
    assert.ok(quoteLinesImportNames.includes(name), name + " must be imported");
  }
  const colorwaysImportNames = parseImportBindingNames(
    importBlockForPublicModule(client, "domain-colorways.mjs"),
  );
  for (const name of [
    "COLORWAY_DRAFT_ID",
    "addColorway",
    "removeColorway",
    "setColorwayQty",
    "setColorwayColor",
    "setLineColor",
    "trimColorwaysToLineQty",
    "colorwaySetsFor",
    "findColorwayColor",
    "lineColorways",
  ]) {
    assert.ok(colorwaysImportNames.includes(name), name + " must be imported");
  }
  const productsImportNames = parseImportBindingNames(
    importBlockForPublicModule(client, "domain-products.mjs"),
  );
  for (const name of [
    "productNameKey",
    "copyProductName",
    "duplicateProductIds",
    "findCatalogProduct",
    "addProduct",
    "insertDuplicate",
    "removeProduct",
  ]) {
    assert.ok(productsImportNames.includes(name), name + " must be imported");
  }
  const statusImportNames = parseImportBindingNames(
    importBlockForPublicModule(client, "domain-status.mjs"),
  );
  for (const name of ["stampQuoteStatus", "overrideQuoteStatusDate", "setQuoteTrackStatus"]) {
    assert.ok(statusImportNames.includes(name), name + " must be imported");
  }
  const lineFieldsImportNames = parseImportBindingNames(
    importBlockForPublicModule(client, "domain-line-fields.mjs"),
  );
  for (const name of [
    "parseLineQtyField",
    "setLineQty",
    "settleLineQty",
    "lineDiscountFieldValue",
    "setLineDiscount",
    "setLineDiscountMode",
    "setLineDiscountScope",
    "setLinePrintText",
    "setLineNotes",
  ]) {
    assert.ok(lineFieldsImportNames.includes(name), name + " must be imported");
  }
  const inventoryImportNames = parseImportBindingNames(
    importBlockForPublicModule(client, "domain-inventory.mjs"),
  );
  for (const name of [
    "onHandGrams",
    "inventoryStatus",
    "trackedInventoryRows",
    "matchLibraryColor",
    "piecesForKeys",
    "stockPreflight",
    "consumeMovements",
    "reverseMovements",
    "receiveMovement",
    "adjustMovement",
    "evaluateGramsSum",
    "activeSkippedCount",
  ]) {
    assert.ok(inventoryImportNames.includes(name), name + " must be imported");
  }
  const viewInventoryImportNames = parseImportBindingNames(
    importBlockForPublicModule(client, "view-inventory.mjs"),
  );
  assert.ok(viewInventoryImportNames.includes("buildInventoryView"), "buildInventoryView must be imported");
  assert.equal(viewInventoryImportNames.length, 1, "view-inventory must export only buildInventoryView");
  const viewCustomersImportNames = parseImportBindingNames(
    importBlockForPublicModule(client, "view-customers.mjs"),
  );
  assert.ok(viewCustomersImportNames.includes("customersView"), "customersView must be imported");
  assert.equal(viewCustomersImportNames.length, 1, "view-customers must export only customersView");
  const publicViewCustomers = await readFile(join(built, "public/view-customers.mjs"), "utf8");
  assert.match(publicViewCustomers, /from\s+["']\.\/shop-model\.mjs\?v=[a-f0-9]+["']/);
  assert.match(publicViewCustomers, /from\s+["']\.\/dom\.mjs\?v=[a-f0-9]+["']/);
  assert.doesNotMatch(publicViewCustomers, /from\s+["']\.\/shop-model\.mjs["']/);
  /* The directory imports the term rule the picker uses, so the view's copy of
     that import must be cache-busted like every other sibling. */
  assert.match(publicViewCustomers, /from\s+["']\.\/customer-search\.mjs\?v=[a-f0-9]+["']/);
  assert.doesNotMatch(publicViewCustomers, /from\s+["']\.\/customer-search\.mjs["']/);
  const syncImportNames = parseImportBindingNames(
    importBlockForPublicModule(client, "sync.mjs"),
  );
  assert.ok(syncImportNames.includes("createSync"), "createSync must be imported");
  const viewRateImportNames = parseImportBindingNames(
    importBlockForPublicModule(client, "view-rate-slots.mjs"),
  );
  assert.ok(viewRateImportNames.includes("createRateSlotUi"), "createRateSlotUi must be imported");
  assert.equal(viewRateImportNames.length, 1, "view-rate-slots must export only createRateSlotUi");
  const viewQuotationImportNames = parseImportBindingNames(
    importBlockForPublicModule(client, "view-quotation.mjs"),
  );
  assert.ok(viewQuotationImportNames.includes("quotationView"), "quotationView must be imported");
  assert.equal(viewQuotationImportNames.length, 1, "view-quotation must export only quotationView");
  const quoteRendererImportNames = parseImportBindingNames(
    importBlockForPublicModule(client, "quote-renderer.mjs"),
  );
  assert.ok(
    quoteRendererImportNames.includes("createQuoteRenderer"),
    "createQuoteRenderer must be imported",
  );
  assert.equal(
    quoteRendererImportNames.length,
    1,
    "quote-renderer must export only createQuoteRenderer",
  );
  const quotePrintImportNames = parseImportBindingNames(
    importBlockForPublicModule(client, "quote-print.mjs"),
  );
  assert.ok(quotePrintImportNames.includes("normalizePrintTexts"));
  assert.ok(quotePrintImportNames.includes("migrateLegacyPrintText"));
  assert.equal(quotePrintImportNames.length, 2, "quote-print exports only the two print helpers");
  const quoteModelImportNames = parseImportBindingNames(
    importBlockForPublicModule(client, "quote-model.mjs"),
  );
  assert.ok(quoteModelImportNames.includes("normalizeQuote"));
  assert.ok(quoteModelImportNames.includes("normalizeQuoteLine"));
  assert.ok(quoteModelImportNames.includes("todayISO"));
  assert.ok(quoteModelImportNames.includes("lineDiscountText"));
  assert.equal(
    quoteModelImportNames.includes("normalizePrintTexts"),
    false,
    "quote-model must not re-export print helpers (collision with quote-print)",
  );

  assert.doesNotMatch(client, /^export function /m);

  for (const name of exportNames(domSrc)) {
    assert.match(client, new RegExp(`\\b${name}\\b`));
  }

  const modelImportBlock = shopModelImportBlock(client);
  const modelImportNames = parseImportBindingNames(modelImportBlock);
  const requiredVarExports = [
    "DEFAULT_SOON_DAYS",
    "PRODUCTION_STATUSES",
    "STATUS_DATE_STEPS",
    "DEFAULT_ASSEMBLY_MIN",
  ];
  for (const name of requiredVarExports) {
    assert.match(
      modelImportBlock,
      new RegExp(`\\b${name}\\b`),
      name + " must appear in the shop-model import list",
    );
    assert.ok(
      modelImportNames.includes(name),
      name + " must be a named import binding",
    );
  }

  const namedExportLines = [
    ...modelSrc.matchAll(/^export (?:async )?(?:function\*?|const|let|var|class) /gm),
  ].length;
  assert.equal(
    exportNames(modelSrc).length,
    namedExportLines,
    "exportNames must cover every named export in shop-model.mjs",
  );

  // Spot-check high-fan-in model names stay in scope via the import list
  for (const name of ["mergeProducts", "quoteLineCost", "rateSetInputs", "esc"]) {
    assert.match(client, new RegExp(`\\b${name}\\b`), name + " must appear in kmlabs.js");
  }
});

test("shop client does not call sync-private quoteIn", async () => {
  /* quoteIn lives only inside createSync. After the sync extract, the
     saved-quote search box must look quotes up via findQuote (domain-schedule),
     not the helper that no longer exists in page scope. */
  const html = await readFile(join(root, "webapp/index.html"), "utf8");
  assert.doesNotMatch(html, /\bquoteIn\b/);
  assert.match(html, /function renderQuoteSavedList\(\)[\s\S]*?\bfindQuote\(state,\s*q\.id\)/);
});

test("generated public modules are gitignored", async () => {
  const gi = await readFile(join(root, ".gitignore"), "utf8");
  assert.match(gi, /\/public\/shop-model\.mjs/);
  assert.match(gi, /\/public\/dom\.mjs/);
  assert.match(gi, /\/public\/section-path\.mjs/);
  assert.match(gi, /\/public\/presentation-state\.mjs/);
  assert.match(gi, /\/public\/domain-schedule\.mjs/);
  assert.match(gi, /\/public\/domain-rate-slots\.mjs/);
  assert.match(gi, /\/public\/domain-production-prints\.mjs/);
  assert.match(gi, /\/public\/domain-quote-lines\.mjs/);
  assert.match(gi, /\/public\/domain-colorways\.mjs/);
  assert.match(gi, /\/public\/domain-products\.mjs/);
  assert.match(gi, /\/public\/domain-status\.mjs/);
  assert.match(gi, /\/public\/domain-line-fields\.mjs/);
  assert.match(gi, /\/public\/domain-inventory\.mjs/);
  assert.match(gi, /\/public\/customer-search\.mjs/);
  assert.match(gi, /\/public\/sync\.mjs/);
  assert.match(gi, /\/public\/view-inventory\.mjs/);
  assert.match(gi, /\/public\/view-customers\.mjs/);
  assert.match(gi, /\/public\/view-quotation\.mjs/);
  assert.match(gi, /\/public\/quote-renderer\.mjs/);
  assert.match(gi, /\/public\/quotation-social\.mjs/);
  assert.match(gi, /\/public\/quote-print\.mjs/);
  assert.match(gi, /\/public\/quote-model\.mjs/);
  assert.match(gi, /\/public\/kmlabs\.js/);
});

/* The blob is one plain script, and prebuild prefixes it with an `import { … }`
   for every export of every PREBUILD_MODULES file. A helper a module keeps
   private is therefore not in scope, and calling it throws only when that line
   runs: `invoiceText is not defined` reached the shop that way, and only a live
   click found it. This reads the same two sources the build reads. */
test("the blob calls only helpers the prebuilt modules export", async () => {
  const prebuild = await readFile(join(root, "scripts/prebuild.mjs"), "utf8");
  const list = prebuild.match(/export const PREBUILD_MODULES = \[([\s\S]*?)\];/);
  assert.ok(list, "prebuild lists its modules in a form this check reads");
  const modules = [...list[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(modules.length > 5, "the module list is not empty");

  const html = await readFile(join(root, "webapp/index.html"), "utf8");
  const start = html.indexOf("<script>");
  const end = html.lastIndexOf("</script>");
  assert.ok(start > 0 && end > start, "webapp/index.html keeps one shop <script> block");
  const blob = html.slice(start + "<script>".length, end);

  /* A name the blob declares itself is the blob's business, not the module's. */
  const blobOwn = new Set(
    [...blob.matchAll(/(?:function|const|let|var|class)\s+([A-Za-z_$][\w$]*)/g)].map((m) => m[1]),
  );
  const exported = new Set();
  const privateIn = new Map();
  for (const file of modules) {
    const source = await readFile(join(root, file), "utf8");
    for (const name of exportNames(source)) exported.add(name);
    for (const m of source.matchAll(
      /^(?:export )?(?:async )?(?:function\*?|const|let|var|class) ([A-Za-z0-9_$]+)/gm,
    )) {
      if (!privateIn.has(m[1])) privateIn.set(m[1], file);
    }
  }

  const offenders = [];
  for (const [name, file] of privateIn) {
    if (exported.has(name) || blobOwn.has(name)) continue;
    /* A call, not a property or a longer name: scan for `name(` and look at the
       character before it. Done by hand because a name may contain `$`, and
       because a pattern built inside a template literal loses `\s` to `s`. */
    const needle = name + "(";
    let at = blob.indexOf(needle);
    while (at >= 0) {
      const before = at === 0 ? "" : blob[at - 1];
      if (!/[A-Za-z0-9_$.]/.test(before)) {
        offenders.push(`${name} (private in ${file})`);
        break;
      }
      at = blob.indexOf(needle, at + 1);
    }
  }

  assert.deepEqual(
    offenders,
    [],
    "the blob calls a helper its module does not export, so that line throws at runtime:\n"
      + offenders.map((o) => `  ${o}`).join("\n")
      + "\nExport the helper from the module, or give the blob its own local.",
  );
  assert.ok(privateIn.size > 0, "the modules do keep helpers private, so the check has a subject");
});
