import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { bookMismatch, resolveSeed, SEED_ENV, SEED_FIXTURE } from "../e2e/seed.mjs";

/* The e2e suite drives a real browser against a real server, so the one thing
   that must never be wrong is *which* server. `AGENTS.md` is explicit: never test
   against the live shop, because `app_state` is one JSONB row with no history and a
   bad write cannot be undone.

   These read the config rather than starting it: the property being checked is
   "this suite cannot point at the live database", and that is decided entirely by
   the command the config spawns. */

const config = await readFile("playwright.config.mjs", "utf8");

/* Strip comments before scanning. A guard that reads prose as well as code would
   fail on the comment explaining *why* the environment is not read — and the
   tempting fix for that is to delete the explanation, which is the opposite of
   what is wanted. */
function withoutComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const code = withoutComments(config);

test("the e2e server is its own copy on its own port", async () => {
  /* A separate directory is what makes a separate .env.local possible, and an
     empty POSTGRES_URL is what makes lib/db.ts open PGlite instead of Postgres.
     The same script a person runs by hand is used on purpose, so the test server
     cannot drift from the thing it stands in for. */
  assert.match(code, /scripts\/pglite-dev\.mjs/, "it starts the copy server, not `next dev`");
  assert.match(code, /--dir\s+\$\{COPY_DIR\}|--dir/, "it uses its own directory");
  assert.match(code, /\.pglite-e2e/, "the directory is the e2e copy, not .pglite-dev");

  /* A port of its own, so a copy someone is already using is not disturbed and
     the suite cannot attach to the wrong server. */
  assert.match(code, /KMLABS_E2E_PORT|3998/);
  /* Concurrent sessions each need a directory of their own, not just a port. */
  assert.match(code, /KMLABS_E2E_DIR/, "the copy directory is overridable per run");
  assert.doesNotMatch(code, /--port\s+3999/, "3999 is the port a person uses by hand");
});

test("the e2e config never names the live database", async () => {
  assert.doesNotMatch(code, /POSTGRES_URL/, "the copy sets that itself; naming it here is how a leak starts");
  assert.doesNotMatch(code, /\.env\.local/, "reading the real environment is the failure this guards");
  assert.doesNotMatch(code, /supabase/i, "no hosted database anywhere near the tests");
});

test("the renderer is the shop's own Chrome, not a downloaded one", async () => {
  /* Two reasons, both worth a test so it is not "optimised" away later: measuring a
     different build's font metrics answers a question nobody asked, and it avoids a
     ~300 MB download on every machine. */
  assert.match(code, /channel:\s*"chrome"/);
});

/* The seed order is the difference between "ran against the fixture" and "ran
   against the copy someone happened to have". Pinned by calling the resolver with a stubbed disk
   rather than by grepping the config, so a reorder fails here instead of in a
   green run that tested nothing. */
test("the e2e seed order is env, then the committed fixture, never the shipped copy", async () => {
  const at = (...present) => (file) => present.includes(file);
  const COPY = "test-data/shop-copy.json";

  assert.equal(resolveSeed({ [SEED_ENV]: "elsewhere.json" }, at()), "elsewhere.json");
  /* A named file wins even when it is absent: the server then says "seed file
     not found" instead of quietly seeding a different shop. */
  assert.equal(resolveSeed({ [SEED_ENV]: "typo.json" }, at(COPY, SEED_FIXTURE)), "typo.json");
  assert.equal(resolveSeed({}, at(SEED_FIXTURE)), SEED_FIXTURE);
  /* A bare run must not read the real book's copy: that is how a run rendered
     real products with test numbers. */
  assert.equal(resolveSeed({}, at(COPY)), "", "the shipped copy is never chosen on its own");
  assert.equal(resolveSeed({}, at(COPY, SEED_FIXTURE)), SEED_FIXTURE);
  assert.equal(resolveSeed({}, at()), "", "nothing to seed from is an empty shop, not an error here");
});

/* The copy seeds from `test-data/shop-copy.json` whenever that file exists, so a
   run must not start from an earlier run's book. The wrapper clears that file
   before the server starts; `pglite-dev --seed` then writes the run's seed back
   before Next boots, so only one thing writes it and it is the one the config
   resolved. */
test("the wrapper clears the copy's seed file and leaves the writing to pglite-dev", async () => {
  const wrapper = await readFile("scripts/e2e.mjs", "utf8");

  /* One writer: the wrapper clears the copy's file, and `pglite-dev --seed`
     writes the run's seed into it. A second writer could name another book. */
  const cleared = wrapper.indexOf('rmSync(path.join(ROOT, COPY_DIR, "test-data", "shop-copy.json")');
  assert.ok(cleared > -1, "the wrapper clears the copy's seed file");
  assert.ok(wrapper.indexOf("spawn(command[0]") > cleared, "before the server starts");
  assert.doesNotMatch(wrapper, /copyFileSync/, "the wrapper does not write a seed of its own");
  assert.match(
    wrapper,
    /const COPY_DIR = process\.env\.KMLABS_E2E_DIR \|\| "\.pglite-e2e"/,
    "the seed file is cleared from the copy this run starts",
  );
  /* One resolver for both sides: the config picks the book and the wrapper
     passes that name on, so the two cannot name different shops. */
  assert.match(
    wrapper,
    /KMLABS_E2E_SEED: quotationJob \? SEED_FIXTURE : resolveSeed\(\)/,
    "the wrapper takes its seed from the shared resolver, not from the env by hand",
  );
  assert.doesNotMatch(wrapper, /process\.env\.KMLABS_E2E_SEED/, "no second copy of the seed rule");
  assert.match(
    wrapper,
    /const RESULTS_DIR = process\.env\.KMLABS_E2E_RESULTS \|\|/,
    "a run on its own copy keeps its own results directory",
  );
  assert.match(code, /outputDir: process\.env\.KMLABS_E2E_RESULTS/, "Playwright writes where the wrapper clears");
});

/* The guard must compare the book, not just its product names: a copy with the
   same parts and different orders renders every figure from the wrong shop, and
   the old name-only check passed it. These call the guard's own comparison. */
test("the seed guard compares the whole book, not only its product names", async () => {
  const seed = JSON.parse(await readFile(SEED_FIXTURE, "utf8")).payload;
  assert.equal(bookMismatch(seed, structuredClone(seed)), "", "a served copy of the fixture matches");

  const sameProducts = structuredClone(seed);
  sameProducts.quotes[0].buyer = "Someone Else";
  assert.equal(
    bookMismatch(seed, sameProducts),
    'quotes[0].buyer: served "Someone Else", expected "E2E Delivered Buyer"',
    "same products, one different quote is still a different book, and the line names the field",
  );

  const missingOrder = structuredClone(seed);
  missingOrder.quotes.pop();
  assert.match(bookMismatch(seed, missingOrder), /^quotes\.length: served \d+, expected \d+$/);

  const noBook = bookMismatch(seed, {});
  assert.match(noBook, /^version: served nothing/, "an unseeded server is a mismatch, not a pass");
});

test("the config takes its seed from that one resolver", async () => {
  assert.match(code, /resolveSeed\(\)/, "playwright.config.mjs resolves the seed itself");
  assert.doesNotMatch(
    code,
    /"test-data\/shop-copy\.json"/,
    "a second hardcoded copy path would drift from the one resolver",
  );
});

/* A section that is not warmed pays its Next compile inside the first test that
   opens it. That is how the e2e job once reached its 20-minute cap with no report,
   and why `globalTimeout` exists. Invoices was added to the sidebar and the CI job
   without being warmed; this keeps the next section from repeating it. */
test("every shop section is warmed before the first test", async () => {
  const { SHOP_SECTIONS } = await import("../lib/section-path.mjs");
  const setup = await readFile("e2e/global-setup.mjs", "utf8");
  const list = setup.match(/const SECTIONS = \[([\s\S]*?)\];/);
  assert.ok(list, "global-setup still lists its sections in a form this check reads");
  const warmed = new Set([...list[1].matchAll(/"([\w-]+)"/g)].map((m) => m[1]));
  const missing = [...SHOP_SECTIONS].filter((id) => !warmed.has(id));

  assert.deepEqual(
    missing,
    [],
    "these sections are not warmed, so the first test to open one pays its compile:\n"
      + missing.map((id) => `  /${id}`).join("\n")
      + "\nAdd each to SECTIONS in e2e/global-setup.mjs.",
  );
  assert.ok(warmed.size > 0, "the warm-up list is not empty");
});

test("the committed fixture has something to quote from", async () => {
  const seed = JSON.parse(await readFile(SEED_FIXTURE, "utf8"));
  assert.ok(seed.payload.products.length > 0, "every spec quotes products[0]");
  assert.ok(seed.payload.rateSets.length > 0, "a new draft costs at the newest rate slot");
  /* The delivered-order lock specs find their record through `KM.orders.records()`
     and skip when there is none, so removing this order would turn four assertions
     into four skips that still exit 0. */
  const delivered = seed.payload.quotes.find((q) => q && q.deliveryStatus === "Delivered" && q.id);
  assert.ok(delivered, "the delivered-order lock specs need one delivered record");
  /* A quote records what it cost when it is first saved and keeps that figure,
     so a completed record whose line carries no capture is live-costing work
     that was finished months ago, and nothing exercises the captured path. */
  assert.ok(
    delivered.lines.some((l) => l && l.costSnapshot && l.costSnapshot.productId === l.productId),
    "the delivered line records the cost it was saved at",
  );
});

