import test from "node:test";
import assert from "node:assert/strict";
import { buildPublicOrder } from "../lib/public-order.mjs";

const today = "2026-11-19";

function order(overrides) {
  return buildPublicOrder(
    {
      name: "Ada",
      contact: "09170000000",
      address: "12 Rizal, Manila",
      neededBy: "2026-11-24",
      ...overrides,
    },
    today,
    "qtest",
    "2026-11-19T07:00:00.000Z",
  );
}

test("a public order stores the needed date as the delivery date", () => {
  const built = order();
  assert.equal(built.ok, true);
  assert.equal(built.quote.buyer, "Ada");
  assert.equal(built.quote.contact, "09170000000");
  assert.equal(built.quote.address, "12 Rizal, Manila");
  assert.equal(built.quote.date, today);
  assert.equal(built.quote.deliveryDate, "2026-11-24");
  assert.equal(built.quote.orderStatus, "Pending");
  assert.equal(built.quote.number, "");
  assert.deepEqual(built.quote.lines, []);
});

test("name, contact, address, and a real date are required", () => {
  assert.equal(order({ name: "  " }).ok, false);
  assert.equal(order({ contact: "" }).ok, false);
  assert.equal(order({ address: "\n" }).ok, false);
  assert.equal(order({ neededBy: "tomorrow" }).ok, false);
  assert.equal(order({ neededBy: "2026-02-31" }).ok, false);
  assert.match(order({ neededBy: "2026-11-18" }).message, /already passed/);
});
