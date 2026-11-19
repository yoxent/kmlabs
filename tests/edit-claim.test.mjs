import test from "node:test";
import assert from "node:assert/strict";
import {
  CLAIM_REFRESH_MS,
  CLAIM_TTL_MS,
  claimIsLive,
  claimWarning,
  liveClaims,
  otherDevices,
} from "../lib/edit-claim.mjs";

/* This is a warning, not a lock, and that distinction is the whole design. A
   lock's failure mode is a record nobody can open again because one laptop slept
   mid-edit. These pin the rule that stops that: a claim stops counting on its own,
   without anyone having to clean up. */
const now = Date.parse("2026-11-19T14:00:00Z");
const ago = (ms) => new Date(now - ms).toISOString();

test("a fresh claim counts and an expired one does not", () => {
  assert.equal(claimIsLive(ago(1000), now), true);
  assert.equal(claimIsLive(ago(CLAIM_TTL_MS + 1), now), false);
});

test("a claim expires on its own, so a sleeping laptop cannot strand an order", () => {
  /* The exact failure a real lock would have, and the reason this is not one. */
  const stale = [{ device_id: "laptop", label: "Ana", seen_at: ago(CLAIM_TTL_MS + 60_000) }];
  assert.deepEqual(liveClaims(stale, now), []);
});

test("the TTL is longer than the refresh, so a live page never flickers out", () => {
  assert.ok(CLAIM_TTL_MS > CLAIM_REFRESH_MS);
  /* Comfortably longer, not just barely: a missed heartbeat must not blink the
     other person's warning off and on. */
  assert.ok(CLAIM_TTL_MS >= CLAIM_REFRESH_MS * 3);
});

test("this device is not told about itself", () => {
  const rows = [
    { device_id: "me", label: "Me", seen_at: ago(1000) },
    { device_id: "them", label: "Ana", seen_at: ago(1000) },
  ];
  assert.deepEqual(otherDevices(rows, "me", now), [{ deviceId: "them", label: "Ana" }]);
});

test("a stale claim from another device does not warn anyone", () => {
  const rows = [{ device_id: "them", label: "Ana", seen_at: ago(CLAIM_TTL_MS + 1) }];
  assert.deepEqual(otherDevices(rows, "me", now), []);
});

test("the warning names the people, not the ids", () => {
  assert.equal(claimWarning([{ label: "Ana" }]), "Ana has this order open.");
  assert.equal(
    claimWarning([{ label: "Ana" }, { label: "Ben" }]),
    "Ana and Ben have this order open.",
  );
});

test("the warning still reads correctly with no label or many devices", () => {
  assert.equal(claimWarning([{ label: "" }]), "another device has this order open.");
  assert.equal(
    claimWarning([{ label: "Ana" }, { label: "Ben" }, { label: "Cy" }]),
    "Ana and 2 others have this order open.",
  );
});

test("no other device means no warning at all", () => {
  assert.equal(claimWarning([]), "");
  assert.equal(claimWarning(undefined), "");
});

test("a claim with an unreadable time is treated as gone, not as live forever", () => {
  /* Erring toward "not live" is right here: the cost is a missing warning, while
     erring the other way would show a warning nobody can dismiss. */
  assert.equal(claimIsLive("not a date", now), false);
  assert.equal(claimIsLive(null, now), false);
});

test("junk rows are dropped rather than thrown on", () => {
  const rows = [null, { device_id: 42, seen_at: ago(1000) }, { device_id: "ok", seen_at: ago(1000) }];
  assert.deepEqual(liveClaims(rows, now).map((r) => r.device_id), ["ok"]);
});
