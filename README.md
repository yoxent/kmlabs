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
