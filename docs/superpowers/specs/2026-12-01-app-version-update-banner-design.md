# App version update banner

Date: 2026-12-01
Status: approved

## Problem

A tab left open across a deploy keeps running the old client script. Shop data
can still sync via revision polling, so the UI looks alive while buttons and
cost math may already disagree with the server. There is no signal that a full
refresh is needed.

`app_state` revision answers “did shop data move?” It must not double as “did
the app build change?”

## Goal

When the running page’s client build is older than the deployment serving
`/api/state/stamp`, show a short clickable line in the topbar middle:

**Update available — refresh**

Clicking it reloads the page so the user picks up the new script. Never
auto-reload (that would wipe unsaved edits).

## Non-goals

- Service workers or background install prompts
- Auto-reload or soft navigation that preserves form state
- Manual semver bumps or release notes
- Surfacing the version string to the user as a product version
- Changing revision / optimistic-concurrency behaviour

## Version value

`scripts/prebuild.mjs` already hashes the generated client script and embeds it
in `clientSrc` as `/kmlabs.js?v=<hash>`. That content hash is the app version.

**Do not hash the script after injecting the version string** — that would change
the hash. Order:

1. Build `clientJs` as today and compute `<hash>` from that body
2. Write `public/kmlabs.js` (unchanged body) and
   `clientSrc = /kmlabs.js?v=<hash>` as today
3. Also write a generated module (e.g. `app/generated/version.ts` exporting
   `appVersion = "<hash>"`) for the stamp route

**Boot version on the client:** read the `v` query from the script tag
`AppScript` inserts (`script[data-kmlabs-app]` → `clientSrc`). That is the hash
of the file the browser loaded. No constant needs injecting into `kmlabs.js`.

Every Vercel deploy and every local rebuild that changes the script gets a new
id with no hand edit. Prefer this content hash over `VERCEL_GIT_COMMIT_SHA` so
the stamp, the cache-buster query, and the booted page stay aligned — including
local rebuilds without a new commit.

If the hash is somehow unavailable (missing query, missing generated module),
fall back to `"dev"` on both sides so a mismatch is not invented.

## Detection

Extend the existing stamp poll — no second timer:

`GET /api/state/stamp` → `{ revision, appVersion }`

`appVersion` is read from the generated module on the server. Auth, `no-store`,
and 401 handling stay as today.

On each successful stamp while the session is unlocked:

- If `data.appVersion` is missing or not a string → ignore (old server)
- If it equals the page’s boot version (from the loaded script’s `?v=`) → hide
  the prompt
- If it differs → show the prompt

The boot version is the `v` on the script tag the page inserted, not “whatever
the first stamp returned.” Capturing from the first stamp would hide a stale
cached script against a new stamp.

## UI

`.topbar-in` is brand | actions today. Add a middle slot that is empty unless
stale:

| State | Middle slot |
| --- | --- |
| Versions match / unknown | Empty (no placeholder chrome) |
| Stale | Button or link-styled control: “Update available — refresh” |

Click → `location.reload()`. Keep it visually quieter than primary actions;
distinct from `#syncBanner` (data sync / errors). Do not use the sync banner for
this message.

Gate / logged-out: poll already does not run without a session; no prompt.

## Edge cases

| Case | Behaviour |
| --- | --- |
| Stamp omits `appVersion` | No prompt |
| Stamp fails / 401 | Existing sync failure path; do not treat as an update |
| User has unsaved work | Still show the prompt; reload only on click |
| Local `"dev"` on both sides | No prompt |
| New deploy while tab open | Next 3s stamp shows the prompt |

## Tests

- Stamp JSON includes `appVersion` matching the generated module
- Client comparison: equal → hidden; unequal → visible; missing field → hidden
- Prebuild: `appVersion` equals the `v` query on `clientSrc` (same hash string)

## Docs to update when implementing

- This spec (status → implemented)
- `AGENTS.md` polling note if it should mention the stamp’s second field
- Implementation plan under `docs/superpowers/plans/` when written

## Decision log

| Topic | Decision |
| --- | --- |
| Prompt placement | Topbar middle (choice A) |
| Copy | Update available — refresh |
| Auto-reload | No — click only |
| Mechanism | Poll stamp for `appVersion` (C) |
| Version source | Prebuild client content hash (not manual, not git SHA alone) |
| Boot version | `v` query on the loaded `kmlabs.js` script tag |
| Relation to revision | Independent fields on the same stamp response |
