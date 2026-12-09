# Bug: a page that writes before it has pulled can replace the filament library

**Status:** fixed 2026-12-07 (option A in `docs/superpowers/specs/2026-12-07-filament-library-merge-design.md`; the conflict retry keeps rows the page never read). Found 2026-12-06 writing the Quotation color-guard e2e spec; mechanism confirmed the same day on the e2e copy. Never checked on the live database (a read-only server-side query is still the open question: did it ever happen there?). Remaining gap: a device-B delete can reappear from a stale device A (`docs/deferred-edit-conflicts.md`).
**Found in:** branch `feat/inventory`, worktree `e:\Projects\Web\kmlabs-inventory`.
**Severity (provisional):** high if it can happen on the live shop, because a lost spool library is not recoverable from `app_state` (one JSONB row, no history).

## Confirmed on the e2e copy

Seed `test-data/shop-copy.json`: revision 8139, 8 spools, PLA with 16 colors.

| Run | Result |
| --- | --- |
| No browser page at all (API only) | Library intact: 8 spools, PLA 16 colors. |
| Fresh page, waits ~5 s so it has pulled, then edits (new quote + line) | Intact: 8 spools, PLA 16. |
| Fresh page, edits **the moment `window.KM` exists** (before the first pull) | Page holds only the built-in `pla`. Server afterwards: **1 spool**. The other 7 are gone. PLA kept its 16 colors (the built-in spool has no `colors` key, the one case `keepSpoolColors` protects). |
| `e2e/quote-color-guard.spec.mjs` from a fresh seed, polled every 200 ms | Library read `pla: 16`, then `pla: 0` early in test 1 and again at the very start of test 3. Tests 2 and 4 saw no wipe. Not every fresh page does it: it is a race. |
| A reload with the palette on the server | No wipe; neither post-reload write carried a changed library. |
| A page loaded locked, then unlocked behind its back (what `fixtures.mjs` does) | No write, no wipe. |

The timing dependence also explains one unexplained single failure of the out-of-stock e2e test (passed 10 runs in a row after).

## Mechanism

1. The write body is the page's whole in-memory state (`stateForWrite()` in `lib/sync.mjs`), so every save carries `inputs`, library included.
2. `sendState` sends `baseRevision: SYNC.revision === null ? 0 : SYNC.revision`. A page that has not pulled yet is at revision null, so its first write goes out at base 0 and gets a 409.
3. On a 409 the page re-fetches the server state and adopts it, then, **if it is dirty** (`SYNC.editGen !== sentGen || editorFocused()`), puts its own `products`, **`inputs`** and `current` back over it (`stateHost.state.inputs = mineInputs`) and retries once.
4. Server side, `mergeSharedFilaments(incoming, stored)` returns the **incoming** list whenever it is non-empty. It copies a stored spool's `colors` back only when the incoming spool has **no `colors` key** (`keepSpoolColors`). `normalizeFilament` always writes `colors:`, so any normalized spool, even `[]`, wins and empties its palette. Stored spools the incoming list does not name are dropped.
5. `AGENTS.md` and `docs/deferred-edit-conflicts.md` say "filaments/printers only grow". For filaments that is false when the incoming list is shorter.

## Is it reachable for a real user?

- **Before the first pull:** the shop hides the UI until access unlocks and the first pull lands, so a person normally cannot edit first. The e2e specs can, because they call `KM.quotation.*` straight away.
- **Stale page with unsaved work (inferred, not run):** `pullIsSafe` skips the 3 s pull while this device has unsaved work. If another device changes the library meanwhile, this device's save gets a 409; it is dirty, so steps 3–4 put its older `inputs` over the other device's library. That needs two devices (owner and EddyB share one workspace) and a library change inside someone's unsaved window. Narrow, but it is the real-world version of the same path.

## Stale-page case: confirmed (2026-12-07)

`e2e/library-concurrent.spec.mjs`: page A focused in a quotation with unsaved work, device B (state API, correct base revision) adds a color, A keeps typing. B's write lands (asserted), then A's dirty-409 retry removes it: the color is gone from the server. So the two-device case is real, not inferred. It needs the dirty branch (field focused, or an edit during the request), which is the normal state of someone typing.

`tests/library-409-retry.test.mjs` shows the same at the `sendState` level for a **color, a spool and a printer**, so printers behave like filaments (open question 2 answered: yes).

## Open questions

1. Does the live database already show it? Read-only server-side query only, not the page.

## Fix

Option A of `docs/superpowers/specs/2026-12-07-filament-library-merge-design.md`: on a dirty 409 the retry keeps spools, colors and printers the server holds that this page never read. Both tests were red first and are green; each goes red again if the call is removed, and a version that ignores what was read (naive union) fails the two "stays deleted" cases. Before the fix the page's first-write race could empty the library; with it, `quote-color-guard`, `customer-pick` and `one-part-color-sync` pass twice in a row with `ensurePalette` switched off. `ensurePalette` stays only as setup for a seed with no palette.

## Impact on our work

- `ensurePalette` (now in `e2e/fixtures.mjs`) is a workaround for this bug, shared by `quote-color-guard` and `customer-pick`. It restores one palette color through the Add color dialog; it does not restore the missing spools. Remove it once this is fixed.
- Inventory keys rows by `materialId`; a library that loses spools would lose inventory rows.

## Not done

- No fix. Nothing in the live database was touched.
