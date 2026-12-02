# Single commit point (Phase 2 step 5)

Date: 2026-12-02
Status: accepted

## Problem

Roughly a hundred call sites in the shop client invoke `save()` after mutating
`state`. That function is already the persistence choke point
(`editGen` → local store → dirty flag → debounced push), but the **name and
call shape** treat persistence as a free-floating side effect. Domain extraction
(step 4) cannot move mutators into testable modules while every caller still
speaks `save()`.

## Decision

Introduce one client helper, `commit(mutate?)`, as the only function that:

1. optionally runs `mutate(state)` when given a function,
2. bumps `SYNC.editGen`,
3. writes the durable local snapshot (`writeStored`),
4. sets the durable dirty flag (`setDirty(true)`),
5. kicks the existing debounced push (`syncPush`).

Replace every call to the sync helper formerly named `save()` with `commit()`
(or `commit(fn)` where a site already wraps a tight mutation). Remove
`function save()` entirely.

Do **not** change debounce timing (350ms), dirty-key semantics, `bootNeedsPush`,
merge behaviour, or the write route. Do **not** start `domain/` in this step.

## What stays named “save”

Unrelated identifiers stay: `saveQuote`, `opts.save`, UI copy, CSS classes,
`KM.quotation.save` (which calls `saveQuote`, not the sync helper), comments that
describe the shop verb “save.”

## Out of scope

- Moving mutators into `domain/` (step 4)
- Splitting `sync/` (step 6) or views (step 7)
- Changing unload flush (already carries `baseRevision` from the reliability gate)
- Bundling (step 9)

## Verification

- Source test: `function commit` owns the four persistence side effects; no
  remaining bare sync `save()` definition or call (after string/comment strip).
- Existing suites that asserted “this body must not call `save()`” also assert
  they do not call `commit()`.
- `npm test` floor held; section-URL Playwright smoke still green.
