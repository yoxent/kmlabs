import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { MAX_FAILURES, attemptKey, recordAttempt } from "../lib/rate-limit.mjs";
import { checkGateRefusal, sessionLookup } from "../lib/session.mjs";

/* End to end against a real Postgres (PGlite, the same engine the app uses
   locally): the real statements run through the real policy helper with the
   database injected, so the wiring is exercised without a TypeScript build. */
const { PGlite } = await import("@electric-sql/pglite");
const db = await new PGlite();
await db.exec(await readFile("migrations/004_create_auth_attempts.sql", "utf8"));

const run = async (text, params = []) => (await db.query(text, params)).rows;

/* What requireCode does for one failed attempt, keyed the way a route keys it. */
function fail(address) {
  return recordAttempt(run, attemptKey(new Headers({ "x-vercel-forwarded-for": address })));
}

test("a failure below the limit is recorded and reported as not blocked", async () => {
  const first = await fail("203.0.113.10");
  assert.deepEqual(first, { blocked: false, retryAfter: 0 });
});

/* The boot asks the shop whether this device is signed in. Two answers used to be
   folded together and both were wrong.

   The first: a store that could not answer was read as "no session". The boot
   treats 401 and 403 as the server's word that the session is gone, so one failed
   query showed a signed-in device the public order form. This copy has no
   `auth_sessions` table, which is the cheapest way to make the real statement
   fail. */
test("a store that cannot answer is asked again, not read as a sign-out", async () => {
  const found = await sessionLookup(run, "a-token-hash");
  assert.deepEqual(found, { role: null, failed: true }, "the failure is named, not hidden");

  const refusal = checkGateRefusal({ supplied: "", lookupFailed: found.failed });
  assert.equal(refusal.status, 503, "a store that could not answer is retried");
  assert.equal(refusal.retryAfter, 2, "and it says how soon");
  assert.equal(refusal.counts, false, "a broken query is not a guess");
});

/* The second: the boot's own question carries no code, so it is not a guess. It
   used to count, and twelve page loads inside one minute blocked the shop's own
   devices with 429. */
test("a refusal is counted only when the request carried a code", () => {
  const bare = checkGateRefusal({ supplied: "" });
  assert.equal(bare.status, 401);
  assert.equal(bare.counts, false, "no code, nothing to guess with");

  const blank = checkGateRefusal({ supplied: "   " });
  assert.equal(blank.counts, false, "whitespace is not a code");

  const guessed = checkGateRefusal({ supplied: "wrong-code" });
  assert.equal(guessed.status, 401);
  assert.equal(guessed.counts, true, "a wrong code is what the counter is for");
});

test("a row reads as signed in, and an expired one as signed out", async () => {
  for (const name of ["005_create_auth_sessions.sql", "008_auth_sessions_role.sql"]) {
    await db.exec(await readFile("migrations/" + name, "utf8"));
  }
  await run(
    "insert into auth_sessions (token_hash, expires_at, role) values ($1, now() + interval '1 hour', $2)",
    ["live-hash", "eddyb"],
  );
  assert.deepEqual(await sessionLookup(run, "live-hash"), { role: "eddyb", failed: false });
  assert.deepEqual(await sessionLookup(run, "no-such-hash"), { role: null, failed: false });

  await run(
    "insert into auth_sessions (token_hash, expires_at, role) values ($1, now() - interval '1 second', 'kmlabs')",
    ["old-hash"],
  );
  assert.deepEqual(
    await sessionLookup(run, "old-hash"),
    { role: null, failed: false },
    "an expired row is a sign-out, not a broken store",
  );
});

test("guessing is refused after exactly the allowed number of tries", async () => {
  const address = "203.0.113.20";
  const results = [];
  for (let i = 0; i < MAX_FAILURES + 2; i++) results.push((await fail(address)).blocked);

  /* The attempt that reaches the limit is already blocked, so no more than
     MAX_FAILURES guesses are ever checked against the real code. */
  assert.equal(results.filter((b) => b === false).length, MAX_FAILURES - 1);
  assert.equal(results.at(-1), true);
});

test("a blocked address reports a usable wait in whole seconds", async () => {
  const address = "203.0.113.30";
  for (let i = 0; i < MAX_FAILURES + 1; i++) await fail(address);

  const blocked = await fail(address);
  assert.equal(blocked.blocked, true);
  assert.ok(Number.isInteger(blocked.retryAfter), "retryAfter must be a whole number");
  assert.ok(blocked.retryAfter >= 1 && blocked.retryAfter <= 61, `out of window: ${blocked.retryAfter}`);
});

test("a block on one address leaves other addresses alone", async () => {
  const blocked = "203.0.113.40";
  for (let i = 0; i < MAX_FAILURES + 2; i++) await fail(blocked);
  assert.equal((await fail(blocked)).blocked, true);

  /* A different visitor still gets counted normally, so one bad actor cannot
     deny the form to everyone. */
  assert.deepEqual(await fail("203.0.113.41"), { blocked: false, retryAfter: 0 });
});

test("an expired window restarts instead of staying blocked", async () => {
  const address = "203.0.113.50";
  for (let i = 0; i < MAX_FAILURES + 2; i++) await fail(address);
  assert.equal((await fail(address)).blocked, true);

  /* Age the row past its window rather than waiting a real minute. */
  await run("update auth_attempts set reset_at = now() - interval '1 second' where key = $1", [
    attemptKey(new Headers({ "x-vercel-forwarded-for": address })),
  ]);

  assert.deepEqual(await fail(address), { blocked: false, retryAfter: 0 });
});

test("requests with no address share one bucket instead of escaping the limit", async () => {
  const bare = () => recordAttempt(run, attemptKey(new Headers()));
  const results = [];
  for (let i = 0; i < MAX_FAILURES + 2; i++) results.push((await bare()).blocked);
  assert.equal(results.at(-1), true);
});

test.after(async () => { await db.close(); });
