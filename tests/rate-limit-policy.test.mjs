import test from "node:test";
import assert from "node:assert/strict";
import {
  ATTEMPT_STATE_SQL,
  MAX_FAILURES,
  RECORD_FAILURE_SQL,
  WINDOW_MS,
  attemptKey,
  clientAddress,
  isBlocked,
  retryAfterSeconds,
} from "../lib/rate-limit.mjs";

/* The routes receive real Headers objects, so the helpers are exercised against
   them rather than against a hand-rolled stand-in that could hide a case. */
function headers(pairs) {
  const h = new Headers();
  for (const [name, value] of Object.entries(pairs)) h.set(name, value);
  return h;
}

test("a visitor cannot choose the address they are counted against", () => {
  /* A proxy that appends leaves the address it saw last. Reading the first
     entry would let a caller prepend a fake one and escape the limit. */
  const forged = headers({ "x-forwarded-for": "1.2.3.4, 203.0.113.9" });
  assert.equal(clientAddress(forged), "203.0.113.9");
  assert.equal(attemptKey(forged), "ip:203.0.113.9");
});

test("the proxy chain is read from the end, skipping empty entries", () => {
  assert.equal(clientAddress(headers({ "x-forwarded-for": "1.2.3.4, , 5.6.7.8 ," })), "5.6.7.8");
  assert.equal(clientAddress(headers({ "x-forwarded-for": "  " })), "");
});

test("Vercel's own header wins over a forwardable one", () => {
  /* Vercel overwrites x-forwarded-for, but x-vercel-forwarded-for is the copy
     that survives a proxy stacked on top of Vercel. */
  const h = headers({
    "x-vercel-forwarded-for": "203.0.113.9",
    "x-forwarded-for": "10.0.0.1",
    "x-real-ip": "10.0.0.2",
  });
  assert.equal(clientAddress(h), "203.0.113.9");
});

test("a self-hosted proxy can supply x-real-ip", () => {
  const h = headers({ "x-forwarded-for": "", "x-real-ip": "198.51.100.7" });
  assert.equal(clientAddress(h), "198.51.100.7");
});

test("a request with no address shares one bucket instead of escaping the limit", () => {
  assert.equal(clientAddress(headers({})), "");
  assert.equal(attemptKey(headers({})), "ip:unknown");
});

test("the limit trips at the configured failure count, not before", () => {
  assert.equal(MAX_FAILURES, 12);
  assert.equal(isBlocked(0), false);
  assert.equal(isBlocked(MAX_FAILURES - 1), false);
  assert.equal(isBlocked(MAX_FAILURES), true);
  assert.equal(isBlocked(MAX_FAILURES + 1), true);
});

test("a count read back from Postgres as text still blocks", () => {
  /* pg returns bigint and sometimes integer columns as strings, so the guard
     must not rely on the value already being a number. */
  assert.equal(isBlocked("12"), true);
  assert.equal(isBlocked("3"), false);
});

test("Retry-After is a positive whole number of seconds", () => {
  assert.equal(retryAfterSeconds(3.2), 4);
  assert.equal(retryAfterSeconds("2"), 2);
  assert.equal(retryAfterSeconds(0), 1);
  assert.equal(retryAfterSeconds(-5), 1);
  assert.equal(retryAfterSeconds(null), 1);
  assert.equal(retryAfterSeconds(""), 1);
});

test("the window is one minute", () => {
  assert.equal(WINDOW_MS, 60_000);
});

test("the recorded window matches the limit the code enforces", () => {
  /* The statements carry the window as a bound parameter; the caller passes
     WINDOW_MS / 1000. Pinning this stops the SQL and the policy drifting apart. */
  assert.match(RECORD_FAILURE_SQL, /make_interval\(secs => \$2\)/);
  assert.match(ATTEMPT_STATE_SQL, /reset_at > now\(\)/);
});
