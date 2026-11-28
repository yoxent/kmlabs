# kmlabs

## Getting it running

```powershell
npm install
npm run dev
```

`npm run dev` builds the shop markup, CSS, and client script from
`webapp/index.html`, then starts Next.js on http://localhost:3000.

Local dev uses an in-memory PGlite database unless `POSTGRES_URL` is set, so the
app runs with no setup and loses its data when the process stops. Set the
variables in `.env.example` to point at Supabase instead.

## Working on in-memory PGlite instead of the live shop

`.env.local` points at the real database, so `npm run dev` writes to real orders.
Any change that can destroy data — a merge rule, a migration, a save path — has
to be tried somewhere else first.

```powershell
npm run db:copy   # read-only copy of the real record (optional, see below)
npm run pg:dev    # PGlite on :3999, beside the normal dev server
```

Open http://localhost:3999 and unlock with the code `test`. Your normal
`npm run dev` on :3000 keeps running untouched.

`db:copy` is optional. Without it the copy starts empty — fine for a save path or
a merge rule. With it the copy loads your real orders, which is what a costing or
display change needs to be checked against. Re-run it whenever you want fresh
data; `npm run pg:fresh` rebuilds and reseeds in one step.

Nothing in the copy can reach the live shop. It runs in its own directory
(`.pglite-dev/`) with its own `.env.local` that has `POSTGRES_URL=` **empty** —
which is exactly what makes `lib/db.ts` open PGlite instead of Postgres. The
directory is needed because Next refuses a second dev server in the same project
(it keeps a lock under `.next/dev`), and because `.env.local` is always loaded.

```
--fresh          rebuild the directory from scratch
--seed <file>    load a shop-copy.json at startup
--dir <path>     use a different directory
--port <n>       a different port
--sync           copy the working tree in and regenerate, then exit
```

### Editing code while `pg:dev` is running

`.pglite-dev/` is a **copy**, so changing a real file does not reach the server
running out of it. Refresh it without starting another server:

```powershell
npm run pg:sync
```

Next reloads the changed modules by itself. `--sync` deliberately leaves
`.env.local` alone: its value never changes, and rewriting it is the one way this
could ever point somewhere it should not.

**What survives a sync.** The in-memory database now outlives a recompile, because
`lib/db.ts` caches it on `globalThis` instead of a module variable. It did not
always: `next dev` re-evaluates `lib/` on a server-side recompile, the cache went
with it, and the seed loaded again — so a sync that touched `lib/` silently reset
the shop to `test-data/shop-copy.json` and lost any save made since startup. Fixed
2026-11-29.

Two things still start a new database, and both say so:

- **stopping the process** (`Ctrl+C`, a laptop restart), then `pg:dev` re-seeds
  from whatever `test-data/shop-copy.json` holds
- **`pg:fresh`**, which rebuilds the directory and reseeds

So: changes made while testing persist across code edits, but not across a server
restart. If an experiment must survive that, export it or re-run `db:copy`.

Prefer this over starting a second copy on another port, which rebuilds the whole
directory and leaves a stray server behind.

Pass these through `node scripts/pglite-dev.mjs …` when you need more than the
two npm scripts offer.

Data lives in the process, so a restart empties it. `--seed` reloads the copy.

### The Dev mode badge

A server with no `POSTGRES_URL` shows a **Dev mode · test data** badge in the
top-left corner. That covers `npm run pg:dev` and also a main-directory `npm run
dev` with the URL unset — both are on the in-memory database, so neither is the
live shop. The live server shows nothing.

`app/page.tsx` reads `resolveDatabaseUrl()` on the server, per request, so the
badge follows the database the server actually opened rather than how it was
built. That is the honest signal: a build-time flag would say "dev" on a
production build that happens to point at Postgres.

### Verify it is isolated before trusting it

A PGlite instance starts at **revision 0 with no orders**; the live shop has real
orders and a high revision. If the copy shows your real orders and revision, it
found `.env.local`, and you are about to edit production. Check this before
writing anything.

### The guard

`.cursor/hooks/guard-live-db.mjs` blocks shell commands that would write to the
live shop: API writes on :3000, SQL mutations using `.env.local` credentials, and
data-changing scripts run against it. Reads, `:3999`, `npm test`, and migrations
pass through.

**It needs no setup.** `beforeShellExecution` in `.cursor/hooks.json` runs it on
every command Cursor issues, so `npm run pg:dev` neither starts it nor checks it.

Its tests are part of `npm test`, and are the only thing to run when changing the
hook:

```powershell
npm run guard:test   # just the guard, for a faster loop
```

They live in `tests/guard-live-db.test.mjs` and drive the real script through its
real protocol, so a rule that stops matching fails the suite rather than leaving
the shop quietly unprotected. A guard nobody would notice failing is worse than
none, because it is trusted.

## Database migrations

```powershell
npm run migrate
```

Run this **only when you add a migration or pull one down** — not on every
restart. Applied files are recorded in `schema_migrations` and skipped by name, so
re-running is a no-op.

Use `npm run migrate` rather than `node scripts/migrate.mjs`: plain Node does not
read `.env.local`, so the bare command finds no database and reports
"nothing to do" without doing anything.

On Vercel the migration is part of `npm run build`, and a failed migration fails
the build instead of deploying code that expects a schema it does not have.

## Tests

```powershell
npm test
```

## Access

The shop is gated by one shared code, `KMLABS_ACCESS_CODE`. The browser sends it
once to `POST /api/session` and then holds an HttpOnly session cookie; the code is
never stored in the browser. Unlocking with Trust this device stretches the
session from 12 hours to 30 days. See `AGENTS.md` for the full model.

## Multiple devices

The shop's data is one shared record, so more than one device can have it open at
once. A few things follow from that:

- the page checks for another machine's changes every 3 seconds and applies them
  when you are not mid-edit
- a save from a device that is behind merges rather than overwrites, and a deleted
  product stays deleted
- opening an order someone else has open shows a warning, not a block

Two devices editing the same value at the same moment still resolves to whichever
saved last. That is a known gap, written up with the decisions it needs in
`docs/deferred-edit-conflicts.md`.
