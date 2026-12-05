import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createSync } from "../lib/sync.mjs";

function memoryStorage() {
  const map = new Map();
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(String(key), String(value));
    },
    removeItem(key) {
      map.delete(String(key));
    },
  };
}

function noop() {}

function baseDeps(overrides) {
  let state = { quotes: [], products: [], inputs: {}, current: null, tab: "products" };
  const orderFormBase = {};
  const storage = memoryStorage();
  return {
    getState() {
      return state;
    },
    setState(next) {
      state = next;
    },
    writeStored: noop,
    orderFormBase,
    storage,
    rateIsDirty() {
      return false;
    },
    openSlot() {
      return null;
    },
    rateSetsList() {
      return [];
    },
    getDeletedRateSetIds() {
      return [];
    },
    normalizeState(raw) {
      return { state: raw, replaced: false };
    },
    normalizeQuote(q) {
      return q;
    },
    tabExists() {
      return true;
    },
    rehomeTestQuoteNumbers() {
      return false;
    },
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
    findRecord() {
      return null;
    },
    ensureCurrentQuote() {
      return state.current;
    },
    quoteDisplayNumber() {
      return "";
    },
    setQuoteNumberDisplay: noop,
    qEls: {},
    ...overrides,
  };
}

test("dirty flag survives via injected storage", () => {
  const deps = baseDeps();
  const sync = createSync(deps);
  assert.equal(sync.readDirty(), false);
  sync.setDirty(true);
  assert.equal(sync.SYNC.dirty, true);
  assert.equal(deps.storage.getItem(sync.SYNC.dirtyKey), "1");

  const again = createSync(deps);
  again.SYNC.dirty = again.readDirty();
  assert.equal(again.readDirty(), true);
  assert.equal(again.SYNC.dirty, true);

  again.setDirty(false);
  assert.equal(again.readDirty(), false);
  assert.equal(deps.storage.getItem(again.SYNC.dirtyKey), null);
});

test("tombstone ack drops ids absent remotely", () => {
  const deps = baseDeps();
  const sync = createSync(deps);
  sync.rememberDeletedQuote("q1");
  sync.rememberDeletedQuote("q2");
  sync.rememberDeletedProduct("p1");
  sync.rememberDeletedProduct("p2");
  assert.deepEqual(sync.pendingDeletedIds.slice().sort(), ["q1", "q2"]);
  assert.deepEqual(sync.pendingDeletedProductIds.slice().sort(), ["p1", "p2"]);

  sync.ackDeletedQuotes({ quotes: [{ id: "q1" }] });
  assert.deepEqual(sync.pendingDeletedIds, ["q1"]);

  sync.ackDeletedProducts({ products: [{ id: "p2" }] });
  assert.deepEqual(sync.pendingDeletedProductIds, ["p2"]);

  sync.ackDeletedQuotes({ quotes: [] });
  assert.deepEqual(sync.pendingDeletedIds, []);
});

test("holdingUnsavedWork respects pullIsSafe and dirty", () => {
  const deps = baseDeps();
  const sync = createSync(deps);
  sync.SYNC.dirty = false;
  sync.SYNC.pending = false;
  sync.SYNC.pushing = false;
  sync.SYNC.editGen = 0;
  sync.SYNC.ackedGen = 0;
  assert.equal(sync.holdingUnsavedWork(), false);

  sync.SYNC.dirty = true;
  assert.equal(sync.holdingUnsavedWork(), true);

  sync.SYNC.dirty = false;
  sync.SYNC.editGen = 2;
  sync.SYNC.ackedGen = 1;
  assert.equal(sync.holdingUnsavedWork(), true);
});

/* A missing dep is silent until a save hits the branch that calls it, and then
   the throw is swallowed as a failed write and retried forever. That is how the
   Orders rename turned every conflict into a 409 loop with ₱0.00 cards: the
   controller still asked for `deps.renderCustomers` after the blob renamed the
   renderer. Names on both sides of this seam must match. */
test("every deps.* the controller calls is one the host supplies", async () => {
  const syncSrc = await readFile(new URL("../lib/sync.mjs", import.meta.url), "utf8");
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const used = new Set([...syncSrc.matchAll(/\bdeps\.([A-Za-z0-9_$]+)/g)].map((m) => m[1]));
  assert.ok(used.size > 10, "the controller reads its host through deps");
  const start = html.indexOf("createSync({");
  assert.ok(start > 0, "the blob builds the controller with createSync");
  const end = html.indexOf("\n  });", start);
  assert.ok(end > start, "the createSync call closes");
  const block = html.slice(start, end);
  const supplied = new Set(
    [...block.matchAll(/^\s{4}(?:get\s+)?([A-Za-z0-9_$]+)\s*[:(]/gm)].map((m) => m[1]),
  );
  /* A dep the controller treats as optional (`if (deps.x)` or `deps.x || fallback`)
     is allowed to be absent: the host may leave that seam to the default. */
  const optional = new Set(
    [...syncSrc.matchAll(/if \(deps\.([A-Za-z0-9_$]+)\)|deps\.([A-Za-z0-9_$]+)\s*\|\|/g)]
      .flatMap((m) => [m[1], m[2]])
      .filter(Boolean),
  );
  const missing = [...used].filter((key) => !supplied.has(key) && !optional.has(key)).sort();
  assert.deepEqual(missing, [], "sync.mjs asks for deps the blob does not pass");
});
