import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { MAX_FAILURES, attemptKey, recordAttempt } from "../lib/rate-limit.mjs";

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
