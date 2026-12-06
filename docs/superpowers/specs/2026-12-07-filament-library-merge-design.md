# Filament library: a conflict retry must not drop what another device added

**Status:** implemented, option A chosen (2026-12-07). `keepUnreadLibraryRows` / `noteLibraryRead` in `lib/shop-model.mjs`, wired in `lib/sync.mjs`. Both red test files are green and were shown red again with the call removed; a naive-union mutation fails the two "stays deleted" cases. `ensurePalette` was not removed: it stays as setup for a seed without a palette, with its comment corrected (the specs pass without it on a healthy copy). The server and every `merge*` are untouched.
**Bug:** `docs/bugs/2026-12-06-filament-library-overwrite.md` (mechanism, evidence).
**Red tests (written first, fail on today's code):**

- `tests/library-409-retry.test.mjs`: six cases, four red (a color, a spool, a printer another device added are dropped by the retry; the same with a color this page also deleted), two green and required to stay green (a spool this page deleted stays deleted; this page's own edit to a color wins).
- `e2e/library-concurrent.spec.mjs`: two devices on the e2e copy. A is typing in a quotation (focused, unsaved, so its pull is skipped), B adds a color through the state API at the correct revision, A keeps typing. Today B's color is gone from the server afterwards. Run: `$env:KMLABS_E2E_PORT="3977"; npx playwright test e2e/library-concurrent.spec.mjs --workers=1`.

## What is actually wrong

The page's copy of the library is only as new as its last pull. `pullIsSafe` skips the pull while the device holds unsaved work, so a page that is typing in a quote is exactly the page whose library goes stale. If its next write gets a 409 and it is dirty (a field is focused, or an edit landed while the request was out), `sendState` adopts the fresh server state and then puts `mineInputs` back over it (`lib/sync.mjs`, the `if (dirty)` block). That is right for the keystrokes and wrong for the library: the retry now carries a library that lacks whatever the other device added, and the server's `mergeSharedFilaments` / `mergeSharedPrinters` take a non-empty incoming list as written.

The server contract is deliberate and pinned by tests: **a list the page sends wins** (a deleted spool or color stays deleted, an empty palette clears). That is why "only grow" in `AGENTS.md` is wrong for the library, and why a plain grow-only union on the server would break real deletions.

## What the fix has to tell apart

For a spool or color id the page lacks and the server has:

- the page never read it (another device added it) → keep it;
- the page read it and removed it → the delete stands.

Nothing on the wire says which. The client knows, if it remembers what it read.

## Options

**A. Client: keep ids the page never read, on the dirty-409 path (recommended).**
Remember the ids read at each adopt (`spool` ids, `spool:color` ids, printer ids), in the same way `orderFormBase` remembers the Show-on-order-form value the page read. On a dirty 409, after `stateHost.state.inputs = mineInputs`, add every server spool, color and printer that is absent from this page's copy **and** absent from what it read. Both lists then go to the server unchanged, so no merge or contract test moves. `absorbRemoteFilaments` / `absorbRemotePrinters` already do the "add what is unseen" half after a successful write; this adds the memory that stops them resurrecting a delete.

- Touches: `lib/sync.mjs` only (a small pure helper plus one base map filled in `adoptServerState` and on the write ack); the server and every `merge*` untouched.
- Fixes: the reproduced case, spools, colors and printers.
- Mirrors: `seenProd` in the same block, and `orderFormBase`.
- Leaves: B *deletes* something and A's stale copy still holds it → A's retry puts it back. Resurrection, not loss. Products avoid that with server-owned tombstones; here it is a smaller harm (a spool reappears and can be deleted again) and is written down in `docs/deferred-edit-conflicts.md` instead of built.

**B. Server: union by id plus explicit deletions (tombstones).**
The client sends `deletedFilamentIds` / `deletedColorIds` (pending until acknowledged, like `deletedProductIds`); the server unions by id, removes tombstoned ids, keeps them server-owned so a stale page cannot bring one back. Closes the resurrection hole and the non-409 paths too. Cost: new stored lists, per-color tombstones inside spools, client pending-delete bookkeeping, and the six existing contract tests rewritten, all in the save path of the one row nobody can roll back. Larger than the bug it closes.

**C. Client: do not re-impose `mineInputs` unless this page edited inputs since its last pull.**
Smallest diff, fixes the reproduced case (A only typed in a quote). Does not fix a page that edited a spool price while stale (its whole stale list still goes out), and "edited inputs since last pull" needs a dirty flag set from every library and rate edit, which is how it silently goes wrong when a new edit path forgets it.

**Recommendation: A.** It is the thinnest change that answers "never read vs deleted" correctly, it covers the stale-page-that-also-edited case that C misses, it reuses a shipped pattern, and it needs no server or contract change. B is the right shape if resurrection ever bites; nothing here blocks it later.

## Not decided here

- Whether the retry's "read" memory is also refreshed by a successful pull while no edit is pending (it should, as `adoptServerState` is the one place all pulls pass through).
- The stale page that *never gets a 409* cannot exist: a write at the current revision means the page's copy was current. Nothing to do.

## Plan once approved (A)

1. Pure helper in `lib/` (name checked against the blob's auto-imports): `keepUnreadLibraryRows(mine, server, read)` returning the merged `{ filaments, printers }`.
2. `lib/sync.mjs`: `libraryRead` filled in `adoptServerState` from the server's list (before `keep`), refreshed on the write ack; used in the `if (dirty)` block.
3. Make `tests/library-409-retry.test.mjs` green, then `e2e/library-concurrent.spec.mjs`; run `npm test`.
4. Mutation-prove both: remove the helper's call and watch each go red again.
5. Docs in the same commit: `AGENTS.md` ("only grow" corrected for the library), `docs/deferred-edit-conflicts.md` (resurrection gap), `docs/superpowers/specs/2026-11-30-rate-slots-design.md` lines naming "only grow", the bug doc closed. Remove `ensurePalette` from `e2e/fixtures.mjs` and its two callers only after a clean e2e run shows no wipe.

## Not touched

The live database, the server merge functions, `normalizeFilament`, `keepSpoolColors`.
