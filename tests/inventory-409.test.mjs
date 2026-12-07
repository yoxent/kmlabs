/* The 409 retry and the stock ledger (Task 2 of
   docs/superpowers/plans/2026-12-07-inventory.md).

   A rejected write is lost whole: the page re-reads the server and re-sends. Quotes
   this page made and the server never saw go back (`mine`). Stock movements follow
   the same rule, split by who owns them:
   - Receive / Adjust always go back: the owner's own weighing, nothing else rides
     with them.
   - A consume / reverse goes back only with a quote this page puts back itself. For
     a quote the server already holds, the server's ticks replace this page's, so the
     deduction must not outlive the tick it belonged to.
   These drive `createSync` with a stubbed `fetch` and read the body of the retried
   write, which is what the server would merge. */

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

const move = (id, kind, extra = {}) => ({
  id,
  materialId: "pla",
  colorId: "red",
  materialName: "PLA",
  colorName: "Red",
  hex: "#ff0000",
  deltaGrams: kind === "consume" ? -60 : 1000,
  kind,
  role: "kmlabs",
  at: "2026-12-07T01:00:00.000Z",
  ...extra,
});
const consumeFor = (id, quoteId) => move(id, "consume", { quoteId, printKey: "k|red|0" });

const quote = (id) => ({ id, number: id, lines: [] });

function shopState({ quotes = [], inventory }) {
  return {
    quotes,
    products: [],
    current: null,
    tab: "products",
    inputs: { filaments: [], printers: [] },
    inventory: inventory || { warnGrams: 250, movements: [], skipped: [] },
  };
}

/* One conflict. This page pulled `pulled`, now holds `mine`; the server has moved
   on to `server`. Returns the inventory the retry sent. */
async function conflict({ pulled, mine, server, dirty = false }) {
  const { sync, read } = makeSync(shopState({}));
  sync.adoptServerState(shopState(pulled || {}));
  Object.assign(read(), JSON.parse(JSON.stringify(shopState(mine))));

  const writes = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const body = init && init.body ? JSON.parse(init.body) : null;
    if (String(url).includes("/api/state/write")) {
      writes.push(body);
      if (writes.length === 1) {
        if (dirty) sync.SYNC.editGen++;
        return { ok: false, status: 409, json: async () => ({}) };
      }
      return { ok: true, status: 200, json: async () => ({ state: body, revision: 7 }) };
    }
    return { ok: true, status: 200, json: async () => ({ state: shopState(server), revision: 6 }) };
  };
  sync.SYNC.revision = 5;
  try {
    await sync.sendState(false);
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(writes.length, 2, "the 409 must be retried once");
  return writes[1].inventory;
}

const idsOf = (inv) => inv.movements.map((m) => m.id).sort();

for (const dirty of [false, true]) {
  const when = dirty ? "dirty" : "clean";

  test(`(${when}) a Receive this page made is re-sent after the conflict, beside the other device's`, async () => {
    const sent = await conflict({
      dirty,
      mine: { inventory: { movements: [move("recv-mine", "receive")] } },
      server: { inventory: { movements: [move("recv-theirs", "receive")] } },
    });
    assert.deepEqual(idsOf(sent), ["recv-mine", "recv-theirs"]);
  });

  test(`(${when}) an Adjust this page made is re-sent`, async () => {
    const sent = await conflict({
      dirty,
      mine: { inventory: { movements: [move("adj-mine", "adjust", { deltaGrams: -40 })] } },
      server: { inventory: { movements: [] } },
    });
    assert.deepEqual(idsOf(sent), ["adj-mine"]);
  });

  test(`(${when}) a consume for a quote this page re-adds is re-sent with it`, async () => {
    const sent = await conflict({
      dirty,
      mine: { quotes: [quote("q-new")], inventory: { movements: [consumeFor("consume:q-new:k:0", "q-new")] } },
      server: { quotes: [], inventory: { movements: [] } },
    });
    assert.deepEqual(idsOf(sent), ["consume:q-new:k:0"]);
  });

  test(`(${when}) a consume for a quote the server already holds is NOT re-sent`, async () => {
    const sent = await conflict({
      dirty,
      mine: { quotes: [quote("q-old")], inventory: { movements: [consumeFor("consume:q-old:k:0", "q-old")] } },
      server: { quotes: [quote("q-old")], inventory: { movements: [] } },
    });
    assert.deepEqual(idsOf(sent), [], "the server's ticks win, so the deduction goes with this page's tick");
  });

  test(`(${when}) skip entries follow their quote, not the page`, async () => {
    const sent = await conflict({
      dirty,
      mine: {
        quotes: [quote("q-new"), quote("q-old")],
        inventory: { skipped: ["skip:q-new:k:0", "skip:q-old:k:0"] },
      },
      server: { quotes: [quote("q-old")], inventory: { skipped: [] } },
    });
    assert.deepEqual(sent.skipped, ["skip:q-new:k:0"]);
  });

  test(`(${when}) what the server already stored is never dropped by the retry`, async () => {
    const sent = await conflict({
      dirty,
      mine: { inventory: { movements: [move("recv-mine", "receive")] } },
      server: {
        inventory: {
          warnGrams: 400,
          movements: [move("recv-theirs", "receive"), consumeFor("consume:q9:k:0", "q9")],
          skipped: ["skip:q9:k:0"],
        },
      },
    });
    assert.deepEqual(idsOf(sent), ["consume:q9:k:0", "recv-mine", "recv-theirs"]);
    assert.deepEqual(sent.skipped, ["skip:q9:k:0"]);
    assert.equal(sent.warnGrams, 400, "the retry must not put the page's older threshold back over the server's");
  });
}

test("a page with no unsent stock work leaves the adopted ledger alone", async () => {
  const sent = await conflict({
    mine: { inventory: { movements: [] } },
    server: { inventory: { warnGrams: 300, movements: [move("recv-theirs", "receive")] } },
  });
  assert.deepEqual(idsOf(sent), ["recv-theirs"]);
  assert.equal(sent.warnGrams, 300);
});
