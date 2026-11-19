import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  ATTEMPT_STATE_SQL,
  MAX_FAILURES,
  RECORD_FAILURE_SQL,
  SWEEP_SQL,
  WINDOW_MS,
  isBlocked,
  retryAfterSeconds,
} from "../lib/rate-limit.mjs";

/* A typo in the SQL would not fail the pure-logic tests but would lock the shop
   out in production, so the real statements run against Postgres here. PGlite is
   the same engine the app already uses locally and needs no setup. */
const { PGlite } = await import("@electric-sql/pglite");
const migration = await readFile("migrations/004_create_auth_attempts.sql", "utf8");

const db = await new PGlite();
await db.exec("create table if not exists app_state (id text primary key, payload jsonb not null)");
await db.exec(migration);

async function read(key) {
  const { rows } = await db.query(ATTEMPT_STATE_SQL, [key]);
  return rows[0] ?? null;
}

async function record(key) {
  const { rows } = await db.query(RECORD_FAILURE_SQL, [key, WINDOW_MS / 1000]);
  return rows[0] ?? null;
}

test("the migration applies cleanly", async () => {
  const { rows } = await db.query("select count(*)::int as n from auth_attempts");
  assert.equal(rows[0].n, 0);
});

test("a first failure is recorded with a window in the future", async () => {
  const row = await record("ip:first");
  assert.equal(Number(row.failures), 1);
  assert.ok(Number(row.retry_after) >= 1, "retry_after should be a positive second count");

  const state = await read("ip:first");
  assert.equal(Number(state.failures), 1);
});

test("repeat failures accumulate in one statement", async () => {
  for (let i = 0; i < 4; i++) await record("ip:accumulate");
  const state = await read("ip:accumulate");
  assert.equal(Number(state.failures), 4);
});

test("a count read from Postgres blocks exactly at the limit", async () => {
  for (let i = 0; i < MAX_FAILURES; i++) await record("ip:limit");
  const state = await read("ip:limit");
  /* pg and PGlite may hand back a string; isBlocked must still be right. */
  assert.equal(isBlocked(state.failures), true);
});

test("an expired window is ignored by the read and restarts at one", async () => {
  /* Age the row instead of waiting a real minute. The read must not see it, and
     the next failure must replace it rather than add to it. */
  await record("ip:expired");
  await record("ip:expired");
  await db.query("update auth_attempts set reset_at = now() - interval '1 second' where key = $1", ["ip:expired"]);

  assert.equal(await read("ip:expired"), null);

  const fresh = await record("ip:expired");
  assert.equal(Number(fresh.failures), 1);
});

test("a stale window is swept, and a live one is kept", async () => {
  await record("ip:old");
  await db.query("update auth_attempts set reset_at = now() - interval '2 hours' where key = $1", ["ip:old"]);
  await record("ip:live");

  await db.query(SWEEP_SQL);

  const { rows } = await db.query("select key from auth_attempts where key in ('ip:old','ip:live')");
  const kept = rows.map((r) => r.key);
  assert.ok(!kept.includes("ip:old"), "the expired row should be swept");
  assert.ok(kept.includes("ip:live"), "a live window must survive the sweep");
});

test("Retry-After from a real row is whole seconds inside the window", async () => {
  const row = await record("ip:retry");
  const seconds = retryAfterSeconds(row.retry_after);
  assert.ok(Number.isInteger(seconds));
  assert.ok(seconds >= 1 && seconds <= 61, `out of window: ${seconds}`);
});

test("a key that was never seen has no row to block on", async () => {
  assert.equal(await read("ip:never-seen"), null);
});

test.after(async () => { await db.close(); });
