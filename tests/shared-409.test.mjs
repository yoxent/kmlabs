/* The 409 retry and the six shared keys.

   A save sends its whole copy of `categories`, `texts` (print presets),
   `rateSets`, `customerNames`, `customerAliases` and `adWeeks`. The retry used to
   adopt the reply and re-send it, so an entry this page added after its last pull
   was dropped: the category, preset or rate set vanished from the screen and was
   never stored. Now the retry uses the rule products already follow — an entry
   this page changed since its pull goes back, an entry it never touched stays the
   reply's, and an entry it removed stays removed.

   `createSync` is driven with a stubbed `fetch`, like `inventory-409.test.mjs`: the
   first write is refused, the re-read returns the other device's state, and the
   body of the retried write is what the server would merge. One pin per key. */

import test from "node:test";
import assert from "node:assert/strict";
import { createSync } from "../lib/sync.mjs";

const noop = () => {};

function makeSync(initial) {
  let state = initial;
  const deps = {
    getState: () => state,
    setState: (next) => {
      state = next;
    },
    writeStored: noop,
    orderFormBase: {},
    storage: { getItem: () => null, setItem: noop, removeItem: noop },
    rateIsDirty: () => false,
    openSlot: () => null,
    rateSetsList: () => [],
    getDeletedRateSetIds: () => [],
    normalizeState: (raw) => ({ state: JSON.parse(JSON.stringify(raw)), replaced: false }),
    normalizeQuote: (q) => q,
    tabExists: () => true,
    rehomeTestQuoteNumbers: () => false,
    rememberMissingProduction: noop,
    syncInputs: noop,
    syncFilamentLibrary: noop,
    syncPrinterLibrary: noop,
    syncRateBar: noop,
    renderTabBar: noop,
    applyTab: noop,
    writeSectionPath: noop,
    renderQuote: noop,
    renderOrders: noop,
    render: noop,
    toast: noop,
    gateError: noop,
    gateShow: noop,
    refreshStop: noop,
    findRecord: () => null,
    ensureCurrentQuote: () => state.current,
    quoteDisplayNumber: () => "",
    setQuoteNumberDisplay: noop,
    qEls: {},
  };
  return { sync: createSync(deps), read: () => state };
}

const shopState = (extra = {}) => ({
  version: 4,
  quotes: [],
  products: [],
  current: null,
  tab: "products",
  inputs: { filaments: [], printers: [] },
  categories: [],
  texts: [],
  rateSets: [],
  adWeeks: [],
  customerNames: {},
  customerAliases: {},
  invoices: [],
  voidedInvoices: [],
  ...extra,
});

/* One conflict. `pulled` is the copy this page last took from the server, `mine`
   is what it holds now, and `server` is what the re-read returns. The answer is
   the body of the retried write. */
async function conflict({ pulled = {}, mine = {}, server = {} }) {
  const { sync, read } = makeSync(shopState());
  sync.adoptServerState(shopState(pulled));
  Object.assign(read(), JSON.parse(JSON.stringify(shopState({ ...pulled, ...mine }))));

  const writes = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const body = init && init.body ? JSON.parse(init.body) : null;
    if (String(url).includes("/api/state/write")) {
      writes.push(body);
      if (writes.length === 1) return { ok: false, status: 409, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => ({ state: body, revision: 9 }) };
    }
    return { ok: true, status: 200, json: async () => ({ state: shopState(server), revision: 8 }) };
  };
  sync.SYNC.revision = 7;
  try {
    await sync.sendState(false);
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(writes.length, 2, "the 409 must be retried once");
  return writes[1];
}

const ids = (rows) => (rows || []).map((row) => row.id);
const cat = (id, name) => ({ id, name });
const preset = (id, text) => ({ id, text });
const rateSet = (id, name) => ({ id, name, inputs: { perGram: 1 } });
const adWeek = (id, start, amount) => ({ id, start, amount });

test("a category added here survives the 409, and a removed one stays removed", async () => {
  const body = await conflict({
    pulled: { categories: [cat("c1", "Boxes"), cat("c9", "Old")] },
    mine: { categories: [cat("c1", "Boxes and Cases"), cat("c2", "Signs")] },
    server: { categories: [cat("c1", "Boxes"), cat("c3", "Their pick"), cat("c9", "Old")] },
  });
  assert.deepEqual(ids(body.categories), ["c1", "c3", "c2"]);
  assert.equal(
    body.categories.find((c) => c.id === "c1").name,
    "Boxes and Cases",
    "a rename made here wins over the reply's copy",
  );
  assert.equal(
    body.categories.some((c) => c.id === "c9"),
    false,
    "a category this page removed since its pull is not brought back",
  );
});

test("a print preset added here survives the 409", async () => {
  const body = await conflict({
    pulled: { texts: [preset("t1", "Thank you")] },
    mine: { texts: [preset("t1", "Thank you"), preset("t2", "Handle with care")] },
    server: { texts: [preset("t1", "Thank you"), preset("t3", "Their phrase")] },
  });
  assert.deepEqual(ids(body.texts), ["t1", "t3", "t2"]);
});

test("a rate set added here survives the 409", async () => {
  const body = await conflict({
    pulled: { rateSets: [rateSet("r1", "Base rates")] },
    mine: { rateSets: [rateSet("r1", "Base rates"), rateSet("r2", "Promo rates")] },
    server: { rateSets: [rateSet("r1", "Base rates"), rateSet("r3", "Their rates")] },
  });
  assert.deepEqual(ids(body.rateSets), ["r1", "r3", "r2"]);
});

test("an ad week added here survives the 409", async () => {
  const body = await conflict({
    pulled: { adWeeks: [adWeek("w1", "2026-12-01", 500)] },
    mine: {
      adWeeks: [adWeek("w1", "2026-12-01", 500), adWeek("w2", "2026-12-08", 700)],
    },
    server: {
      adWeeks: [adWeek("w1", "2026-12-01", 500), adWeek("w3", "2026-12-08", 300)],
    },
  });
  assert.deepEqual(ids(body.adWeeks), ["w1", "w3", "w2"]);
});

test("a customer name added here survives the 409", async () => {
  const body = await conflict({
    pulled: { customerNames: { "id-1": "Ana Reyes" } },
    mine: { customerNames: { "id-1": "Ana Reyes", "id-2": "Ben Cruz" } },
    server: { customerNames: { "id-1": "Ana Reyes", "id-3": "Cid Lim" } },
  });
  assert.deepEqual(body.customerNames, {
    "id-1": "Ana Reyes",
    "id-2": "Ben Cruz",
    "id-3": "Cid Lim",
  });
});

test("a customer alias added here survives the 409", async () => {
  const body = await conflict({
    pulled: { customerAliases: { ana: "id-1" } },
    mine: { customerAliases: { ana: "id-1", ben: "id-2" } },
    server: { customerAliases: { ana: "id-1", cid: "id-3" } },
  });
  assert.deepEqual(body.customerAliases, { ana: "id-1", ben: "id-2", cid: "id-3" });
});

/* The other half of the rule, on both shapes: an entry this page never touched is
   not its own, so the reply's copy goes back. Otherwise a page that only opened a
   quote would write its stale list over the other device's edit. */
test("an entry this page never touched keeps the reply's copy", async () => {
  const body = await conflict({
    pulled: { categories: [cat("c1", "Boxes")], customerNames: { "id-1": "Ana Reyes" } },
    mine: { categories: [cat("c1", "Boxes")], customerNames: { "id-1": "Ana Reyes" } },
    server: {
      categories: [cat("c1", "Boxes and cases")],
      customerNames: { "id-1": "Ana R. Reyes" },
    },
  });
  assert.equal(body.categories.find((c) => c.id === "c1").name, "Boxes and cases");
  assert.equal(body.customerNames["id-1"], "Ana R. Reyes");
});

/* A map entry is removed by deleting its key, and that deletion is this page's
   intent: the reply's copy must not put the name back. */
test("a customer name this page removed since its pull stays removed", async () => {
  const body = await conflict({
    pulled: { customerNames: { "id-1": "Ana Reyes", "id-9": "Old Name" } },
    mine: { customerNames: { "id-1": "Ana Reyes" } },
    server: { customerNames: { "id-1": "Ana Reyes", "id-9": "Old Name", "id-3": "Cid Lim" } },
  });
  assert.deepEqual(body.customerNames, { "id-1": "Ana Reyes", "id-3": "Cid Lim" });
});
