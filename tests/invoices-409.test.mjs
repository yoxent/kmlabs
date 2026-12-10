/* Two devices bill one quote at the same moment. The server refuses the second
   live bill (`duplicateLiveBill`), so the losing page must adopt the bill that
   landed, not hold a twin the server would refuse again, and its note must name
   the bill the book really holds.

   `createSync` is driven with a stubbed `fetch`, like `inventory-409.test.mjs`,
   and the stub applies the server's own rule to the retried body: if that body
   still carries a twin, it answers 409 again, exactly as `writeState` would.
   Before the drop, the retry carried the twin, was refused a second time, and
   the page kept a phantom bill under a note naming the other device's number. */

import test from "node:test";
import assert from "node:assert/strict";
import { createSync } from "../lib/sync.mjs";
import {
  duplicateLiveBill,
  invoiceIssueNote,
  mergeVoidedInvoices,
} from "../lib/shop-model.mjs";

const noop = () => {};

function makeSync(initial, toasts = []) {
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
    toast: (msg) => toasts.push(msg),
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

const quote = (id) => ({
  id,
  number: id,
  buyer: "Ana",
  lines: [],
  savedAt: "2026-12-10T01:00:00.000Z",
});
const bill = (id, number, quoteId) => ({
  id,
  number,
  quoteId,
  buyer: "Ana",
  issuedAt: "2026-12-10",
  total: 1701,
});

const shopState = (extra = {}) => ({
  version: 4,
  quotes: [quote("q-1")],
  products: [],
  current: null,
  tab: "invoices",
  inputs: { filaments: [], printers: [] },
  invoices: [],
  voidedInvoices: [],
  ...extra,
});

/* The race: this page pulled a book with no bills, then issued `mine`; another
   device stored `theirs` first. `mineVoids` is what this page voided in the same
   unsent write. Returns every write the page sent, whether the last one landed,
   and the bills the page holds after the retry. */
async function race({ mine, theirs, voids = [], mineVoids = [] }) {
  const { sync, read } = makeSync(shopState());
  sync.adoptServerState(shopState({ invoices: theirs, voidedInvoices: voids }));
  read().invoices = mine.map((inv) => ({ ...inv }));
  read().voidedInvoices = mineVoids.map((entry) => ({ ...entry }));

  const writes = [];
  let landed = null;
  const server = shopState({ invoices: theirs, voidedInvoices: voids });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const body = init && init.body ? JSON.parse(init.body) : null;
    if (String(url).includes("/api/state/write")) {
      writes.push(body);
      /* The stale base revision is the reason the first write is refused. */
      if (writes.length === 1) {
        return { ok: false, status: 409, json: async () => ({ error: "conflict" }) };
      }
      const sent = Array.isArray(body && body.invoices) ? body.invoices : [];
      /* `writeState` merges the voids first, then refuses a second live bill. */
      const effectiveVoids = mergeVoidedInvoices(
        server.voidedInvoices,
        Array.isArray(body && body.voidedInvoices) ? body.voidedInvoices : [],
      );
      if (duplicateLiveBill(server.invoices, sent, effectiveVoids)) {
        return { ok: false, status: 409, json: async () => ({ error: "conflict" }) };
      }
      return { ok: true, status: 200, json: async () => ({ state: body, revision: 8 }) };
    }
    return { ok: true, status: 200, json: async () => ({ state: server, revision: 7 }) };
  };
  sync.SYNC.revision = 6;
  try {
    landed = await sync.sendState(false);
  } finally {
    globalThis.fetch = realFetch;
  }
  return { writes, landed, invoices: read().invoices, voided: read().voidedInvoices };
}

/* The rows the panel reads: the bills' number, the quote each bills, and whether
   it was voided. */
const panelRows = (invoices, voided = []) =>
  invoices.map((inv) => ({
    id: inv.id,
    number: inv.number,
    quoteId: inv.quoteId,
    voided: voided.some((entry) => entry.id === inv.id),
  }));

test("the losing page adopts the stored bill and its retry lands", async () => {
  const out = await race({
    mine: [bill("i2", "INV00001", "q-1")],
    theirs: [bill("i1", "INV00001", "q-1")],
  });
  assert.equal(out.writes.length, 2, "the 409 is retried once");
  assert.deepEqual(
    out.writes[1].invoices.map((inv) => inv.id),
    ["i1"],
    "the twin is dropped, so the retry does not send a bill the server refuses",
  );
  assert.ok(out.landed, "the retry lands instead of looping on a refused twin");
  assert.deepEqual(
    out.invoices.map((inv) => `${inv.id}:${inv.number}`),
    ["i1:INV00001"],
    "only the bill that landed is held",
  );
});

test("the note names the bill it adopted, not the number this page minted", async () => {
  const out = await race({
    mine: [bill("i2", "INV00001", "q-1")],
    theirs: [bill("i1", "INV00001", "q-1")],
  });
  const note = invoiceIssueNote(
    { kind: "ok", text: "", number: "INV00001", id: "i2", quoteId: "q-1" },
    panelRows(out.invoices, out.voided),
  );
  assert.equal(note.number, "INV00001");
  assert.match(note.text, /Invoice INV00001 was already issued on another device/);
  assert.match(note.text, /This page adopted that bill\./);
});

test("a bill that is still the row keeps the plain issued note", () => {
  const rows = panelRows([bill("i2", "INV00002", "q-1")]);
  const note = invoiceIssueNote(
    { kind: "ok", text: "", number: "INV00002", id: "i2", quoteId: "q-1" },
    rows,
  );
  assert.deepEqual(note, { kind: "ok", text: "Invoice INV00002 issued.", number: "INV00002" });
});

test("a press with no row behind it withdraws the note", () => {
  /* Rolled back by a refused save: no row with this id and no live bill on the
     quote, so "issued" would name a paper the book does not hold. */
  const voidOnly = panelRows([bill("i1", "INV00001", "q-1")], [{ id: "i1", at: "2026-12-10" }]);
  assert.equal(
    invoiceIssueNote({ kind: "ok", text: "", number: "INV00002", id: "i2", quoteId: "q-1" }, voidOnly),
    null,
    "a voided bill is not the live bill to adopt",
  );
  assert.equal(
    invoiceIssueNote({ kind: "ok", text: "", number: "INV00002", id: "i2", quoteId: "q-1" }, []),
    null,
  );
  /* A void's own note is kept while its bill is on record. */
  assert.deepEqual(
    invoiceIssueNote(
      { kind: "ok", text: "Invoice INV00001 voided.", number: "INV00001" },
      panelRows([bill("i1", "INV00001", "q-1")], [{ id: "i1", at: "2026-12-10" }]),
    ),
    { kind: "ok", text: "Invoice INV00001 voided.", number: "INV00001" },
  );
});

test("a void this page made frees its replacement in the same write", async () => {
  /* The bill on record is voided here and a replacement issued beside it. The
     reply still has the old bill live, so the void has to go in first or the
     replacement is read as a twin and dropped. */
  const out = await race({
    mine: [bill("i1", "INV00001", "q-1"), bill("i2", "INV00002", "q-1")],
    mineVoids: [{ id: "i1", at: "2026-12-10", reason: "pricing mistake" }],
    theirs: [bill("i1", "INV00001", "q-1")],
  });
  assert.ok(out.landed, "the replacement is not refused");
  assert.deepEqual(
    out.writes[1].invoices.map((inv) => inv.id),
    ["i1", "i2"],
    "both bills go back",
  );
  assert.deepEqual(
    out.writes[1].voidedInvoices.map((entry) => entry.id),
    ["i1"],
  );
});
