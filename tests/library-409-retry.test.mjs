/* The conflict retry must not undo another device's additions to the filament
   library (docs/bugs/2026-12-06-filament-library-overwrite.md, and the plan in
   docs/superpowers/specs/2026-12-07-filament-library-merge-design.md).

   When a write comes back 409 and the page is dirty (a field is focused, or an edit
   landed while the request was out), `sendState` re-fetches the server copy and then
   puts this page's own `inputs` back over it. That keeps the keystrokes, but the
   page's library is only as new as its last pull, so a spool or color another
   device added since is dropped from the retry, and the server takes the retry.

   These drive `createSync` with a stubbed `fetch` and read the body of the retried
   write, which is exactly what the server would merge. They are written before the
   fix: the "kept" cases fail on today's code, the "stays deleted" cases pass today
   and must keep passing, so a fix that simply unions everything goes red there. */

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

const color = (id) => ({ id, name: id, hex: "#112233", inStock: true });
const spool = (id, colors) => ({ id, name: id, colors: colors.map(color) });
const printer = (id) => ({ id, name: id });

function shopState({ filaments, printers }) {
  return {
    quotes: [],
    products: [],
    current: null,
    tab: "products",
    inputs: { filaments, printers: printers || [] },
  };
}

/* Run one dirty conflict: the page pulled `pulled`, then edits so `mine` is its
   copy; the server has moved on to `server`. Returns the library the retry sent. */
async function dirtyConflict({ pulled, mine, server }) {
  const { sync, read } = makeSync(shopState({ filaments: [], printers: [] }));
  sync.adoptServerState(shopState(pulled)); // the pull: what this page has read
  read().inputs = JSON.parse(JSON.stringify(shopState(mine).inputs)); // its own edits since

  const writes = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const body = init && init.body ? JSON.parse(init.body) : null;
    if (String(url).includes("/api/state/write")) {
      writes.push(body);
      if (writes.length === 1) {
        sync.SYNC.editGen++; // a keystroke while the request was out: the page is dirty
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
  return writes[1].inputs;
}

const colorsOf = (inputs, spoolId) =>
  (inputs.filaments.find((f) => f.id === spoolId) || { colors: [] }).colors.map((c) => c.id).sort();

test("a color another device added to a spool survives the retry", async () => {
  const sent = await dirtyConflict({
    pulled: { filaments: [spool("pla", ["red"])] },
    mine: { filaments: [spool("pla", ["red"])] },
    server: { filaments: [spool("pla", ["red", "blue"])] },
  });
  assert.deepEqual(colorsOf(sent, "pla"), ["blue", "red"]);
});

test("a spool another device added survives the retry", async () => {
  const sent = await dirtyConflict({
    pulled: { filaments: [spool("pla", ["red"])] },
    mine: { filaments: [spool("pla", ["red"])] },
    server: { filaments: [spool("pla", ["red"]), spool("petg", ["black"])] },
  });
  assert.deepEqual(sent.filaments.map((f) => f.id).sort(), ["petg", "pla"]);
});

test("a printer another device added survives the retry", async () => {
  const sent = await dirtyConflict({
    pulled: { filaments: [spool("pla", ["red"])], printers: [printer("a1")] },
    mine: { filaments: [spool("pla", ["red"])], printers: [printer("a1")] },
    server: { filaments: [spool("pla", ["red"])], printers: [printer("a1"), printer("p1s")] },
  });
  assert.deepEqual(sent.printers.map((p) => p.id).sort(), ["a1", "p1s"]);
});

test("a color this page deleted stays deleted, and the other device's addition still arrives", async () => {
  const sent = await dirtyConflict({
    pulled: { filaments: [spool("pla", ["red", "green"])] },
    mine: { filaments: [spool("pla", ["red"])] }, // this page removed green
    server: { filaments: [spool("pla", ["red", "green", "blue"])] },
  });
  assert.deepEqual(colorsOf(sent, "pla"), ["blue", "red"]);
});

test("a spool this page deleted stays deleted", async () => {
  const sent = await dirtyConflict({
    pulled: { filaments: [spool("pla", ["red"]), spool("petg", ["black"])] },
    mine: { filaments: [spool("pla", ["red"])] }, // this page removed petg
    server: { filaments: [spool("pla", ["red"]), spool("petg", ["black"])] },
  });
  assert.deepEqual(sent.filaments.map((f) => f.id), ["pla"]);
});

test("this page's own edit to a color wins over the stored one", async () => {
  const mine = { filaments: [spool("pla", ["red"])] };
  mine.filaments[0].colors[0].name = "Crimson";
  const sent = await dirtyConflict({
    pulled: { filaments: [spool("pla", ["red"])] },
    mine,
    server: { filaments: [spool("pla", ["red", "blue"])] },
  });
  assert.equal(sent.filaments[0].colors.find((c) => c.id === "red").name, "Crimson");
});
