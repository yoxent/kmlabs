/* The 409 retry and the stock ledger (Task 2 of
   docs/superpowers/plans/2026-12-07-inventory.md).

   A rejected write is lost whole: the page re-reads the server and re-sends. Quotes
   this page made and the server never saw go back (`mine`), and their ledger rides
   with them whatever it says. Everything else goes back only when the record the
   retry sends agrees with it:
   - Receive / Adjust always go back: the owner's own weighing, nothing else rides
     with them.
   - A consume rides with a tick that record still shows; a reverse only with a tick
     it no longer shows.
   - A `skip` rides with a tick that record shows; an `unskip` only with the `skip`
     it undoes, since alone it would cancel the next tick's skip.
   These drive `createSync` with a stubbed `fetch` and read the body of the retried
   write, which is what the server would merge. A movement the record wins against is
   dropped from that body and reported back (`lost`), so the page can toast the click
   it could not keep — the toast is read here too, because a silent drop is the same
   failure as an unpaired movement, one the books cannot show. */

import test from "node:test";
import assert from "node:assert/strict";
import { createSync } from "../lib/sync.mjs";
import { buildInventoryView } from "../lib/view-inventory.mjs";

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
const ticked = (id, prints, savedAt) => ({ id, number: id, lines: [], completedPrints: prints, savedAt });
const reverseFor = (quoteId, key) => move("reverse:" + quoteId + ":" + key + ":0", "reverse", {
  quoteId,
  printKey: key,
  deltaGrams: 60,
});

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
   on to `server`. Returns the write the retry sent, with the toasts it raised. */
async function conflictBody({ pulled, mine, server, dirty = false }) {
  const toasts = [];
  const { sync, read } = makeSync(shopState({}), toasts);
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
  return Object.assign({}, writes[1], { toasts });
}

/* The same conflict, for the specs that only read the ledger back. */
async function conflict(opts) {
  return (await conflictBody(opts)).inventory;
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

  test(`(${when}) a consume whose tick this write drops is NOT re-sent`, async () => {
    const sent = await conflict({
      dirty,
      mine: { quotes: [quote("q-old")], inventory: { movements: [consumeFor("consume:q-old:k:0", "q-old")] } },
      server: { quotes: [quote("q-old")], inventory: { movements: [] } },
    });
    assert.deepEqual(idsOf(sent), [], "the record it sends shows that key unticked, so the weight would be gone for nothing");
  });

  test(`(${when}) a tick this page added carries its consume`, async () => {
    const body = await conflictBody({
      dirty,
      mine: {
        quotes: [ticked("q-old", ["k|red|0"], "2026-12-07T02:00:00.000Z")],
        inventory: { movements: [consumeFor("consume:q-old:k|red|0:0", "q-old")] },
      },
      server: { quotes: [ticked("q-old", [], "2026-12-07T01:30:00.000Z")], inventory: { movements: [] } },
    });
    assert.deepEqual(body.quotes[0].completedPrints, ["k|red|0"]);
    assert.deepEqual(
      idsOf(body.inventory),
      ["consume:q-old:k|red|0:0"],
      "the record reads made, so the weight it took has to be taken",
    );
  });

  test(`(${when}) an untick whose record loses the tie keeps the tick and the weight`, async () => {
    /* A Production tick does not stamp `savedAt`, so this page's untick cannot win
       the record: the reply keeps the tick. Its reverse must go with it, or the
       piece would read made with the weight already back. */
    const body = await conflictBody({
      dirty,
      mine: {
        quotes: [ticked("q-old", [], "2026-12-07T01:00:00.000Z")],
        inventory: {
          movements: [
            consumeFor("consume:q-old:k|red|0:0", "q-old"),
            reverseFor("q-old", "k|red|0"),
          ],
        },
      },
      server: {
        quotes: [ticked("q-old", ["k|red|0"], "2026-12-07T01:00:00.000Z")],
        inventory: { movements: [consumeFor("consume:q-old:k|red|0:0", "q-old")] },
      },
    });
    assert.deepEqual(body.quotes[0].completedPrints, ["k|red|0"], "the reply's record stands on the tie");
    assert.deepEqual(
      idsOf(body.inventory),
      ["consume:q-old:k|red|0:0"],
      "no reverse, so the weight stays taken with the tick",
    );
  });

  test(`(${when}) the untick that tie drops is reported, not just repainted away`, async () => {
    /* The same conflict as above, read for what the page says. The click cannot be
       kept, but the owner is entitled to know it was their click that lost. */
    const body = await conflictBody({
      dirty,
      mine: {
        quotes: [ticked("q-old", [], "2026-12-07T01:00:00.000Z")],
        inventory: {
          movements: [
            consumeFor("consume:q-old:k|red|0:0", "q-old"),
            reverseFor("q-old", "k|red|0"),
          ],
        },
      },
      server: {
        quotes: [ticked("q-old", ["k|red|0"], "2026-12-07T01:00:00.000Z")],
        inventory: { movements: [consumeFor("consume:q-old:k|red|0:0", "q-old")] },
      },
    });
    assert.deepEqual(body.toasts, [
      "Another device changed this print first, so your untick was not kept.",
    ]);
  });

  test(`(${when}) a tick the record wins against is reported too`, async () => {
    const body = await conflictBody({
      dirty,
      mine: { quotes: [quote("q-old")], inventory: { movements: [consumeFor("consume:q-old:k:0", "q-old")] } },
      server: { quotes: [quote("q-old")], inventory: { movements: [] } },
    });
    assert.deepEqual(idsOf(body.inventory), []);
    assert.deepEqual(body.toasts, [
      "Another device changed this print first, so your tick was not kept.",
    ]);
  });

  test(`(${when}) a click the record follows raises no warning`, async () => {
    const body = await conflictBody({
      dirty,
      pulled: { quotes: [ticked("q-old", ["k|red|0"], "2026-12-07T01:00:00.000Z")] },
      mine: {
        quotes: [ticked("q-old", [], "2026-12-07T02:00:00.000Z")],
        inventory: {
          movements: [
            consumeFor("consume:q-old:k|red|0:0", "q-old"),
            reverseFor("q-old", "k|red|0"),
          ],
        },
      },
      server: {
        quotes: [ticked("q-old", ["k|red|0"], "2026-12-07T01:30:00.000Z")],
        inventory: { movements: [consumeFor("consume:q-old:k|red|0:0", "q-old")] },
      },
    });
    assert.deepEqual(idsOf(body.inventory), ["consume:q-old:k|red|0:0", "reverse:q-old:k|red|0:0"]);
    assert.deepEqual(body.toasts, [], "nothing was lost, so nothing is said");
  });

  test(`(${when}) a skip for a quote this page re-adds is carried with it`, async () => {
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

  test(`(${when}) a skip rides with a tick the resend still shows`, async () => {
    const body = await conflictBody({
      dirty,
      mine: {
        quotes: [ticked("q-old", ["k|red|0"], "2026-12-07T02:00:00.000Z")],
        inventory: { skipped: ["skip:q-old:k|red|0:0"] },
      },
      server: { quotes: [ticked("q-old", [], "2026-12-07T01:30:00.000Z")], inventory: { skipped: [] } },
    });
    assert.deepEqual(
      body.inventory.skipped,
      ["skip:q-old:k|red|0:0"],
      "the record claims the piece is made, so the count saying it took no weight has to travel too",
    );
  });

  test(`(${when}) Inventory Dismiss unskip rides a stored skip while the tick stays`, async () => {
    const body = await conflictBody({
      dirty,
      mine: {
        quotes: [ticked("q-old", ["k|red|0"], "2026-12-07T02:00:00.000Z")],
        inventory: {
          skipped: ["skip:q-old:k|red|0:0", "unskip:q-old:k|red|0:0"],
        },
      },
      server: {
        quotes: [ticked("q-old", ["k|red|0"], "2026-12-07T01:30:00.000Z")],
        inventory: { skipped: ["skip:q-old:k|red|0:0"] },
      },
    });
    assert.deepEqual(body.quotes[0].completedPrints, ["k|red|0"], "Dismiss leaves the tick");
    assert.deepEqual(
      body.inventory.skipped,
      ["skip:q-old:k|red|0:0", "unskip:q-old:k|red|0:0"],
      "the unskip rides the stored skip without needing an untick",
    );
    assert.equal(buildInventoryView({ inventory: body.inventory }, {}, {}).overview.notDeducted, 0);
  });

  test(`(${when}) Inventory Deduct consume+unskip ride a still-ticked skip`, async () => {
    const body = await conflictBody({
      dirty,
      mine: {
        quotes: [ticked("q-old", ["k|red|0"], "2026-12-07T02:00:00.000Z")],
        inventory: {
          movements: [consumeFor("consume:q-old:k|red|0:0", "q-old")],
          skipped: ["skip:q-old:k|red|0:0", "unskip:q-old:k|red|0:0"],
        },
      },
      server: {
        quotes: [ticked("q-old", ["k|red|0"], "2026-12-07T01:30:00.000Z")],
        inventory: { skipped: ["skip:q-old:k|red|0:0"] },
      },
    });
    assert.deepEqual(
      idsOf(body.inventory),
      ["consume:q-old:k|red|0:0"],
      "the consume rides the tick still on the record",
    );
    assert.deepEqual(
      body.inventory.skipped,
      ["skip:q-old:k|red|0:0", "unskip:q-old:k|red|0:0"],
      "the unskip clears the not-deducted count on retry",
    );
    assert.equal(buildInventoryView({ inventory: body.inventory }, {}, {}).overview.notDeducted, 0);
  });

  test(`(${when}) an untick trades the skip for its unskip`, async () => {
    const body = await conflictBody({
      dirty,
      mine: {
        quotes: [ticked("q-old", [], "2026-12-07T02:00:00.000Z")],
        inventory: {
          movements: [reverseFor("q-old", "k|red|0")],
          skipped: ["skip:q-old:k|red|0:0", "unskip:q-old:k|red|0:0"],
        },
      },
      server: {
        quotes: [ticked("q-old", ["k|red|0"], "2026-12-07T01:30:00.000Z")],
        inventory: { skipped: ["skip:q-old:k|red|0:0"] },
      },
    });
    assert.deepEqual(body.quotes[0].completedPrints, [], "this page unticked it");
    /* The stored skip is kept by the union; what clears the count is the unskip
       going with it, because a key is skipped only while skips outnumber unskips. */
    assert.deepEqual(
      body.inventory.skipped,
      ["skip:q-old:k|red|0:0", "unskip:q-old:k|red|0:0"],
      "the unskip follows the tick off the record",
    );
    /* Read through the view the Overview paints from, so this is the shipping rule
       and not a re-derivation of it. The pair below is what makes the check mean
       something: an unpaired skip still counts, so the zero is the cancellation. */
    assert.equal(
      buildInventoryView({ inventory: body.inventory }, {}, {}).overview.notDeducted,
      0,
      "the skipped tick is cancelled on the active rule, not merely absent",
    );
    assert.equal(
      buildInventoryView({ inventory: { skipped: ["skip:q-old:k|red|0:0"] } }, {}, {}).overview.notDeducted,
      1,
      "one skip with no unskip still reads not deducted",
    );
  });

  test(`(${when}) a tick and its untick in one refused save carry no skip at all`, async () => {
    const body = await conflictBody({
      dirty,
      mine: {
        quotes: [ticked("q-old", [], "2026-12-07T02:00:00.000Z")],
        inventory: { skipped: ["skip:q-old:k|red|0:0", "unskip:q-old:k|red|0:0"] },
      },
      server: { quotes: [ticked("q-old", [], "2026-12-07T01:30:00.000Z")], inventory: { skipped: [] } },
    });
    assert.deepEqual(body.quotes[0].completedPrints, [], "the resend's record shows no tick");
    assert.deepEqual(
      body.inventory.skipped,
      [],
      "a piece nobody ticked in the end was not left undeducted, so the count has nothing to follow",
    );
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

/* A Production tick and the consume it wrote are one act. A Quotation save whose
   copy predates the tick used to replace the record without it, leaving the weight
   off the shelf and nothing on the record to explain it (reproduced on `pg:dev`,
   docs/deferred-edit-conflicts.md). The tick now stays unless the write carries the
   reverse for it — the untick that gave the weight back. */
test("(clean) a stale Quotation save does not erase a tick it never saw", async () => {
  const body = await conflictBody({
    pulled: { quotes: [ticked("q-old", [], "2026-12-07T01:00:00.000Z")] },
    mine: { quotes: [ticked("q-old", [], "2026-12-07T02:00:00.000Z")] },
    server: {
      quotes: [ticked("q-old", ["k|red|0"], "2026-12-07T01:30:00.000Z")],
      inventory: { movements: [consumeFor("consume:q-old:k|red|0:0", "q-old")] },
    },
  });
  assert.deepEqual(body.quotes.map((q) => q.id), ["q-old"]);
  assert.deepEqual(
    body.quotes[0].completedPrints,
    ["k|red|0"],
    "the tick's consume is still on the ledger, so the tick has to stay",
  );
  assert.deepEqual(idsOf(body.inventory), ["consume:q-old:k|red|0:0"], "nothing this page did not do");
});

test("(clean) an untick this page made is carried, and the tick it reverses may go", async () => {
  const body = await conflictBody({
    pulled: { quotes: [ticked("q-old", ["k|red|0"], "2026-12-07T01:00:00.000Z")] },
    mine: {
      quotes: [ticked("q-old", [], "2026-12-07T02:00:00.000Z")],
      inventory: {
        movements: [
          consumeFor("consume:q-old:k|red|0:0", "q-old"),
          reverseFor("q-old", "k|red|0"),
        ],
      },
    },
    server: {
      quotes: [ticked("q-old", ["k|red|0"], "2026-12-07T01:30:00.000Z")],
      inventory: { movements: [consumeFor("consume:q-old:k|red|0:0", "q-old")] },
    },
  });
  assert.deepEqual(body.quotes[0].completedPrints, [], "this page unticked it on purpose");
  assert.deepEqual(
    idsOf(body.inventory),
    ["consume:q-old:k|red|0:0", "reverse:q-old:k|red|0:0"],
    "the reverse rides with the tick it removes",
  );
});

test("a page with no unsent stock work leaves the adopted ledger alone", async () => {
  const sent = await conflict({
    mine: { inventory: { movements: [] } },
    server: { inventory: { warnGrams: 300, movements: [move("recv-theirs", "receive")] } },
  });
  assert.deepEqual(idsOf(sent), ["recv-theirs"]);
  assert.equal(sent.warnGrams, 300);
});
