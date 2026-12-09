import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { calendarView } from "../lib/view-calendar.mjs";

function sampleQuote(overrides) {
  return {
    id: "q1",
    number: "KM00001",
    buyer: "Ada",
    payStatus: "Pending",
    orderStatus: "Quote Sent",
    deliveryStatus: "Pending",
    productionStatus: "Pending",
    deliveryDate: "2026-12-15",
    production: [{ date: "2026-12-10", minutes: 120, setKey: "" }],
    lines: [{ name: "Case", qty: 1 }],
    ...overrides,
  };
}

function sampleState(quotes) {
  return {
    quotes: quotes || [sampleQuote()],
    inputs: { capacityHoursPerDay: 8 },
  };
}

test("view-calendar exports only calendarView", async () => {
  const src = await readFile(new URL("../lib/view-calendar.mjs", import.meta.url), "utf8");
  const exports = [...src.matchAll(/^export (?:async )?(?:function|const|let|var|class) ([A-Za-z0-9_$]+)/gm)].map(
    (m) => m[1],
  );
  assert.deepEqual(exports, ["calendarView"]);
});

test("module source has no DOM APIs", async () => {
  const src = await readFile(new URL("../lib/view-calendar.mjs", import.meta.url), "utf8");
  /* Strip user-facing copy so "heads-up window" is not a false positive. */
  const code = src.replace(/"[^"]*"/g, '""').replace(/'[^']*'/g, "''");
  assert.doesNotMatch(code, /\bdocument\b/);
  assert.doesNotMatch(code, /\bwindow\b/);
  assert.doesNotMatch(code, /\binnerHTML\b/);
});

test("title and grid cover the viewed month", () => {
  const snap = calendarView(sampleState(), {
    year: 2026,
    month: 11,
    todayIso: "2026-12-04",
  });
  assert.equal(snap.titleLabel, "December 2026");
  assert.equal(snap.month, 11);
  assert.equal(snap.year, 2026);
  assert.ok(snap.days.length >= 28);
  assert.equal(snap.dow.length, 7);
  const mid = snap.days.find((d) => d.iso === "2026-12-15");
  assert.ok(mid);
  assert.equal(mid.inMonth, true);
  assert.ok(mid.events.some((e) => e.kind === "delivery" && e.quoteId === "q1"));
});

test("production chips land on booked days with load labels", () => {
  const snap = calendarView(sampleState(), {
    year: 2026,
    month: 11,
    todayIso: "2026-12-04",
  });
  const day = snap.days.find((d) => d.iso === "2026-12-10");
  assert.ok(day);
  assert.ok(day.events.some((e) => e.kind === "production"));
  assert.match(day.loadLabel, /\/ /);
});

test("today and out-of-month flags", () => {
  const snap = calendarView(sampleState([]), {
    year: 2026,
    month: 11,
    todayIso: "2026-12-04",
  });
  const today = snap.days.find((d) => d.iso === "2026-12-04");
  assert.equal(today.isToday, true);
  const out = snap.days.find((d) => !d.inMonth);
  assert.ok(out);
});

test("paid chips outrank pending on the same day", () => {
  const snap = calendarView(
    sampleState([
      sampleQuote({ id: "pending", buyer: "Zoe", payStatus: "Pending", deliveryDate: "2026-12-20", production: [] }),
      sampleQuote({
        id: "paid",
        buyer: "Amy",
        payStatus: "Fully Paid",
        deliveryDate: "2026-12-20",
        production: [],
      }),
    ]),
    { year: 2026, month: 11, todayIso: "2026-12-04" },
  );
  const day = snap.days.find((d) => d.iso === "2026-12-20");
  const deliveries = day.events.filter((e) => e.kind === "delivery");
  assert.equal(deliveries[0].quoteId, "paid");
  assert.equal(deliveries[0].payClass, "k-paid");
  assert.equal(deliveries[1].quoteId, "pending");
});

test("completed delivery is done and not draggable", () => {
  const snap = calendarView(
    sampleState([
      sampleQuote({
        id: "done",
        deliveryStatus: "Delivered",
        orderStatus: "Completed",
        deliveryDate: "2026-12-08",
        production: [],
      }),
    ]),
    { year: 2026, month: 11, todayIso: "2026-12-04" },
  );
  const ev = snap.days.find((d) => d.iso === "2026-12-08").events[0];
  assert.equal(ev.done, true);
  assert.equal(ev.draggable, false);
});

/* §10: delivering an order says the parcel left, not that the printing
   finished. A gear chip belongs to its own track, so a reprint still open stays
   undone while the delivery chip is struck through. */
test("a delivered order does not mark its production days done", () => {
  const snap = calendarView(
    sampleState([
      sampleQuote({
        id: "del-food",
        deliveryStatus: "Delivered",
        deliveryDate: "2026-12-08",
        production: [{ date: "2026-12-10", minutes: 60, setKey: "" }],
      }),
    ]),
    { year: 2026, month: 11, todayIso: "2026-12-04" },
  );
  const delivery = snap.days
    .find((d) => d.iso === "2026-12-08")
    .events.find((e) => e.kind === "delivery" && e.quoteId === "del-food");
  const prod = snap.days
    .find((d) => d.iso === "2026-12-10")
    .events.find((e) => e.kind === "production" && e.quoteId === "del-food");
  assert.equal(delivery.done, true, "the delivery chip is finished by Delivered");
  assert.equal(prod.done, false, "delivery is not proof the printing finished");
});

test("production Done finishes the gear chip on its own track", () => {
  const snap = calendarView(
    sampleState([sampleQuote({ productionStatus: "Done" })]),
    { year: 2026, month: 11, todayIso: "2026-12-04" },
  );
  const prod = snap.days
    .find((d) => d.iso === "2026-12-10")
    .events.find((e) => e.kind === "production");
  assert.equal(prod.done, true);
});

test("intro matches vanilla heads-up window wording", () => {
  const snap = calendarView(sampleState([]), {
    year: 2026,
    month: 11,
    todayIso: "2026-12-04",
  });
  assert.match(snap.intro, /heads-up window/);
  assert.doesNotMatch(snap.intro, /heads-up period/);
});

test("production setKey tooltips use injected lineColorPieces + piecePrintKey", () => {
  const printKey = [
    "line-1",
    "way-1",
    "Case",
    "#111111",
    "Black",
    "mat-1",
    "",
  ].join("\u001f");
  const snap = calendarView(
    sampleState([
      sampleQuote({
        id: "q-set",
        buyer: "Set Buyer",
        deliveryDate: "2026-12-20",
        production: [{ date: "2026-12-10", minutes: 60, setKey: printKey }],
        lines: [{ id: "line-1", name: "Case", qty: 1 }],
      }),
    ]),
    {
      year: 2026,
      month: 11,
      todayIso: "2026-12-04",
      lineColorPieces: () => [
        {
          lineId: "line-1",
          wayId: "way-1",
          part: "Case",
          hex: "#111111",
          name: "Black",
          materialId: "mat-1",
          text: "",
        },
      ],
    },
  );
  const day = snap.days.find((d) => d.iso === "2026-12-10");
  const prod = day.events.find((e) => e.kind === "production");
  assert.match(prod.title, /Case · Black/);
});

test("a renamed colour shows its live name in the set tooltip, and the stored key still matches", () => {
  const printKey = [
    "line-1",
    "way-1",
    "Case",
    "#111111",
    "Black",
    "mat-1",
    "",
  ].join("\u001f");
  const snap = calendarView(
    sampleState([
      sampleQuote({
        id: "q-rename",
        deliveryDate: "2026-12-20",
        production: [{ date: "2026-12-10", minutes: 60, setKey: printKey }],
        lines: [{ id: "line-1", name: "Case", qty: 1 }],
      }),
    ]),
    {
      year: 2026,
      month: 11,
      todayIso: "2026-12-04",
      lineColorPieces: () => [
        {
          lineId: "line-1",
          wayId: "way-1",
          part: "Case",
          hex: "#111111",
          name: "Black",
          materialId: "mat-1",
          colorId: "c1",
          text: "",
        },
      ],
      findFilament: (id) => (id === "mat-1"
        ? { id: "mat-1", colors: [{ id: "c1", name: "Forest Charcoal", hex: "#101010" }] }
        : null),
    },
  );
  const prod = snap.days.find((d) => d.iso === "2026-12-10").events.find((e) => e.kind === "production");
  assert.match(prod.title, /Case · Forest Charcoal/, "the tooltip names the library's current colour");
  assert.doesNotMatch(prod.title, /Black/);
});

test("without lineColorPieces, setKey tooltips stay empty rather than inventing colors", () => {
  const snap = calendarView(
    sampleState([
      sampleQuote({
        id: "q-set",
        production: [{ date: "2026-12-10", minutes: 60, setKey: "some-key" }],
        lines: [{ name: "Case", colors: [{ name: "Red", hex: "#f00" }] }],
      }),
    ]),
    { year: 2026, month: 11, todayIso: "2026-12-04" },
  );
  const prod = snap.days.find((d) => d.iso === "2026-12-10").events.find((e) => e.kind === "production");
  assert.doesNotMatch(prod.title, /Case · Red/);
});
