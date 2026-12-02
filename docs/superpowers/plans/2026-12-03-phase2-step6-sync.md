# Phase 2 step 6 — extract sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the cross-device sync section from `webapp/index.html` into `lib/sync.mjs` via `createSync(deps)`, serve it like other public modules, without changing persist/pull/dirty semantics.

**Architecture:** Flat `lib/sync.mjs` (prebuild does not serve `lib/sync/`). Export only `createSync` (plus tiny pure helpers tests need). Client calls `createSync({…})` once and aliases returned methods to the same local names. Rate-set tombstones stay in the client; sync reads them via a deps getter.

**Tech Stack:** Vanilla client JS; `lib/sync.mjs`; `lib/shop-model.mjs`; `lib/dom.mjs`; `scripts/prebuild.mjs`; `node:test`.

**Spec:** `docs/ui-ux-and-architecture-plan.md` (Phase 2 step 6).

## Global Constraints

- Never point verification at the live shop. Use `npm test` and `npm run pg:dev` on `:3999` with code `test`.
- Do not commit unless the user explicitly asks.
- Hold the **737** baseline; raise only with new sync unit tests.
- Preserve: 350ms debounce, `kmlabs.sync.dirty`, `bootNeedsPush`, `baseRevision` on both `sendState` and `syncFlushOnUnload`, `pullIsSafe` / dirty veto.
- Add `lib/sync.mjs` to `PREBUILD_MODULES` only (no second watcher list).
- No step 7 view split, no App Router **C**, no Orbyn rebase.

## File map

| File | Responsibility |
|------|----------------|
| `lib/sync.mjs` | `createSync(deps)` — SYNC, dirty, tombstones, pull/push/commit |
| `tests/sync-controller.test.mjs` | Dirty flag, tombstone ack, holdingUnsavedWork |
| `webapp/index.html` | Replace sync section with `createSync` + aliases |
| `scripts/prebuild.mjs` | Copy + hash-rewrite imports |
| `.gitignore` | Ignore `public/sync.mjs` |
| `tests/sync-flush-revision.test.mjs` | Read bodies from `lib/sync.mjs` |
| `tests/commit-point.test.mjs` | Read `commit` from `lib/sync.mjs` |
| `tests/client-modules.test.mjs` | Assert public sync module |
| `docs/ui-ux-and-architecture-plan.md` | Mark step 6 done; next = step 7 |
| `AGENTS.md` | Learned fact: sync is `lib/sync.mjs` |

## Export surface (locked)

```js
export function createSync(deps) { /* returns API object */ }
```

Optional pure helpers for unit tests may be exported if they do not collide with client names.

## Boundary

**In module:** SYNC through `commit` (see architecture plan).

**Client deps:** getState/setState, writeStored, orderFormBase, rateIsDirty, openSlot, rateSetsList, getDeletedRateSetIds, normalizeState/Quote, tabExists, rehomeTestQuoteNumbers, rememberMissingProduction, paint/gate/toast helpers, findRecord, quote number display.

**Stay client:** rate-set tombstone queue, `syncEls`, `boot()` / `bootNeedsPush`.
