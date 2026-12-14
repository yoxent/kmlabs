import test from "node:test";
import assert from "node:assert/strict";
import { buildInventoryView } from "../lib/view-inventory.mjs";
import { createUi } from "../lib/presentation-state.mjs";

const TZ = 0;

function spool(id, name, colors, netGrams) {
  return { id, name, spoolPrice: 700, netGrams: netGrams || 1000, colors: colors || [] };
}

function color(id, name, hex) {
  return { id, name, hex: hex || "#112233" };
}

function move(id, kind, materialId, colorId, deltaGrams, extra) {
  return Object.assign(
    {
      id,
      kind,
      materialId,
      colorId,
      materialName: "Old spool",
      colorName: "Old color",
      hex: "#999999",
      deltaGrams,
      role: "kmlabs",
      at: "2026-12-06T10:00:00.000Z",
    },
    extra || {},
  );
}

function stateWith(movements, extra) {
  return Object.assign(
    {
      inputs: {
        filaments: [
          spool("s1", "PLA", [color("c1", "Red", "#ff0000"), color("c2", "Blue", "#0000ff"), color("", "No id")], 1000),
          spool("s2", "PETG", [], 1000),
        ],
      },
      inventory: { warnGrams: 250, movements, skipped: [] },
      quotes: [],
    },
    extra || {},
  );
}

function overview(state, uiPatch) {
  const ui = Object.assign(createUi(), uiPatch || {});
  return buildInventoryView(state, ui, { view: "overview", tzOffsetMinutes: TZ }).overview;
}

function history(state, uiPatch) {
  const ui = Object.assign(createUi(), uiPatch || {});
  return buildInventoryView(state, ui, { view: "history", tzOffsetMinutes: TZ }).history;
}

test("only the active view is built, and an unknown view is Overview", () => {
  const st = stateWith([]);
  const ui = createUi();
  const a = buildInventoryView(st, ui, { view: "overview" });
  assert.equal(a.view, "overview");
  assert.ok(a.overview);
  assert.equal(a.history, null);
  const b = buildInventoryView(st, ui, { view: "history" });
  assert.equal(b.view, "history");
  assert.equal(b.overview, null);
  assert.ok(b.history);
  assert.equal(buildInventoryView(st, ui, { view: "nope" }).view, "overview");
  assert.equal(buildInventoryView(st, ui).view, "overview");
});

test("a state with no inventory key reads as empty at the default threshold", () => {
  const o = overview({ inputs: { filaments: [spool("s1", "PLA", [color("c1", "Red")])] } });
  assert.equal(o.warnGrams, 250);
  assert.equal(o.rows.length, 0);
  assert.equal(o.notDeducted, 0);
  assert.deepEqual(o.empty, { kind: "untracked" });
  assert.deepEqual(o.tiles.map((t) => t.count), [0, 0, 0, 0]);
});

test("Overview: four tiles count tracked colors by status, whatever the filter shows", () => {
  const st = stateWith([
    move("m1", "receive", "s1", "c1", 1000),
    move("m2", "receive", "s1", "c2", 200),
    move("m3", "adjust", "s2", "gone", 0),
  ]);
  const o = overview(st, { invStatus: "low" });
  assert.deepEqual(
    o.tiles.map((t) => [t.key, t.label, t.count]),
    [
      ["tracked", "Tracked colors", 3],
      ["in", "In stock", 1],
      ["low", "Low", 1],
      ["out", "Out", 1],
    ],
  );
  assert.equal(o.rows.length, 1, "the status filter narrows rows, not tiles");
  assert.equal(o.rows[0].colorName, "Blue");
});

test("Overview: gram labels, status and tone follow the threshold", () => {
  const st = stateWith([move("m1", "receive", "s1", "c1", 1000)]);
  const row = overview(st).rows[0];
  assert.equal(row.weightLabel, "1,000 g");
  assert.equal(row.status, "In stock");
  assert.equal(row.tone, "on");
  assert.equal(row.id, "s1\u001fc1");
  assert.equal(row.badge, "");
  st.inventory.warnGrams = 1000;
  const low = overview(st).rows[0];
  assert.equal(low.status, "Low");
  assert.equal(low.tone, "mid");
  assert.equal(overview(st).warnGrams, 1000);
});

test("Overview: search and status narrow the rows; an unmatched filter says no-match, not untracked", () => {
  const st = stateWith([
    move("m1", "receive", "s1", "c1", 1000),
    move("m2", "receive", "s1", "c2", 1000),
  ]);
  assert.deepEqual(overview(st, { invSearch: "  bLuE " }).rows.map((r) => r.colorName), ["Blue"]);
  assert.deepEqual(overview(st, { invSearch: "pla" }).rows.map((r) => r.colorName), ["Blue", "Red"]);
  const none = overview(st, { invSearch: "zzz" });
  assert.equal(none.rows.length, 0);
  assert.deepEqual(none.empty, { kind: "no-match" });
  assert.deepEqual(overview(st, { invStatus: "out" }).empty, { kind: "no-match" });
  assert.equal(overview(st, { invStatus: "bogus" }).status, "all");
  assert.equal(overview(st).empty, null);
});

test("Overview: a removed library color keeps its row, named from the movement, with a badge", () => {
  const st = stateWith([move("m1", "receive", "s1", "ghost", 400, { materialName: "PLA", colorName: "Ghost", hex: "#eeeeee" })]);
  const row = overview(st).rows[0];
  assert.equal(row.removedColor, true);
  assert.equal(row.badge, "Removed color");
  assert.equal(row.colorName, "Ghost");
  assert.equal(row.hex, "#eeeeee");
});

test("Overview: notDeducted counts only ticks still skipped, and lists each one's order and piece", () => {
  const key = ["line1", "way1", "Case", "#ff0000", "Red", "s1", "Hi"].join("\u001f");
  const st = stateWith([], { quotes: [{ id: "q1", number: "KM00001", buyer: "Ana" }] });
  st.inventory.skipped = ["skip:q1:" + key + ":0", "skip:q2:k:0", "unskip:q2:k:0"];
  const o = overview(st);
  assert.equal(o.notDeducted, 1);
  assert.equal(o.notDeductedOpen, false, "the fold starts collapsed");
  assert.deepEqual(
    o.notDeductedRows.map((r) => [r.quoteId, r.order, r.piece]),
    [["q1", "KM00001 \u00b7 Ana", "Case \u00b7 Red \u00b7 PLA"]],
    "the count has a row behind it: the live order and the key's own part and color",
  );
  assert.equal(o.notDeductedRows[0].canDeduct, false, "no stock helpers → Deduct stays off");
  assert.equal(o.notDeductedRows[0].printKey, key);
  /* The unskip clears the row with the count; a quote this page no longer holds has
     nothing stored to name it by, so the row survives as an unnamed one. */
  st.inventory.skipped = ["skip:q1:" + key + ":0", "unskip:q1:" + key + ":0", "skip:gone:k:0"];
  const after = overview(st);
  assert.equal(after.notDeducted, 1);
  assert.deepEqual(after.notDeductedRows.map((r) => [r.quoteId, r.order, r.piece]), [["gone", "", ""]]);
});

test("Overview: notDeducted row carries grams and canDeduct when stock helpers resolve a tracked colour", () => {
  const key = ["L1", "S1", "Case", "#ff0000", "Red", "s1", ""].join("\u001f");
  const product = {
    id: "p1",
    parts: [{ id: "pt1", name: "Case", minutes: 10, materialId: "s1" }],
    materialRequirements: [
      { id: "r1", label: "Case", grams: 40, materialId: "s1", measurementBasis: "per_unit" },
    ],
  };
  const st = stateWith([move("r1", "receive", "s1", "c1", 1000)], {
    products: [product],
    quotes: [{
      id: "q1",
      number: "KM00001",
      buyer: "Ana",
      lines: [{ id: "L1", productId: "p1", qty: 1 }],
    }],
  });
  st.inventory.skipped = ["skip:q1:" + key + ":0"];
  const stock = {
    piecesOf: function () {
      return [{ key: key, qty: 1, partKey: "r1", materialId: "s1", colorId: "c1", hex: "#ff0000" }];
    },
    productOf: function () { return product; },
    filaments: st.inputs.filaments,
  };
  const ui = Object.assign(createUi(), { invNotDeductedOpen: true });
  const o = buildInventoryView(st, ui, { view: "overview", tzOffsetMinutes: TZ, stock: stock }).overview;
  assert.equal(o.notDeductedOpen, true);
  assert.equal(o.notDeductedRows[0].grams, 40);
  assert.equal(o.notDeductedRows[0].gramsLabel, "40 g");
  assert.equal(o.notDeductedRows[0].canDeduct, true);
  assert.equal(o.notDeductedRows[0].onHandGrams, 1000);
  assert.equal(o.notDeductedRows[0].afterGrams, 960);
  assert.equal(o.notDeductedRows[0].materialId, "s1");
  assert.equal(o.notDeductedRows[0].colorId, "c1");
});

test("Overview: the Receive dialog lists spools, library colors with an id, and the net grams prefill", () => {
  const o = overview(stateWith([]));
  const pla = o.receive.spools.find((s) => s.id === "s1");
  const petg = o.receive.spools.find((s) => s.id === "s2");
  assert.equal(pla.netGrams, 1000);
  assert.deepEqual(
    pla.colors.map((c) => c.id),
    ["c2", "c1"],
    "colors read alphabetically (Blue before Red), and one with no id cannot be received",
  );
  assert.equal(pla.noColors, false);
  assert.equal(petg.noColors, true);
  assert.deepEqual(petg.colors, []);
  const heavy = overview(stateWith([], { inputs: { filaments: [spool("s9", "Heavy", [color("c", "X")], 2500.4)] } }));
  assert.equal(heavy.receive.spools[0].netGrams, 2500, "the prefill is whole grams");
});

test("History: newest first under day headings, all four kinds with signed gram labels", () => {
  const st = stateWith([
    move("a", "receive", "s1", "c1", 1000, { at: "2026-12-05T08:00:00.000Z" }),
    move("b", "consume", "s1", "c1", -32, { at: "2026-12-06T09:30:00.000Z", quoteId: "q1", printKey: "k", label: "KM00001 · Ana" }),
    move("c", "reverse", "s1", "c1", 32, { at: "2026-12-06T10:15:00.000Z", quoteId: "q1", printKey: "k", label: "KM00001 · Ana" }),
    move("d", "adjust", "s1", "c1", 0, { at: "2026-12-07T07:05:00.000Z", role: "eddyb" }),
  ]);
  const h = history(st);
  assert.deepEqual(h.days.map((d) => d.heading), ["Mon 7 Dec 2026", "Sun 6 Dec 2026", "Sat 5 Dec 2026"]);
  assert.deepEqual(h.days.map((d) => d.rows.map((r) => r.id)), [["d"], ["c", "b"], ["a"]]);
  const rows = h.days.flatMap((d) => d.rows);
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.deepEqual([byId.a.kindLabel, byId.a.change], ["Receive", "+1,000 g"]);
  assert.deepEqual([byId.b.kindLabel, byId.b.change], ["Used", "-32 g"]);
  assert.deepEqual([byId.c.kindLabel, byId.c.change], ["Restored", "+32 g"]);
  assert.deepEqual([byId.d.kindLabel, byId.d.change], ["Count", "0 g"]);
  assert.equal(byId.d.role, "EddyB");
  assert.equal(byId.a.role, "KMLabs");
  assert.equal(byId.b.time, "09:30");
  assert.equal(h.total, 4);
  assert.equal(h.shown, 4);
  assert.equal(h.empty, null);
});

test("History: the Spool filter reads alphabetically, not in library order", () => {
  const st = {
    inputs: {
      filaments: [
        spool("s1", "Zeta", [color("c1", "Red")]),
        spool("s2", "Alpha", [color("c2", "Blue")]),
        spool("s3", "Unused", [color("c3", "Green")]),
      ],
    },
    inventory: {
      warnGrams: 250,
      movements: [
        move("a", "receive", "s1", "c1", 100),
        move("b", "receive", "s2", "c2", 100),
      ],
      skipped: [],
    },
    quotes: [],
  };
  const h = history(st);
  assert.deepEqual(h.spools.map((s) => s.name), ["Alpha", "Zeta"], "the library's own order is Zeta first");
  assert.deepEqual(h.spools.map((s) => s.id), ["s2", "s1"]);
});

test("History: the day follows the viewer's zone, not UTC", () => {
  const st = stateWith([move("a", "receive", "s1", "c1", 10, { at: "2026-12-06T20:00:00.000Z" })]);
  const ui = createUi();
  const utc = buildInventoryView(st, ui, { view: "history", tzOffsetMinutes: 0 }).history;
  const manila = buildInventoryView(st, ui, { view: "history", tzOffsetMinutes: -480 }).history;
  assert.equal(utc.days[0].heading, "Sun 6 Dec 2026");
  assert.equal(manila.days[0].heading, "Mon 7 Dec 2026");
  assert.equal(manila.days[0].rows[0].time, "04:00");
});

test("History: an order shows its live number and buyer, and a deleted order keeps the ticked label", () => {
  const st = stateWith(
    [
      move("b", "consume", "s1", "c1", -32, { quoteId: "q1", printKey: "k", label: "KM00001 · Old Name" }),
      move("c", "consume", "s1", "c1", -5, { quoteId: "gone", printKey: "k", label: "KM00009 · Deleted Buyer" }),
      move("r", "receive", "s1", "c1", 100, { label: "should not show" }),
    ],
    { quotes: [{ id: "q1", number: "KM00001", buyer: "New Name" }] },
  );
  const rows = history(st).days.flatMap((d) => d.rows);
  const by = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.equal(by.b.order, "KM00001 \u00b7 New Name");
  assert.equal(by.c.order, "KM00009 \u00b7 Deleted Buyer");
  assert.equal(by.r.order, "", "only Used and Restored rows name an order");
});

test("History: search, spool, kind and date range narrow the rows; a filter that hides everything says no-match", () => {
  const st = stateWith([
    move("a", "receive", "s1", "c1", 1000, { at: "2026-12-05T08:00:00.000Z" }),
    move("b", "consume", "s1", "c2", -32, { at: "2026-12-06T09:30:00.000Z", quoteId: "q1", printKey: "k", label: "KM00001 · Ana" }),
    move("c", "receive", "s2", "gone", 500, { at: "2026-12-07T09:30:00.000Z", materialName: "PETG", colorName: "Teal" }),
  ]);
  const ids = (h) => h.days.flatMap((d) => d.rows.map((r) => r.id)).sort();
  assert.deepEqual(ids(history(st, { histSearch: "ana" })), ["b"]);
  assert.deepEqual(ids(history(st, { histSearch: "teal" })), ["c"]);
  assert.deepEqual(ids(history(st, { histSearch: "used" })), ["b"]);
  assert.deepEqual(ids(history(st, { histSpool: "s2" })), ["c"]);
  assert.deepEqual(ids(history(st, { histKind: "receive" })), ["a", "c"]);
  assert.deepEqual(ids(history(st, { histFrom: "2026-12-06" })), ["b", "c"]);
  assert.deepEqual(ids(history(st, { histTo: "2026-12-06" })), ["a", "b"]);
  assert.deepEqual(ids(history(st, { histFrom: "2026-12-06", histTo: "2026-12-06" })), ["b"]);
  assert.deepEqual(ids(history(st, { histFrom: "garbage" })), ["a", "b", "c"], "a malformed date filters nothing");
  const none = history(st, { histSearch: "zzz" });
  assert.deepEqual(none.empty, { kind: "no-match" });
  assert.equal(none.shown, 0);
  assert.equal(none.total, 3);
  assert.deepEqual(history(stateWith([])).empty, { kind: "none" });
  assert.deepEqual(history(st).spools.map((s) => s.name), ["PETG", "PLA"], "the spool filter lists spools by name");
});

test("History: a removed library color still reads from the movement and is flagged", () => {
  const st = stateWith([move("a", "receive", "s1", "ghost", 100, { materialName: "PLA", colorName: "Ghost", hex: "#abcdef" })]);
  const r = history(st).days[0].rows[0];
  assert.equal(r.removedColor, true);
  assert.equal(r.colorName, "Ghost");
  assert.equal(r.hex, "#abcdef");
  const live = history(stateWith([move("a", "receive", "s1", "c1", 100)])).days[0].rows[0];
  assert.equal(live.removedColor, false);
  assert.equal(live.colorName, "Red", "names follow the live library");
  assert.equal(live.materialName, "PLA");
});

test("History: movements with the same time keep append order, newest last-written first", () => {
  const at = "2026-12-06T10:00:00.000Z";
  const st = stateWith([
    move("a", "receive", "s1", "c1", 1, { at }),
    move("b", "receive", "s1", "c1", 2, { at }),
  ]);
  assert.deepEqual(history(st).days[0].rows.map((r) => r.id), ["b", "a"]);
});
