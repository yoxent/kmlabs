/* A balance is taken on a delivered order while another device writes first.

   The money exception was pinned on the pure merge only, which leaves the write
   path open: the 409 retry decides which copy goes back, and `writeState` decides
   what the server keeps. A retry that sends the reply's short record, or a server
   that re-imposes the stored one, drops the settling row, and the reload reads DP
   paid again. `createSync` runs against a stubbed `fetch`, like
   `invoices-409.test.mjs`; the stub answers with the real `mergeQuoteRecords`. */

import test from "node:test";
import assert from "node:assert/strict";
import { createSync } from "../lib/sync.mjs";
import { mergeQuoteRecords } from "../lib/shop-model.mjs";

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

const shopState = (quotes) => ({
  version: 4,
  quotes,
  products: [],
  current: null,
  tab: "orders",
  inputs: { filaments: [], printers: [] },
  categories: [],
  texts: [],
  rateSets: [],
  adWeeks: [],
  customerNames: {},
  customerAliases: {},
  invoices: [],
  voidedInvoices: [],
});

/* The stored record: Delivered, and its ledger is half of the 1000 paper. */
const prior = {
  id: "c1",
  number: "KM00001",
  buyer: "Ada",
  savedAt: "2026-12-01T00:00:00.000Z",
  orderStatus: "Quote Sent",
  payStatus: "Fully Paid",
  deliveryStatus: "Delivered",
  lines: [{ id: "l1", qty: 2, unitPrice: 500 }],
  payments: [{ id: "p1", amount: 500, date: "2026-12-01" }],
};

/* What the page saves: the balance row, and a line and buyer it must not keep. */
const settling = {
  ...prior,
  savedAt: "2026-12-05T00:00:00.000Z",
  payments: [...prior.payments, { id: "p2", amount: 500, date: "2026-12-05" }],
  lines: [{ id: "l1", qty: 99, unitPrice: 1 }],
  buyer: "Mallory",
};

/* The race: the stored record is the server's, `mine` is what this page saves.
   The first write is refused, the re-read returns the stored record, and the
   retry's body is merged with the real `mergeQuoteRecords`. */
async function retry(mine) {
  const { sync, read } = makeSync(shopState([]));
  sync.adoptServerState(shopState([prior]));
  read().quotes = [structuredClone(mine)];

  const writes = [];
  let landed = null;
  const server = shopState([prior]);
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const body = init && init.body ? JSON.parse(init.body) : null;
    if (String(url).includes("/api/state/write")) {
      writes.push(body);
      if (writes.length === 1) return { ok: false, status: 409, json: async () => ({}) };
      /* The rule `writeState` applies to every write: stored records stand, with
         the payments-only exception. */
      server.quotes = mergeQuoteRecords(server.quotes, body.quotes || [], []);
      return { ok: true, status: 200, json: async () => ({ state: server, revision: 8 }) };
    }
    return { ok: true, status: 200, json: async () => ({ state: server, revision: 7 }) };
  };
  sync.SYNC.revision = 6;
  try {
    landed = await sync.sendState(false);
  } finally {
    globalThis.fetch = realFetch;
  }
  return {
    writes,
    landed,
    stored: server.quotes.find((q) => q.id === "c1"),
    page: read().quotes.find((q) => q.id === "c1"),
  };
}

test("a settling save keeps its row through the 409 retry and the server merge", async () => {
  const { writes, landed, stored, page } = await retry(settling);

  assert.equal(writes.length, 2, "the 409 must be retried once");
  const sent = writes[1].quotes.find((q) => q.id === "c1");
  assert.equal(sent.payments.length, 2, "the retry carries the row this page added");

  assert.equal(stored.payments.length, 2, "the stored record keeps both rows");
  assert.equal(stored.payments[1].id, "p2");
  assert.equal(stored.payStatus, "Fully Paid", "and the word follows the ledger");
  assert.equal(stored.lines[0].qty, 2, "the paper stays as delivered");
  assert.equal(stored.buyer, "Ada", "the buyer stays");

  assert.equal(page.payments.length, 2, "the page does not lose the row it saved");
  assert.ok(landed, "the save was accepted");
});

test("a row that overshoots the paper is refused on the same path", async () => {
  /* The page types 800 on top of the stored 500 for a 1000 paper. Keeping the
     stored row and not lowering the total are both true, so the old rule let it
     land on a closed order that has no way to correct it. */
  const wrong = {
    ...settling,
    payments: [...prior.payments, { id: "p9", amount: 800, date: "2026-12-05" }],
  };
  const { stored, page } = await retry(wrong);

  assert.equal(stored.payments.length, 1, "the stored record stands");
  assert.equal(stored.payStatus, "Fully Paid", "and keeps its word");
  assert.equal(page.payments.length, 1, "the page shows what the server kept");
});