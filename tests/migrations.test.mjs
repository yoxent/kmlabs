import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";

/* Migrations are SQL that runs once, on the live database, by hand. A syntax error
   or a file that needs the wrong engine is found at that moment, in front of the
   owner, with the schema half-changed and nothing to roll it back. This applies
   every file to a fresh in-memory PGlite — the engine the sandbox and the dev path
   already use — so a broken file fails in `npm test` before `npm run migrate` is
   typed. A broken 011 is the case this exists for.

   Two passes, because the two runners differ: `scripts/migrate.mjs` records each
   name in `schema_migrations` and skips it next time, while `lib/db.ts` runs every
   file on every fresh start with no tracker. The second pass is that dev shape, so
   a file that cannot run twice fails here too. */

const { PGlite } = await import("@electric-sql/pglite");
const DIR = new URL("../migrations/", import.meta.url);

async function migrationFiles() {
  return (await readdir(DIR)).filter((name) => name.endsWith(".sql")).sort();
}

/* The runner `scripts/migrate.mjs` uses: a tracker table, one transaction per file,
   the name recorded only when the file applied. */
async function applyTracked(db, files) {
  await db.exec(
    "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
  );
  const applied = [];
  for (const file of files) {
    try {
      await db.exec("begin");
      await db.exec(await readFile(new URL(file, DIR), "utf8"));
      await db.query("insert into schema_migrations (name) values ($1)", [file]);
      await db.exec("commit");
    } catch (error) {
      await db.exec("rollback").catch(() => {});
      throw new Error(file + " did not apply: " + error.message);
    }
    applied.push(file);
  }
  return applied;
}

test("every migration applies in order on a fresh database", async () => {
  const files = await migrationFiles();
  assert.ok(files.length > 0, "migrations/ holds SQL files");

  /* The sorted list IS the run order, so a name that sorts away from its number
     would run out of order: three digits hold until 999, and `100` sorts before
     `11`. A shared number is the same fault. */
  const numbers = files.map((name) => Number((name.match(/^(\d+)_/) || [])[1]));
  assert.ok(numbers.every((n) => Number.isFinite(n)), "every file starts with a number");
  assert.deepEqual(numbers.slice().sort((a, b) => a - b), numbers, "filename order is numeric order");
  assert.equal(new Set(numbers).size, files.length, "no two files share a number");

  const db = await new PGlite();
  try {
    const applied = await applyTracked(db, files);
    assert.deepEqual(applied, files, "every file ran once, in order");

    const tables = (await db.query(
      "select tablename from pg_tables where schemaname = 'public'",
    )).rows.map((row) => row.tablename);
    for (const name of ["app_state", "quote_counter", "auth_attempts", "auth_sessions", "edit_claims"]) {
      assert.ok(tables.includes(name), "the database has " + name);
    }

    /* The dev path runs every file again on the next fresh start, with nothing
       recorded, so each one has to be safe to re-apply. */
    for (const file of files) {
      try {
        await db.exec(await readFile(new URL(file, DIR), "utf8"));
      } catch (error) {
        throw new Error(file + " cannot run twice, and a fresh start runs it: " + error.message);
      }
    }
    const tracked = (await db.query("select count(*)::int as n from schema_migrations")).rows[0].n;
    assert.equal(tracked, files.length, "the tracker still holds one row per file");
  } finally {
    await db.close();
  }
});
