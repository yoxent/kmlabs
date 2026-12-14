// webapp/index.html stays the source of the shop UI. This splits it into the
// pieces a normal Next.js app serves: global CSS, the page markup, and a static
// client ES module that imports shop-model and dom from public/. Nothing is read
// from disk when a request arrives.
//
// The work is a function so another script can run it in a different directory.
// scripts/pglite-dev.mjs does exactly that after copying sources into the copy:
// the copied app/globals.css and public/kmlabs.js are generated from
// webapp/index.html, and the source tree's own pair may be older than its HTML.
// Regenerating in the copy is what keeps a served page matching its source.
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";

/* Written through a temp file and renamed into place, because this build runs while
   something else may be reading what it writes: `scripts/pglite-dev.mjs` rebuilds
   the copy while `next dev` serves that copy out of its `public/`. A plain write
   truncates the file first, so a reader in that window gets "" — measured
   2026-12-07, a suite run failed reading a generated module as an empty string.
   A rename is atomic, so a reader sees the old contents or the new ones, never a
   half-written file.

   The temp path has to be on the same filesystem as its target (a rename cannot
   cross one) but must NOT be inside `public/` or `app/`: a build killed between the
   write and the rename would leave a file there to be served and deployed. It lives
   in `.prebuild-tmp/` at the root being built, emptied as the build starts, and the
   name is flattened and carries the pid, so no two targets — and no two builds —
   can share a temp file. */
const TEMP_DIR = ".prebuild-tmp";

function tempFor(file) {
  return resolve(TEMP_DIR, file.replace(/[\\/]/g, "__") + "." + process.pid);
}

async function writeAtomic(file, contents) {
  const tmp = tempFor(file);
  await writeFile(tmp, contents);
  await rename(tmp, file);
}

async function copyAtomic(from, to) {
  const tmp = tempFor(to);
  await copyFile(from, tmp);
  await rename(tmp, to);
}
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { resolveDatabaseUrl } from "../lib/database-url.mjs";

/* Only a PRODUCTION deploy has to prove the database and the access code are
   configured. A local copy has neither and must not be held to it, and a Preview
   is deliberately both: its database/code variables are scoped to Production in
   Vercel, so it builds with no database and the gate then refuses every code.
   Only the exact string "preview" skips the guard — a misspelt value or an unset
   VERCEL_ENV is read as production, so an older `vercel build` and a typo both
   keep it.

   The decision is exported and takes the database url rather than reading it, so
   a test asks the question in-process instead of spawning a build that writes the
   working tree. Returns what the build must stop on, empty when it may go on. */
export function deployConfigErrors(env, databaseUrl) {
  if (env.VERCEL !== "1" || env.VERCEL_ENV === "preview") return [];
  const errors = [];
  if (!databaseUrl) {
    errors.push(
      "prebuild: POSTGRES_URL is required on Vercel. In-memory PGlite does not persist on serverless.",
    );
  }
  if ((env.KMLABS_ACCESS_CODE ?? "").trim() === "") {
    errors.push("prebuild: KMLABS_ACCESS_CODE is required on Vercel.");
  }
  return errors;
}

function assertDeployConfigured() {
  const errors = deployConfigErrors(process.env, resolveDatabaseUrl());
  if (errors.length === 0) return;
  for (const line of errors) console.error(line);
  process.exit(1);
}

function exportNames(source) {
  if (/^export\s+\{|^export\s+default\b/m.test(source)) {
    console.error(
      "prebuild: unsupported export form (only named export function/const/let/var/class)",
    );
    process.exit(1);
  }
  const names = new Set();
  for (const m of source.matchAll(
    /^export (?:async )?(?:function\*?|const|let|var|class) ([A-Za-z0-9_$]+)/gm,
  )) {
    names.add(m[1]);
  }
  return [...names].sort();
}

function moduleImportBlock(modulePath, version, names) {
  if (names.length === 0) {
    console.error(`prebuild: ${modulePath} exported no names`);
    process.exit(1);
  }
  return (
    "import {\n  " +
    names.join(",\n  ") +
    `\n} from ${JSON.stringify(modulePath + "?v=" + version)};\n`
  );
}

/* Every module prebuild reads and serves to the client, in the order they are
   written into `public/`. This is the single list: `PREBUILD_INPUTS` below is
   derived from it plus the two non-module inputs, so a module cannot be served
   without being watched, and the watchers cannot drift from what is built.

   Why one list: `scripts/dev.mjs` and `scripts/pglite-dev.mjs` each used to keep
   their own copy of the watch list. Neither was updated when `domain-status.mjs`
   landed, so the copy server booted a client that imported modules its own
   `public/` never received, and every page died on a module 404. A list that has
   to be edited in three places is a list that will be wrong in two. */
export const PREBUILD_MODULES = [
  "lib/shop-model.mjs",
  "lib/dom.mjs",
  "lib/display-format.mjs",
  "lib/view-product-breakdown.mjs",
  "lib/status-tone.mjs",
  "lib/section-path.mjs",
  "lib/calculator-access.mjs",
  "lib/presentation-state.mjs",
  "lib/domain-schedule.mjs",
  "lib/domain-rate-slots.mjs",
  "lib/domain-production-prints.mjs",
  "lib/domain-quote-lines.mjs",
  "lib/domain-colorways.mjs",
  "lib/domain-products.mjs",
  "lib/domain-status.mjs",
  "lib/domain-line-fields.mjs",
  "lib/domain-inventory.mjs",
  "lib/domain-ads.mjs",
  "lib/sync.mjs",
  "lib/view-rate-slots.mjs",
  "lib/view-orders.mjs",
  "lib/customer-search.mjs",
  "lib/view-customers.mjs",
  "lib/view-production.mjs",
  "lib/view-materials.mjs",
  "lib/view-inventory.mjs",
  "lib/overview-metrics.mjs",
  "lib/view-overview.mjs",
  "lib/view-products.mjs",
  "lib/view-calculator.mjs",
  "lib/view-calendar.mjs",
  "lib/view-quotation.mjs",
  "lib/quote-renderer.mjs",
  "lib/quotation-social.mjs",
  "lib/quote-print.mjs",
  "lib/quote-model.mjs",
];

/* Everything whose change makes the generated output stale: the markup, the
   styles, and every module above. `assets/images/` is a directory the build
   reads, so it is watched by prefix rather than as a single entry. */
export const PREBUILD_INPUTS = [
  "webapp/index.html",
  "styles/shadcn.css",
  ...PREBUILD_MODULES,
];

/* The shop sheet is component CSS: it must beat `base` (preflight and element
   defaults) and lose to `utilities` (the per-element `text-xs`, `px-0`, `h-7`
   the React peels reach for). Unlayered, it beat both regardless of
   specificity, which is why every peel carried `!` escapes.

   Applied here rather than in webapp/index.html so the HTML keeps one plain
   <style> block and stays the documented source of truth. */
export const APP_CSS_LAYER = "components";

/* Rebuilds the generated files from webapp/index.html in whatever directory this
   is run from. Exported so scripts/pglite-dev.mjs can regenerate the COPY after
   it copies sources: copying is not enough, because the source tree's own
   generated files can be older than its webapp/index.html, and copying those
   stale results over a fresh copy is how a served page stops matching its own
   source. */
export async function buildApp() {
const html = await readFile("webapp/index.html", "utf8").catch(() => "");
const styleStart = html.indexOf("<style>");
const styleEnd = html.indexOf("</style>");
const bodyStart = html.indexOf("<body>");
const scriptStart = html.indexOf("<script>");
const scriptEnd = html.lastIndexOf("</script>");
if (styleStart < 0 || styleEnd < 0 || bodyStart < 0 || scriptStart < 0 || scriptEnd < 0) {
  console.error("prebuild: webapp/index.html must contain one style block, a body, and a script");
  process.exit(1);
}

const appCss = html.slice(styleStart + "<style>".length, styleEnd).trim() + "\n";
const shell = await readFile("styles/shadcn.css", "utf8");
const marker = "/* %%APP_CSS%% */";
if (!shell.includes(marker)) {
  console.error("prebuild: styles/shadcn.css is missing the app CSS marker");
  process.exit(1);
}
/* A single wrapper around the whole payload, not a per-rule rewrite: nesting
   depth, comments and the two depth-0 :root blocks are all preserved verbatim,
   so no rule inside can be silently dropped by a parse-and-reserialise step. */
const layered = "@layer " + APP_CSS_LAYER + " {\n" + appCss.trim() + "\n}";
const css = shell.replace(marker, layered);
const body = html.slice(bodyStart + "<body>".length, scriptStart).trim();
const js = html.slice(scriptStart + "<script>".length, scriptEnd).trim() + "\n";
const modelSource = await readFile("lib/shop-model.mjs", "utf8");
const domSource = await readFile("lib/dom.mjs", "utf8");
const displayFormatSource = await readFile("lib/display-format.mjs", "utf8");
const viewProductBreakdownSource = await readFile("lib/view-product-breakdown.mjs", "utf8");
const statusToneSource = await readFile("lib/status-tone.mjs", "utf8");
const sectionPathSource = await readFile("lib/section-path.mjs", "utf8");
const calculatorAccessSource = await readFile("lib/calculator-access.mjs", "utf8");
const presentationSource = await readFile("lib/presentation-state.mjs", "utf8");
const domainScheduleSource = await readFile("lib/domain-schedule.mjs", "utf8");
const domainRateSlotsSource = await readFile("lib/domain-rate-slots.mjs", "utf8");
const domainProductionPrintsSource = await readFile("lib/domain-production-prints.mjs", "utf8");
const domainQuoteLinesSource = await readFile("lib/domain-quote-lines.mjs", "utf8");
const domainColorwaysSource = await readFile("lib/domain-colorways.mjs", "utf8");
const domainProductsSource = await readFile("lib/domain-products.mjs", "utf8");
const domainStatusSource = await readFile("lib/domain-status.mjs", "utf8");
const domainLineFieldsSource = await readFile("lib/domain-line-fields.mjs", "utf8");
const domainInventorySource = await readFile("lib/domain-inventory.mjs", "utf8");
const domainAdsSource = await readFile("lib/domain-ads.mjs", "utf8");
const syncSource = await readFile("lib/sync.mjs", "utf8");
const viewRateSlotsSource = await readFile("lib/view-rate-slots.mjs", "utf8");
const viewOrdersSource = await readFile("lib/view-orders.mjs", "utf8");
const customerSearchSource = await readFile("lib/customer-search.mjs", "utf8");
const viewCustomersSource = await readFile("lib/view-customers.mjs", "utf8");
const viewProductionSource = await readFile("lib/view-production.mjs", "utf8");
const viewMaterialsSource = await readFile("lib/view-materials.mjs", "utf8");
const viewInventorySource = await readFile("lib/view-inventory.mjs", "utf8");
const overviewMetricsSource = await readFile("lib/overview-metrics.mjs", "utf8");
const viewOverviewSource = await readFile("lib/view-overview.mjs", "utf8");
const viewProductsSource = await readFile("lib/view-products.mjs", "utf8");
const viewCalculatorSource = await readFile("lib/view-calculator.mjs", "utf8");
const viewCalendarSource = await readFile("lib/view-calendar.mjs", "utf8");
const viewQuotationSource = await readFile("lib/view-quotation.mjs", "utf8");
const quoteRendererSource = await readFile("lib/quote-renderer.mjs", "utf8");
const quotationSocialSource = await readFile("lib/quotation-social.mjs", "utf8");
const quotePrintSource = await readFile("lib/quote-print.mjs", "utf8");
const quoteModelSource = await readFile("lib/quote-model.mjs", "utf8");
const modelHash = createHash("sha256").update(modelSource).digest("hex").slice(0, 12);
const domHash = createHash("sha256").update(domSource).digest("hex").slice(0, 12);
const displayFormatHash = createHash("sha256")
  .update(displayFormatSource)
  .digest("hex")
  .slice(0, 12);
const viewProductBreakdownHash = createHash("sha256")
  .update(viewProductBreakdownSource)
  .digest("hex")
  .slice(0, 12);
const statusToneHash = createHash("sha256").update(statusToneSource).digest("hex").slice(0, 12);
const sectionPathHash = createHash("sha256").update(sectionPathSource).digest("hex").slice(0, 12);
const calculatorAccessHash = createHash("sha256")
  .update(calculatorAccessSource)
  .digest("hex")
  .slice(0, 12);
const presentationHash = createHash("sha256").update(presentationSource).digest("hex").slice(0, 12);
const domainScheduleHash = createHash("sha256").update(domainScheduleSource).digest("hex").slice(0, 12);
const domainRateSlotsHash = createHash("sha256").update(domainRateSlotsSource).digest("hex").slice(0, 12);
const domainProductionPrintsHash = createHash("sha256")
  .update(domainProductionPrintsSource)
  .digest("hex")
  .slice(0, 12);
const domainQuoteLinesHash = createHash("sha256")
  .update(domainQuoteLinesSource)
  .digest("hex")
  .slice(0, 12);
const domainColorwaysHash = createHash("sha256")
  .update(domainColorwaysSource)
  .digest("hex")
  .slice(0, 12);
const domainProductsHash = createHash("sha256")
  .update(domainProductsSource)
  .digest("hex")
  .slice(0, 12);
const domainStatusHash = createHash("sha256")
  .update(domainStatusSource)
  .digest("hex")
  .slice(0, 12);
const domainLineFieldsHash = createHash("sha256")
  .update(domainLineFieldsSource)
  .digest("hex")
  .slice(0, 12);
const domainInventoryHash = createHash("sha256")
  .update(domainInventorySource)
  .digest("hex")
  .slice(0, 12);
const domainAdsHash = createHash("sha256").update(domainAdsSource).digest("hex").slice(0, 12);
const syncHash = createHash("sha256").update(syncSource).digest("hex").slice(0, 12);
const viewRateSlotsHash = createHash("sha256").update(viewRateSlotsSource).digest("hex").slice(0, 12);
const viewOrdersHash = createHash("sha256").update(viewOrdersSource).digest("hex").slice(0, 12);
const customerSearchHash = createHash("sha256")
  .update(customerSearchSource)
  .digest("hex")
  .slice(0, 12);
const viewCustomersHash = createHash("sha256").update(viewCustomersSource).digest("hex").slice(0, 12);
const viewProductionHash = createHash("sha256").update(viewProductionSource).digest("hex").slice(0, 12);
const viewMaterialsHash = createHash("sha256").update(viewMaterialsSource).digest("hex").slice(0, 12);
const viewInventoryHash = createHash("sha256").update(viewInventorySource).digest("hex").slice(0, 12);
const overviewMetricsHash = createHash("sha256")
  .update(overviewMetricsSource)
  .digest("hex")
  .slice(0, 12);
const viewOverviewHash = createHash("sha256").update(viewOverviewSource).digest("hex").slice(0, 12);
const viewProductsHash = createHash("sha256").update(viewProductsSource).digest("hex").slice(0, 12);
const viewCalculatorHash = createHash("sha256").update(viewCalculatorSource).digest("hex").slice(0, 12);
const viewCalendarHash = createHash("sha256").update(viewCalendarSource).digest("hex").slice(0, 12);
const viewQuotationHash = createHash("sha256").update(viewQuotationSource).digest("hex").slice(0, 12);
const quoteRendererHash = createHash("sha256").update(quoteRendererSource).digest("hex").slice(0, 12);
const quotationSocialHash = createHash("sha256").update(quotationSocialSource).digest("hex").slice(0, 12);
const quotePrintHash = createHash("sha256").update(quotePrintSource).digest("hex").slice(0, 12);
const quoteModelHash = createHash("sha256").update(quoteModelSource).digest("hex").slice(0, 12);

if (!js.includes("/* %%MODULE_IMPORTS%% */")) {
  console.error("prebuild: shop script is missing /* %%MODULE_IMPORTS%% */");
  process.exit(1);
}

const imports =
  moduleImportBlock("/shop-model.mjs", modelHash, exportNames(modelSource)) +
  moduleImportBlock("/dom.mjs", domHash, exportNames(domSource)) +
  moduleImportBlock("/display-format.mjs", displayFormatHash, exportNames(displayFormatSource)) +
  moduleImportBlock(
    "/view-product-breakdown.mjs",
    viewProductBreakdownHash,
    exportNames(viewProductBreakdownSource),
  ) +
  moduleImportBlock("/status-tone.mjs", statusToneHash, exportNames(statusToneSource)) +
  moduleImportBlock(
    "/customer-search.mjs",
    customerSearchHash,
    exportNames(customerSearchSource),
  ) +
  moduleImportBlock("/section-path.mjs", sectionPathHash, exportNames(sectionPathSource)) +
  moduleImportBlock(
    "/calculator-access.mjs",
    calculatorAccessHash,
    exportNames(calculatorAccessSource),
  ) +
  moduleImportBlock("/presentation-state.mjs", presentationHash, exportNames(presentationSource)) +
  moduleImportBlock("/domain-schedule.mjs", domainScheduleHash, exportNames(domainScheduleSource)) +
  moduleImportBlock("/domain-rate-slots.mjs", domainRateSlotsHash, exportNames(domainRateSlotsSource)) +
  moduleImportBlock(
    "/domain-production-prints.mjs",
    domainProductionPrintsHash,
    exportNames(domainProductionPrintsSource),
  ) +
  moduleImportBlock(
    "/domain-quote-lines.mjs",
    domainQuoteLinesHash,
    exportNames(domainQuoteLinesSource),
  ) +
  moduleImportBlock(
    "/domain-colorways.mjs",
    domainColorwaysHash,
    exportNames(domainColorwaysSource),
  ) +
  moduleImportBlock(
    "/domain-products.mjs",
    domainProductsHash,
    exportNames(domainProductsSource),
  ) +
  moduleImportBlock(
    "/domain-status.mjs",
    domainStatusHash,
    exportNames(domainStatusSource),
  ) +
  moduleImportBlock(
    "/domain-line-fields.mjs",
    domainLineFieldsHash,
    exportNames(domainLineFieldsSource),
  ) +
  moduleImportBlock(
    "/domain-inventory.mjs",
    domainInventoryHash,
    exportNames(domainInventorySource),
  ) +
  moduleImportBlock("/domain-ads.mjs", domainAdsHash, exportNames(domainAdsSource)) +
  moduleImportBlock("/sync.mjs", syncHash, exportNames(syncSource)) +
  moduleImportBlock("/view-rate-slots.mjs", viewRateSlotsHash, exportNames(viewRateSlotsSource)) +
  moduleImportBlock("/view-orders.mjs", viewOrdersHash, exportNames(viewOrdersSource)) +
  moduleImportBlock("/view-customers.mjs", viewCustomersHash, exportNames(viewCustomersSource)) +
  moduleImportBlock("/view-production.mjs", viewProductionHash, exportNames(viewProductionSource)) +
  moduleImportBlock("/view-materials.mjs", viewMaterialsHash, exportNames(viewMaterialsSource)) +
  moduleImportBlock("/view-inventory.mjs", viewInventoryHash, exportNames(viewInventorySource)) +
  moduleImportBlock(
    "/overview-metrics.mjs",
    overviewMetricsHash,
    exportNames(overviewMetricsSource),
  ) +
  moduleImportBlock("/view-overview.mjs", viewOverviewHash, exportNames(viewOverviewSource)) +
  moduleImportBlock("/view-products.mjs", viewProductsHash, exportNames(viewProductsSource)) +
  moduleImportBlock("/view-calculator.mjs", viewCalculatorHash, exportNames(viewCalculatorSource)) +
  moduleImportBlock("/view-calendar.mjs", viewCalendarHash, exportNames(viewCalendarSource)) +
  moduleImportBlock("/view-quotation.mjs", viewQuotationHash, exportNames(viewQuotationSource)) +
  moduleImportBlock("/quote-renderer.mjs", quoteRendererHash, exportNames(quoteRendererSource)) +
  moduleImportBlock(
    "/quotation-social.mjs",
    quotationSocialHash,
    exportNames(quotationSocialSource),
  ) +
  moduleImportBlock("/quote-print.mjs", quotePrintHash, exportNames(quotePrintSource)) +
  moduleImportBlock("/quote-model.mjs", quoteModelHash, exportNames(quoteModelSource));

const clientJs = js.replace("/* %%MODULE_IMPORTS%% */", imports);
const version = createHash("sha256").update(clientJs).digest("hex").slice(0, 12);

/* A killed build leaves temp files behind; they are outside the served tree, and
   this clears them so they cannot accumulate or be mistaken for output. */
await rm(TEMP_DIR, { recursive: true, force: true });
await mkdir(TEMP_DIR, { recursive: true });
await mkdir("app/generated", { recursive: true });
await mkdir("public", { recursive: true });
await copyAtomic("assets/images/logo.png", "public/logo.png");
await writeAtomic("public/shop-model.mjs", modelSource);
await writeAtomic("public/dom.mjs", domSource);
const displayFormatPublic = displayFormatSource.replace(
  /from\s+["']\.\/dom\.mjs["']/,
  `from ${JSON.stringify("./dom.mjs?v=" + domHash)}`,
);
if (!displayFormatPublic.includes("dom.mjs?v=")) {
  console.error("prebuild: display-format.mjs must import ./dom.mjs");
  process.exit(1);
}
await writeAtomic("public/display-format.mjs", displayFormatPublic);
const viewProductBreakdownPublic = viewProductBreakdownSource.replace(
  /from\s+["']\.\/display-format\.mjs["']/,
  `from ${JSON.stringify("./display-format.mjs?v=" + displayFormatHash)}`,
);
if (!viewProductBreakdownPublic.includes("display-format.mjs?v=")) {
  console.error("prebuild: view-product-breakdown.mjs must import ./display-format.mjs");
  process.exit(1);
}
await writeAtomic("public/view-product-breakdown.mjs", viewProductBreakdownPublic);
await writeAtomic("public/status-tone.mjs", statusToneSource);
await writeAtomic("public/section-path.mjs", sectionPathSource);
await writeAtomic("public/calculator-access.mjs", calculatorAccessSource);
function rewriteShopModelImport(source, label) {
  const next = source.replace(
    /from\s+["']\.\/shop-model\.mjs["']/,
    `from ${JSON.stringify("./shop-model.mjs?v=" + modelHash)}`,
  );
  if (next === source) {
    console.error(`prebuild: ${label} must import ./shop-model.mjs`);
    process.exit(1);
  }
  return next;
}
const presentationPublic = rewriteShopModelImport(presentationSource, "presentation-state.mjs");
await writeAtomic("public/presentation-state.mjs", presentationPublic);
await writeAtomic(
  "public/domain-schedule.mjs",
  rewriteShopModelImport(domainScheduleSource, "domain-schedule.mjs"),
);
await writeAtomic(
  "public/domain-rate-slots.mjs",
  rewriteShopModelImport(domainRateSlotsSource, "domain-rate-slots.mjs"),
);
const domainProductionPrintsPublic = rewriteShopModelImport(
  domainProductionPrintsSource,
  "domain-production-prints.mjs",
)
  .replace(
    /from\s+["']\.\/domain-schedule\.mjs["']/,
    `from ${JSON.stringify("./domain-schedule.mjs?v=" + domainScheduleHash)}`,
  )
  .replace(
    /from\s+["']\.\/domain-status\.mjs["']/,
    `from ${JSON.stringify("./domain-status.mjs?v=" + domainStatusHash)}`,
  )
  .replace(
    /from\s+["']\.\/domain-inventory\.mjs["']/,
    `from ${JSON.stringify("./domain-inventory.mjs?v=" + domainInventoryHash)}`,
  );
if (!domainProductionPrintsPublic.includes("domain-inventory.mjs?v=")) {
  console.error("prebuild: domain-production-prints.mjs must import ./domain-inventory.mjs");
  process.exit(1);
}
if (!domainProductionPrintsPublic.includes("domain-schedule.mjs?v=")) {
  console.error("prebuild: domain-production-prints.mjs must import ./domain-schedule.mjs");
  process.exit(1);
}
if (!domainProductionPrintsPublic.includes("domain-status.mjs?v=")) {
  console.error("prebuild: domain-production-prints.mjs must import ./domain-status.mjs");
  process.exit(1);
}
await writeAtomic("public/domain-production-prints.mjs", domainProductionPrintsPublic);
/* No shop-model import: client precomputes catalog fields. */
await writeAtomic("public/domain-quote-lines.mjs", domainQuoteLinesSource);
await writeAtomic(
  "public/domain-colorways.mjs",
  rewriteShopModelImport(domainColorwaysSource, "domain-colorways.mjs"),
);
/* No shop-model import: catalog list mutators are self-contained. */
await writeAtomic("public/domain-products.mjs", domainProductsSource);
/* No shop-model import either: the term rule is self-contained, and it is served
   because the directory's view imports it — the Buyer card's picker is the other
   reader, and one rule for both screens is the point. */
await writeAtomic("public/customer-search.mjs", customerSearchSource);
await writeAtomic(
  "public/domain-status.mjs",
  rewriteShopModelImport(domainStatusSource, "domain-status.mjs"),
);
const domainLineFieldsPublic = rewriteShopModelImport(
  domainLineFieldsSource,
  "domain-line-fields.mjs",
).replace(
  /from\s+["']\.\/domain-colorways\.mjs["']/,
  `from ${JSON.stringify("./domain-colorways.mjs?v=" + domainColorwaysHash)}`,
);
if (!domainLineFieldsPublic.includes("domain-colorways.mjs?v=")) {
  console.error("prebuild: domain-line-fields.mjs must import ./domain-colorways.mjs");
  process.exit(1);
}
await writeAtomic("public/domain-line-fields.mjs", domainLineFieldsPublic);
await writeAtomic(
  "public/domain-inventory.mjs",
  rewriteShopModelImport(domainInventorySource, "domain-inventory.mjs"),
);
await writeAtomic("public/domain-ads.mjs", domainAdsSource);
const syncPublic = rewriteShopModelImport(syncSource, "sync.mjs").replace(
  /from\s+["']\.\/dom\.mjs["']/,
  `from ${JSON.stringify("./dom.mjs?v=" + domHash)}`,
);
if (!syncPublic.includes("dom.mjs?v=")) {
  console.error("prebuild: sync.mjs must import ./dom.mjs");
  process.exit(1);
}
await writeAtomic("public/sync.mjs", syncPublic);
const viewRateSlotsPublic = rewriteShopModelImport(viewRateSlotsSource, "view-rate-slots.mjs").replace(
  /from\s+["']\.\/dom\.mjs["']/,
  `from ${JSON.stringify("./dom.mjs?v=" + domHash)}`,
);
if (!viewRateSlotsPublic.includes("shop-model.mjs?v=")) {
  console.error("prebuild: view-rate-slots.mjs must import ./shop-model.mjs");
  process.exit(1);
}
if (!viewRateSlotsPublic.includes("dom.mjs?v=")) {
  console.error("prebuild: view-rate-slots.mjs must import ./dom.mjs");
  process.exit(1);
}
await writeAtomic("public/view-rate-slots.mjs", viewRateSlotsPublic);
const viewOrdersPublic = rewriteShopModelImport(viewOrdersSource, "view-orders.mjs")
  .replace(
    /from\s+["']\.\/dom\.mjs["']/,
    `from ${JSON.stringify("./dom.mjs?v=" + domHash)}`,
  )
  .replace(
    /from\s+["']\.\/presentation-state\.mjs["']/,
    `from ${
      JSON.stringify("./presentation-state.mjs?v=" + presentationHash)
    }`,
  )
  .replace(
    /from\s+["']\.\/quotation-social\.mjs["']/,
    `from ${JSON.stringify("./quotation-social.mjs?v=" + quotationSocialHash)}`,
  )
  .replace(
    /from\s+["']\.\/status-tone\.mjs["']/,
    `from ${JSON.stringify("./status-tone.mjs?v=" + statusToneHash)}`,
  );
if (!viewOrdersPublic.includes("status-tone.mjs?v=")) {
  console.error("prebuild: view-orders.mjs must import ./status-tone.mjs");
  process.exit(1);
}
if (!viewOrdersPublic.includes("shop-model.mjs?v=")) {
  console.error("prebuild: view-orders.mjs must import ./shop-model.mjs");
  process.exit(1);
}
if (!viewOrdersPublic.includes("dom.mjs?v=")) {
  console.error("prebuild: view-orders.mjs must import ./dom.mjs");
  process.exit(1);
}
if (!viewOrdersPublic.includes("presentation-state.mjs?v=")) {
  console.error("prebuild: view-orders.mjs must import ./presentation-state.mjs");
  process.exit(1);
}
if (!viewOrdersPublic.includes("quotation-social.mjs?v=")) {
  console.error("prebuild: view-orders.mjs must import ./quotation-social.mjs");
  process.exit(1);
}
await writeAtomic("public/view-orders.mjs", viewOrdersPublic);
const viewCustomersPublic = rewriteShopModelImport(viewCustomersSource, "view-customers.mjs")
  .replace(
    /from\s+["']\.\/dom\.mjs["']/,
    `from ${
      JSON.stringify("./dom.mjs?v=" + domHash)
    }`,
  )
  .replace(
    /from\s+["']\.\/customer-search\.mjs["']/,
    `from ${
      JSON.stringify("./customer-search.mjs?v=" + customerSearchHash)
    }`,
  );
if (!viewCustomersPublic.includes("customer-search.mjs?v=")) {
  console.error("prebuild: view-customers.mjs must import ./customer-search.mjs");
  process.exit(1);
}
if (!viewCustomersPublic.includes("shop-model.mjs?v=")) {
  console.error("prebuild: view-customers.mjs must import ./shop-model.mjs");
  process.exit(1);
}
if (!viewCustomersPublic.includes("dom.mjs?v=")) {
  console.error("prebuild: view-customers.mjs must import ./dom.mjs");
  process.exit(1);
}
await writeAtomic("public/view-customers.mjs", viewCustomersPublic);
const viewProductionPublic = rewriteShopModelImport(viewProductionSource, "view-production.mjs")
  .replace(
    /from\s+["']\.\/dom\.mjs["']/,
    `from ${JSON.stringify("./dom.mjs?v=" + domHash)}`,
  )
  .replace(
    /from\s+["']\.\/presentation-state\.mjs["']/,
    `from ${
      JSON.stringify("./presentation-state.mjs?v=" + presentationHash)
    }`,
  )
  .replace(
    /from\s+["']\.\/display-format\.mjs["']/,
    `from ${JSON.stringify("./display-format.mjs?v=" + displayFormatHash)}`,
  )
  .replace(
    /from\s+["']\.\/status-tone\.mjs["']/,
    `from ${JSON.stringify("./status-tone.mjs?v=" + statusToneHash)}`,
  );
if (!viewProductionPublic.includes("shop-model.mjs?v=")) {
  console.error("prebuild: view-production.mjs must import ./shop-model.mjs");
  process.exit(1);
}
if (!viewProductionPublic.includes("display-format.mjs?v=")) {
  console.error("prebuild: view-production.mjs must import ./display-format.mjs");
  process.exit(1);
}
if (!viewProductionPublic.includes("status-tone.mjs?v=")) {
  console.error("prebuild: view-production.mjs must import ./status-tone.mjs");
  process.exit(1);
}
if (!viewProductionPublic.includes("dom.mjs?v=")) {
  console.error("prebuild: view-production.mjs must import ./dom.mjs");
  process.exit(1);
}
if (!viewProductionPublic.includes("presentation-state.mjs?v=")) {
  console.error("prebuild: view-production.mjs must import ./presentation-state.mjs");
  process.exit(1);
}
await writeAtomic("public/view-production.mjs", viewProductionPublic);
const viewMaterialsPublic = rewriteShopModelImport(viewMaterialsSource, "view-materials.mjs")
  .replace(
    /from\s+["']\.\/dom\.mjs["']/,
    `from ${JSON.stringify("./dom.mjs?v=" + domHash)}`,
  )
  .replace(
    /from\s+["']\.\/presentation-state\.mjs["']/,
    `from ${
      JSON.stringify("./presentation-state.mjs?v=" + presentationHash)
    }`,
  );
if (!viewMaterialsPublic.includes("shop-model.mjs?v=")) {
  console.error("prebuild: view-materials.mjs must import ./shop-model.mjs");
  process.exit(1);
}
if (!viewMaterialsPublic.includes("dom.mjs?v=")) {
  console.error("prebuild: view-materials.mjs must import ./dom.mjs");
  process.exit(1);
}
if (!viewMaterialsPublic.includes("presentation-state.mjs?v=")) {
  console.error("prebuild: view-materials.mjs must import ./presentation-state.mjs");
  process.exit(1);
}
await writeAtomic("public/view-materials.mjs", viewMaterialsPublic);
const viewInventoryPublic = rewriteShopModelImport(viewInventorySource, "view-inventory.mjs").replace(
  /from\s+["']\.\/domain-inventory\.mjs["']/,
  `from ${JSON.stringify("./domain-inventory.mjs?v=" + domainInventoryHash)}`,
);
if (!viewInventoryPublic.includes("shop-model.mjs?v=")) {
  console.error("prebuild: view-inventory.mjs must import ./shop-model.mjs");
  process.exit(1);
}
if (!viewInventoryPublic.includes("domain-inventory.mjs?v=")) {
  console.error("prebuild: view-inventory.mjs must import ./domain-inventory.mjs");
  process.exit(1);
}
await writeAtomic("public/view-inventory.mjs", viewInventoryPublic);
/* The Overview's numbers. Every sibling import is versioned, because the client
   loads these files by name and a stale one would answer with old figures. */
const overviewMetricsPublic = rewriteShopModelImport(overviewMetricsSource, "overview-metrics.mjs")
  .replace(
    /from\s+["']\.\/domain-ads\.mjs["']/,
    `from ${JSON.stringify("./domain-ads.mjs?v=" + domainAdsHash)}`,
  )
  .replace(
    /from\s+["']\.\/domain-inventory\.mjs["']/,
    `from ${JSON.stringify("./domain-inventory.mjs?v=" + domainInventoryHash)}`,
  )
  .replace(
    /from\s+["']\.\/view-production\.mjs["']/,
    `from ${JSON.stringify("./view-production.mjs?v=" + viewProductionHash)}`,
  );
for (const marker of ["shop-model.mjs?v=", "domain-ads.mjs?v=", "domain-inventory.mjs?v=", "view-production.mjs?v="]) {
  if (!overviewMetricsPublic.includes(marker)) {
    console.error("prebuild: overview-metrics.mjs must import ./" + marker.slice(0, -3));
    process.exit(1);
  }
}
await writeAtomic("public/overview-metrics.mjs", overviewMetricsPublic);
const viewOverviewPublic = rewriteShopModelImport(viewOverviewSource, "view-overview.mjs")
  .replace(
    /from\s+["']\.\/dom\.mjs["']/,
    `from ${JSON.stringify("./dom.mjs?v=" + domHash)}`,
  )
  .replace(
    /from\s+["']\.\/display-format\.mjs["']/,
    `from ${JSON.stringify("./display-format.mjs?v=" + displayFormatHash)}`,
  )
  .replace(
    /from\s+["']\.\/overview-metrics\.mjs["']/,
    `from ${JSON.stringify("./overview-metrics.mjs?v=" + overviewMetricsHash)}`,
  );
for (const marker of ["shop-model.mjs?v=", "dom.mjs?v=", "display-format.mjs?v=", "overview-metrics.mjs?v="]) {
  if (!viewOverviewPublic.includes(marker)) {
    console.error("prebuild: view-overview.mjs must import ./" + marker.slice(0, -3));
    process.exit(1);
  }
}
await writeAtomic("public/view-overview.mjs", viewOverviewPublic);
const viewProductsPublic = rewriteShopModelImport(viewProductsSource, "view-products.mjs")
  .replace(
    /from\s+["']\.\/dom\.mjs["']/,
    `from ${JSON.stringify("./dom.mjs?v=" + domHash)}`,
  )
  .replace(
    /from\s+["']\.\/presentation-state\.mjs["']/,
    `from ${JSON.stringify("./presentation-state.mjs?v=" + presentationHash)}`,
  )
  .replace(
    /from\s+["']\.\/domain-products\.mjs["']/,
    `from ${JSON.stringify("./domain-products.mjs?v=" + domainProductsHash)}`,
  )
  .replace(
    /from\s+["']\.\/display-format\.mjs["']/,
    `from ${JSON.stringify("./display-format.mjs?v=" + displayFormatHash)}`,
  )
  .replace(
    /from\s+["']\.\/view-product-breakdown\.mjs["']/,
    `from ${JSON.stringify("./view-product-breakdown.mjs?v=" + viewProductBreakdownHash)}`,
  );
if (!viewProductsPublic.includes("display-format.mjs?v=")) {
  console.error("prebuild: view-products.mjs must import ./display-format.mjs");
  process.exit(1);
}
if (!viewProductsPublic.includes("view-product-breakdown.mjs?v=")) {
  console.error("prebuild: view-products.mjs must import ./view-product-breakdown.mjs");
  process.exit(1);
}
if (!viewProductsPublic.includes("shop-model.mjs?v=")) {
  console.error("prebuild: view-products.mjs must import ./shop-model.mjs");
  process.exit(1);
}
if (!viewProductsPublic.includes("dom.mjs?v=")) {
  console.error("prebuild: view-products.mjs must import ./dom.mjs");
  process.exit(1);
}
if (!viewProductsPublic.includes("presentation-state.mjs?v=")) {
  console.error("prebuild: view-products.mjs must import ./presentation-state.mjs");
  process.exit(1);
}
if (!viewProductsPublic.includes("domain-products.mjs?v=")) {
  console.error("prebuild: view-products.mjs must import ./domain-products.mjs");
  process.exit(1);
}
await writeAtomic("public/view-products.mjs", viewProductsPublic);
const viewCalculatorPublic = rewriteShopModelImport(viewCalculatorSource, "view-calculator.mjs")
  .replace(
    /from\s+["']\.\/dom\.mjs["']/,
    `from ${JSON.stringify("./dom.mjs?v=" + domHash)}`,
  )
  .replace(
    /from\s+["']\.\/domain-ads\.mjs["']/,
    `from ${JSON.stringify("./domain-ads.mjs?v=" + domainAdsHash)}`,
  );
if (!viewCalculatorPublic.includes("shop-model.mjs?v=")) {
  console.error("prebuild: view-calculator.mjs must import ./shop-model.mjs");
  process.exit(1);
}
if (!viewCalculatorPublic.includes("dom.mjs?v=")) {
  console.error("prebuild: view-calculator.mjs must import ./dom.mjs");
  process.exit(1);
}
if (!viewCalculatorPublic.includes("domain-ads.mjs?v=")) {
  console.error("prebuild: view-calculator.mjs must import ./domain-ads.mjs");
  process.exit(1);
}
await writeAtomic("public/view-calculator.mjs", viewCalculatorPublic);
const viewCalendarPublic = rewriteShopModelImport(viewCalendarSource, "view-calendar.mjs").replace(
  /from\s+["']\.\/dom\.mjs["']/,
  `from ${JSON.stringify("./dom.mjs?v=" + domHash)}`,
);
if (!viewCalendarPublic.includes("shop-model.mjs?v=")) {
  console.error("prebuild: view-calendar.mjs must import ./shop-model.mjs");
  process.exit(1);
}
if (!viewCalendarPublic.includes("dom.mjs?v=")) {
  console.error("prebuild: view-calendar.mjs must import ./dom.mjs");
  process.exit(1);
}
await writeAtomic("public/view-calendar.mjs", viewCalendarPublic);
const viewQuotationPublic = rewriteShopModelImport(viewQuotationSource, "view-quotation.mjs")
  .replace(
    /from\s+["']\.\/dom\.mjs["']/,
    `from ${JSON.stringify("./dom.mjs?v=" + domHash)}`,
  )
  .replace(
    /from\s+["']\.\/quotation-social\.mjs["']/,
    `from ${JSON.stringify("./quotation-social.mjs?v=" + quotationSocialHash)}`,
  );
if (!viewQuotationPublic.includes("shop-model.mjs?v=")) {
  console.error("prebuild: view-quotation.mjs must import ./shop-model.mjs");
  process.exit(1);
}
if (!viewQuotationPublic.includes("dom.mjs?v=")) {
  console.error("prebuild: view-quotation.mjs must import ./dom.mjs");
  process.exit(1);
}
if (!viewQuotationPublic.includes("quotation-social.mjs?v=")) {
  console.error("prebuild: view-quotation.mjs must import ./quotation-social.mjs");
  process.exit(1);
}
await writeAtomic("public/view-quotation.mjs", viewQuotationPublic);
const quoteRendererPublic = rewriteShopModelImport(quoteRendererSource, "quote-renderer.mjs")
  .replace(
    /from\s+["']\.\/dom\.mjs["']/,
    `from ${JSON.stringify("./dom.mjs?v=" + domHash)}`,
  )
  .replace(
    /from\s+["']\.\/domain-colorways\.mjs["']/,
    `from ${JSON.stringify("./domain-colorways.mjs?v=" + domainColorwaysHash)}`,
  )
  .replace(
    /from\s+["']\.\/display-format\.mjs["']/,
    `from ${JSON.stringify("./display-format.mjs?v=" + displayFormatHash)}`,
  );
if (!quoteRendererPublic.includes("display-format.mjs?v=")) {
  console.error("prebuild: quote-renderer.mjs must import ./display-format.mjs");
  process.exit(1);
}
if (!quoteRendererPublic.includes("shop-model.mjs?v=")) {
  console.error("prebuild: quote-renderer.mjs must import ./shop-model.mjs");
  process.exit(1);
}
if (!quoteRendererPublic.includes("dom.mjs?v=")) {
  console.error("prebuild: quote-renderer.mjs must import ./dom.mjs");
  process.exit(1);
}
if (!quoteRendererPublic.includes("domain-colorways.mjs?v=")) {
  console.error("prebuild: quote-renderer.mjs must import ./domain-colorways.mjs");
  process.exit(1);
}
await writeAtomic("public/quote-renderer.mjs", quoteRendererPublic);
const quotationSocialPublic = quotationSocialSource.replace(
  /from\s+["']\.\/dom\.mjs["']/,
  `from ${JSON.stringify("./dom.mjs?v=" + domHash)}`,
);
if (!quotationSocialPublic.includes("dom.mjs?v=")) {
  console.error("prebuild: quotation-social.mjs must import ./dom.mjs");
  process.exit(1);
}
await writeAtomic("public/quotation-social.mjs", quotationSocialPublic);
/* quote-print has no sibling imports; serve the source as-is. */
await writeAtomic("public/quote-print.mjs", quotePrintSource);
const quoteModelPublic = rewriteShopModelImport(quoteModelSource, "quote-model.mjs")
  .replace(
    /from\s+["']\.\/dom\.mjs["']/,
    `from ${JSON.stringify("./dom.mjs?v=" + domHash)}`,
  )
  .replace(
    /from\s+["']\.\/domain-production-prints\.mjs["']/,
    `from ${JSON.stringify("./domain-production-prints.mjs?v=" + domainProductionPrintsHash)}`,
  )
  .replace(
    /from\s+["']\.\/quotation-social\.mjs["']/,
    `from ${JSON.stringify("./quotation-social.mjs?v=" + quotationSocialHash)}`,
  )
  .replace(
    /from\s+["']\.\/quote-print\.mjs["']/,
    `from ${JSON.stringify("./quote-print.mjs?v=" + quotePrintHash)}`,
  )
  .replace(
    /from\s+["']\.\/presentation-state\.mjs["']/,
    `from ${JSON.stringify("./presentation-state.mjs?v=" + presentationHash)}`,
  );
if (!quoteModelPublic.includes("dom.mjs?v=")) {
  console.error("prebuild: quote-model.mjs must import ./dom.mjs");
  process.exit(1);
}
if (!quoteModelPublic.includes("domain-production-prints.mjs?v=")) {
  console.error("prebuild: quote-model.mjs must import ./domain-production-prints.mjs");
  process.exit(1);
}
if (!quoteModelPublic.includes("quotation-social.mjs?v=")) {
  console.error("prebuild: quote-model.mjs must import ./quotation-social.mjs");
  process.exit(1);
}
if (!quoteModelPublic.includes("quote-print.mjs?v=")) {
  console.error("prebuild: quote-model.mjs must import ./quote-print.mjs");
  process.exit(1);
}
if (!quoteModelPublic.includes("presentation-state.mjs?v=")) {
  console.error("prebuild: quote-model.mjs must import ./presentation-state.mjs");
  process.exit(1);
}
await writeAtomic("public/quote-model.mjs", quoteModelPublic);
await writeAtomic("app/globals.css", css);
await writeAtomic("public/kmlabs.js", clientJs);
await writeAtomic(
  "app/generated/markup.ts",
  "// Generated from webapp/index.html by scripts/prebuild.mjs. Do not edit.\n" +
    `export const appMarkup = ${JSON.stringify(body)};\n` +
    `export const clientSrc = ${JSON.stringify(`/kmlabs.js?v=${version}`)};\n`,
);
console.log("prebuild: ok");
}

/* Run as a script: build the working tree. Run as an import, by a caller that
   wants the same build somewhere else, nothing happens until it asks. Comparing
   the entry point against this file is what tells the two apart, and it keeps
   `npm run prebuild` and `node scripts/prebuild.mjs` working unchanged. */
if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  assertDeployConfigured();
  await buildApp();
}
