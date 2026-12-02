import test from "node:test";
import assert from "node:assert/strict";
import {
  completeAllPrints,
  applyPrintCompletion,
  applyProductionPrints,
  normalizeCompletedPrints,
} from "../lib/domain-production-prints.mjs";
import { productionSetKey, productionEntryForSet } from "../lib/shop-model.mjs";

const KEY_A = "line1\u001fway1\u001fCase\u001f#000\u001fBlack\u001fmat1\u001f";
const KEY_B = "line1\u001fway1\u001fLid\u001f#000\u001fBlack\u001fmat1\u001f";
const KEY_OTHER = "line2\u001fway2\u001fCase\u001f#fff\u001fWhite\u001fmat1\u001f";

function quote(id, extras) {
  return Object.assign(
    {
      id: id,
      number: 1,
      productionStatus: "Pending",
      completedPrints: [],
      production: [],
      statusDates: {},
    },
    extras || {}
  );
}

test("normalizeCompletedPrints drops blanks and duplicates", () => {
  assert.deepEqual(normalizeCompletedPrints(["a", "", "a", "b", null]), ["a", "b"]);
  assert.deepEqual(normalizeCompletedPrints(null), []);
});

test("check adds keys, stamps set schedule to today, Pending→Started", () => {
  const q = quote("q1");
  const state = { quotes: [q], current: null };
  const result = applyProductionPrints(state, {
    checked: true,
    today: "2026-12-02",
    owners: [
      {
        quoteId: "q1",
        keys: [KEY_A],
        minutes: 45,
        allKeys: [KEY_A, KEY_B],
      },
    ],
  });
  assert.equal(result.ok, true);
  assert.deepEqual(q.completedPrints, [KEY_A]);
  assert.equal(q.productionStatus, "Started");
  assert.equal(q.statusDates.production.Started, "2026-12-02");
  const entry = productionEntryForSet(q, productionSetKey([KEY_A]));
  assert.ok(entry);
  assert.equal(entry.date, "2026-12-02");
  assert.equal(entry.minutes, 45);
});

test("last key checked sets Done and stamps Done date", () => {
  const q = quote("q1", {
    productionStatus: "Started",
    completedPrints: [KEY_A],
    statusDates: { production: { Started: "2026-12-01" } },
  });
  const state = { quotes: [q], current: null };
  applyProductionPrints(state, {
    checked: true,
    today: "2026-12-02",
    owners: [
      {
        quoteId: "q1",
        keys: [KEY_B],
        minutes: 10,
        allKeys: [KEY_A, KEY_B],
      },
    ],
  });
  assert.equal(q.productionStatus, "Done");
  assert.deepEqual(normalizeCompletedPrints(q.completedPrints).sort(), [KEY_A, KEY_B].sort());
  assert.equal(q.statusDates.production.Done, "2026-12-02");
  assert.equal(q.statusDates.production.Started, "2026-12-01");
});

test("uncheck on Done returns Started and clears that set schedule", () => {
  const setKey = productionSetKey([KEY_A]);
  const q = quote("q1", {
    productionStatus: "Done",
    completedPrints: [KEY_A, KEY_B],
    production: [{ id: "p1", date: "2026-12-01", minutes: 30, setKey: setKey }],
    statusDates: { production: { Started: "2026-12-01", Done: "2026-12-01" } },
  });
  const state = { quotes: [q], current: null };
  applyProductionPrints(state, {
    checked: false,
    today: "2026-12-02",
    owners: [
      {
        quoteId: "q1",
        keys: [KEY_A],
        minutes: 30,
        allKeys: [KEY_A, KEY_B],
      },
    ],
  });
  assert.equal(q.productionStatus, "Started");
  assert.deepEqual(q.completedPrints, [KEY_B]);
  assert.equal(productionEntryForSet(q, setKey), null);
});

test("By Color multi-owner: only keys in each quote allKeys land on that quote", () => {
  const q1 = quote("q1");
  const q2 = quote("q2");
  const state = { quotes: [q1, q2], current: null };
  const merged = [KEY_A, KEY_OTHER];
  applyProductionPrints(state, {
    checked: true,
    today: "2026-12-02",
    owners: [
      { quoteId: "q1", keys: merged, minutes: 20, allKeys: [KEY_A, KEY_B] },
      { quoteId: "q2", keys: merged, minutes: 15, allKeys: [KEY_OTHER] },
    ],
  });
  assert.deepEqual(q1.completedPrints, [KEY_A]);
  assert.deepEqual(q2.completedPrints, [KEY_OTHER]);
  assert.ok(productionEntryForSet(q1, productionSetKey([KEY_A])));
  assert.ok(productionEntryForSet(q2, productionSetKey([KEY_OTHER])));
});

test("open draft mirrors completed prints and status when ids match", () => {
  const q = quote("q1");
  const draft = {
    id: "q1",
    completedPrints: [],
    productionStatus: "Pending",
    statusDates: {},
    production: [],
  };
  const state = { quotes: [q], current: draft };
  applyProductionPrints(state, {
    checked: true,
    today: "2026-12-02",
    owners: [
      { quoteId: "q1", keys: [KEY_A], minutes: 5, allKeys: [KEY_A] },
    ],
  });
  assert.deepEqual(draft.completedPrints, [KEY_A]);
  assert.equal(draft.productionStatus, "Done");
  assert.equal(draft.statusDates.production.Done, "2026-12-02");
  assert.ok(Array.isArray(draft.production));
  assert.equal(draft.production.length, 1);
});

test("completeAllPrints ticks every key and is idempotent", () => {
  const q = quote("q1");
  assert.equal(completeAllPrints(q, [KEY_A, KEY_B]), true);
  assert.deepEqual(q.completedPrints, [KEY_A, KEY_B]);
  assert.equal(completeAllPrints(q, [KEY_A, KEY_B]), false);
});

test("applyPrintCompletion alone promotes Pending when any print is done", () => {
  const q = quote("q1", { completedPrints: [KEY_A] });
  applyPrintCompletion(q, [KEY_A, KEY_B], "2026-12-02");
  assert.equal(q.productionStatus, "Started");
  assert.equal(q.statusDates.production.Started, "2026-12-02");
});
