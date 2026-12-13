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

/* A 409 means another device wrote, and its write is in the reply. A page that is
   behind never pulls while it holds unsaved work, so its product and input copies
   are older than the reply by definition: restoring them wholesale is how a save
   that only meant to record a quote put the other device's edit back.

   The two directions are one rule: an entry this page changed since it last took
   the server's copy is this page's, everything else is the reply's. */
test("a 409 keeps this page's edits and takes the reply's untouched products and inputs", async () => {
  const deps = baseDeps();
  const sync = createSync(deps);

  /* What this page last took from the server, and the revision it wrote against. */
  sync.adoptServerState({
    quotes: [],
    products: [
      { id: "p1", name: "Vase" },
      { id: "p2", name: "Bowl" },
    ],
    inputs: { kwh: 1, wastePct: 5 },
    current: null,
    tab: "products",
  });
  sync.SYNC.revision = 4;

  const pageState = deps.getState();
  /* p1 is untouched; p2 was edited here; p3 was made here. Of the inputs, only
     `kwh` was typed. */
  pageState.products = [
    { id: "p1", name: "Vase" },
    { id: "p2", name: "Bowl, edited here" },
    { id: "p3", name: "Made here" },
  ];
  pageState.inputs = { kwh: 2, wastePct: 5 };

  const posted = [];
  const reply = {
    state: {
      quotes: [],
      products: [
        { id: "p1", name: "Vase, edited next door" },
        { id: "p2", name: "Bowl" },
      ],
      inputs: { kwh: 9, wastePct: 7 },
      current: null,
      tab: "products",
    },
    revision: 5,
  };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith("/api/state/write")) {
      posted.push(JSON.parse(init.body));
      if (posted.length === 1) return { status: 409, ok: false, json: async () => ({}) };
      return { status: 200, ok: true, json: async () => ({ state: reply.state, revision: 6 }) };
    }
    return { status: 200, ok: true, json: async () => reply };
  };
  try {
    await sync.sendState(false);
  } finally {
    globalThis.fetch = realFetch;
  }

  assert.equal(posted.length, 2, "the refused write was re-sent once");
  const retry = posted[1];
  const byId = Object.fromEntries((retry.products || []).map((p) => [p.id, p]));
  assert.equal(byId.p1.name, "Vase, edited next door", "the other device's product edit survives");
  assert.equal(byId.p2.name, "Bowl, edited here", "this page's product edit survives");
  assert.ok(byId.p3, "a product this page made survives");
  assert.equal(retry.inputs.kwh, 2, "an input typed here survives");
  assert.equal(retry.inputs.wastePct, 7, "an input this page never touched is the reply's");
});

/* The 409 merge is only as good as the draft on screen. A retry that does not land
   (offline, a 500) stores nothing, but the adopt inside the 409 branch has already
   put the reply's older record back as `current` while `quotes` holds this page's
   newer one. The next `Update quote` builds its record from `current` and stamps
   it, so the copy that lost the race goes in wearing a fresh time and the newer
   one is written over. */
test("a 409 whose retry fails leaves the editor on this page's newer draft", async () => {
  const deps = baseDeps();
  /* The real host finds the record it was asked about, which is why the 409 branch's
     "keep the draft on our own record" guard does not fire on its own. */
  deps.findRecord = (id) => deps.getState().quotes.find((q) => q && q.id === id) || null;
  const sync = createSync(deps);
  const older = { id: "q1", number: "KM-1", buyer: "Ana", savedAt: "2026-01-01T00:00:00.000Z" };
  const newer = { id: "q1", number: "KM-1", buyer: "Ana", notes: "typed here", savedAt: "2026-01-01T00:01:00.000Z" };

  sync.adoptServerState({ quotes: [older], products: [], inputs: {}, current: null, tab: "quotes" });
  sync.SYNC.revision = 4;

  /* What a save leaves behind: the record in the book and the open draft are one. */
  const page = deps.getState();
  page.quotes = [newer];
  page.current = newer;

  const realFetch = globalThis.fetch;
  const posts = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith("/api/state/write")) {
      posts.push(JSON.parse(init.body));
      /* Refused once, and then the retry does not reach the shop. */
      return posts.length === 1
        ? { status: 409, ok: false, json: async () => ({}) }
        : { status: 500, ok: false, json: async () => ({}) };
    }
    return {
      status: 200,
      ok: true,
      json: async () => ({ state: { quotes: [older], products: [], inputs: {} }, revision: 5 }),
    };
  };
  try {
    await sync.sendState(false);
  } finally {
    globalThis.fetch = realFetch;
  }

  assert.equal(posts.length, 2, "the refused write was re-sent once");
  const state = deps.getState();
  assert.equal(state.current.notes, "typed here", "the editor is still on this page's draft");
  const inBook = state.quotes.find((q) => q.id === "q1");
  assert.equal(inBook.notes, "typed here", "the book still holds the newer record");
  assert.equal(state.current.savedAt, inBook.savedAt, "the draft and its record agree on the save");
});

/* A save's reply is a whole state, and it can carry a record with no custom print
   fee (a book written before the fee, or one seeded by an older build). The reply
   is adopted through the page's `normalizeState`, and that step is where the fee
   lands: after the adopt, the Orders row reads the stamped total, while the paint
   itself writes nothing. */
test("a save reply carrying a fee-less record reaches the Orders row stamped", async () => {
  const { normalizeQuotePrintFees, deriveRates, DEFAULT_CUSTOM_PRINT_FEE } = await import(
    "../lib/shop-model.mjs",
  );
  const { ordersView } = await import("../lib/view-orders.mjs");
  const { createUi } = await import("../lib/presentation-state.mjs");
  /* The page's rebuild is not importable — it lives inside `webapp/index.html`
     and is handed to `createSync` as a dependency — so the seam is given one
     that is cut to its fee step, and every call to it is recorded. The fee that
     lands is the shipped rule's, not a figure this test wrote: that the rebuild
     stamps every quote and the draft is pinned by text in
     tests/custom-print-fee.test.mjs. */
  const rebuilt = [];
  const deps = baseDeps({
    normalizeState(raw) {
      rebuilt.push(raw);
      (raw.quotes || []).forEach((q) => normalizeQuotePrintFees(q, {}));
      if (raw.current) normalizeQuotePrintFees(raw.current, {});
      return { state: raw, replaced: false };
    },
  });
  const sync = createSync(deps);
  const record = {
    id: "q1",
    number: "KM00001",
    buyer: "Ana",
    date: "2026-12-01",
    orderStatus: "Quote Sent",
    payStatus: "Pending",
    deliveryStatus: "Pending",
    payments: [],
    lines: [{ qty: 1, unitPrice: 100, printTexts: [{ part: "Case", text: "For Ana" }] }],
  };
  const reply = {
    state: { quotes: [record], products: [], inputs: {}, current: null, tab: "orders" },
    revision: 6,
  };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => ({
    status: 200,
    ok: true,
    json: async () => reply,
  });
  try {
    await sync.sendState(false);
  } finally {
    globalThis.fetch = realFetch;
  }

  /* The reply went through that rebuild, and the rows read the objects it
     handed back: an adopt that skipped the seam, or copied the state after it,
     would show here before any fee figure is read. */
  assert.equal(rebuilt.length, 1, "the reply passed through the page's rebuild once");
  assert.equal(rebuilt[0], reply.state, "and what it rebuilt is the reply's own state");
  const adopted = deps.getState().quotes[0];
  assert.equal(adopted, rebuilt[0].quotes[0], "the book holds the object the seam returned");
  assert.equal(
    adopted.lines[0].printTexts[0].customFee,
    DEFAULT_CUSTOM_PRINT_FEE,
    "the adopt stamped the fee on the record it took from the reply",
  );
  const snap = ordersView(deps.getState(), createUi(), {
    findProduct: () => null,
    rates: deriveRates({ filaments: [] }),
    todayYm: "2026-12",
    lineColorParts: () => [],
  });
  assert.equal(snap.rows[0].totalLabel, "\u20b1115.00", "the row reads the stamped total");
});
/* A closed order's ledger is the stored one: a save that cannot settle it is
   replaced by the stored rows, and the page repaints as if nothing had been
   typed. The reply here is built by the same merge the server runs, so a change
   to that rule shows up as a missing toast, not as a fixture arguing with itself. */
test("a save that cannot settle a closed order names the quote and the paper", async () => {
  const { mergeQuoteRecords } = await import("../lib/shop-model.mjs");
  const toasts = [];
  const deps = baseDeps({
    quoteDisplayNumber(q) {
      return q && q.number ? q.number : "";
    },
    toast(msg) {
      toasts.push(msg);
    },
  });
  const sync = createSync(deps);
  const stored = {
    id: "q1",
    number: "KM00012",
    buyer: "Lance",
    date: "2026-12-01",
    orderStatus: "Quote Sent",
    payStatus: "Fully Paid",
    deliveryStatus: "Delivered",
    payments: [{ id: "p1", amount: 4000, date: "2026-12-02" }],
    lines: [{ id: "l1", qty: 1, unitPrice: 8300 }],
  };
  /* The page adds P5,000 to a P8,300 paper: every stored row stays and the money
     rises, so only the paper's ceiling refuses it. */
  const sent = JSON.parse(JSON.stringify(stored));
  sent.payments.push({ id: "p2", amount: 5000, date: "2026-12-03" });
  const replyOf = (quotes) => ({
    state: { quotes, products: [], inputs: {}, current: null, tab: "orders" },
    revision: 7,
  });
  let reply = replyOf(mergeQuoteRecords([stored], [sent]));
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ status: 200, ok: true, json: async () => reply });
  try {
    deps.getState().quotes = [JSON.parse(JSON.stringify(sent))];
    await sync.sendState(false);

    assert.equal(deps.getState().quotes[0].payments.length, 1, "the reply kept the stored row alone");
    assert.equal(toasts.length, 1, "one save, one sentence");
    assert.match(toasts[0], /^KM00012: /, "the toast names the quote");
    assert.match(
      toasts[0],
      /cannot pass the paper total of \u20b18,300\.00/,
      "and why the ledger was refused",
    );

    /* The same money, sent again: nothing to say. */
    deps.getState().quotes = [JSON.parse(JSON.stringify(stored))];
    reply = replyOf(mergeQuoteRecords([stored], [stored]));
    await sync.sendState(false);
    assert.equal(toasts.length, 1, "a ledger the store keeps is quiet");
  } finally {
    globalThis.fetch = realFetch;
  }
});

/* A page that has not read the shop's copy yet must publish nothing, and a read
   that failed is not a read.

   Why this pin exists: a page boots from localStorage, which on a fresh device is
   the starter book (`seedState` in `webapp/index.html`: `kwh: 16`, one `pla` spool
   with no colours). Its first read of `/api/state` can be dropped while the dev
   server recompiles. The old rule held a write only until a read had been
   *attempted* (`SYNC.tried`, set even by the failure), so the next keystroke sent
   the starter book over the seeded copy. The server keeps a product a write omits,
   but the spool list and the scalar rates are the write's, so `kwh 16` and a
   colourless `pla` spool landed on the copy and broke calculator-input-conflict
   and closed-order-production in the quotation job.

   Red looks like: a write on the wire before the second read, carrying `kwh 16`. */
test("a page whose first read was dropped writes nothing until a read lands", async () => {
  const deps = baseDeps();
  const sync = createSync(deps);
  sync.SYNC.code = "session";
  /* The book this page booted with, before anything was read. */
  deps.getState().inputs = { kwh: 16, filaments: [{ id: "pla", name: "PLA", colors: [] }] };
  /* The shop's copy, and the only book a write may publish. */
  const shop = {
    inputs: { kwh: 4.25, filaments: [{ id: "fil-e2e", name: "E2E PLA", colors: [{ id: "c1" }] }] },
    products: [],
    quotes: [],
    tab: "products",
  };
  const posts = [];
  const events = [];
  let reads = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith("/api/state/write")) {
      events.push("write");
      posts.push(JSON.parse(init.body));
      return { status: 200, ok: true, json: async () => ({ state: shop, revision: 2 }) };
    }
    reads += 1;
    /* The first read never reaches the shop. */
    if (reads === 1) {
      events.push("read-failed");
      throw new Error("net::ERR_CONNECTION_RESET");
    }
    events.push("read-landed");
    return { status: 200, ok: true, json: async () => ({ state: shop, revision: 1 }) };
  };
  const settle = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  try {
    sync.applySyncCode(true);
    await settle(20);
    assert.deepEqual(events, ["read-failed"], "the first read was the one that failed");

    /* A keystroke arrives before any read has landed. */
    sync.commit();
    await settle(900);

    assert.equal(posts.length, 1, "the queued write went, and only once");
    const firstWrite = events.indexOf("write");
    assert.ok(firstWrite > events.indexOf("read-landed"), "a landed read came first");
    assert.equal(posts[0].inputs.kwh, 4.25, "it publishes the shop's figures, not the starter ones");
    assert.deepEqual(
      posts[0].inputs.filaments.map((f) => f.id),
      ["fil-e2e"],
      "and the shop's spool, not the starter `pla`",
    );
    assert.equal(posts[0].baseRevision, 1, "the write names the revision the read landed");
  } finally {
    globalThis.fetch = realFetch;
  }
});
