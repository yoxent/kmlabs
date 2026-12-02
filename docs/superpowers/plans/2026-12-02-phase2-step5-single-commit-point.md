# Phase 2 step 5 — single commit point Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the sync helper `save()` with `commit(mutate?)` as the only mutation→persist entry point, without changing persistence semantics.

**Architecture:** Keep the helper in the client closure next to sync (step 6 will file-split later). `commit` optionally runs a mutator on `state`, then performs the same four side effects `save` had. Mechanical call-site rename; no domain extraction.

**Tech Stack:** Vanilla JS in `webapp/index.html`; `node:test` source assertions; Playwright e2e smoke.

**Spec:** `docs/superpowers/specs/2026-12-02-single-commit-point-design.md`.

## Global Constraints

- Never point verification at the live shop. Use `npm test` and Playwright’s own e2e `pg:dev`.
- Do not commit unless the user explicitly asks.
- Do not start `domain/`, view splits, or App Router stage C.
- Do not change debounce, dirty flag, `bootNeedsPush`, or write-route behaviour.
- Leave `saveQuote`, `opts.save`, and `KM.quotation.save` alone.
- Hold the `npm test` floor; re-run section-URL smoke after the rewrite.

---

## File map

| File | Responsibility |
|------|----------------|
| `webapp/index.html` | Rename `save` → `commit(mutate?)`; replace sync call sites |
| `tests/commit-point.test.mjs` | Source assertions for the single commit helper |
| `tests/derived-unit-price.test.mjs` | Assert bodies also avoid `commit()` |
| `package.json` | Register the new test |
| `docs/ui-ux-and-architecture-plan.md` | Mark step 5 done; next = step 4 |

---

### Task 1: Failing source test for `commit`

**Files:**
- Create: `tests/commit-point.test.mjs`
- Modify: `package.json` (`scripts.test`)

- [x] **Step 1: Write the failing test**

Assert after string/comment strip of the client script:

1. `function commit` exists.
2. Its body contains `SYNC.editGen++`, `writeStored`, `setDirty(true)`, `syncPush`.
3. Optional mutator: `typeof mutate === "function"` (or equivalent) before side effects.
4. No `function save(` remains.
5. No bare `\bsave\s*\(` call remains (allow `saveQuote`, `opts.save`, property `.save`).

- [x] **Step 2: Register and watch it fail**

```bash
# register tests/commit-point.test.mjs in package.json scripts.test
node --test tests/commit-point.test.mjs
```

Expected: fail — `commit` not defined yet.

- [x] **Step 3: Implement `commit` and rewrite call sites**

In `webapp/index.html`:

```js
function commit(mutate) {
  if (typeof mutate === "function") mutate(state);
  SYNC.editGen++;
  writeStored(JSON.stringify(state));
  setDirty(true);
  syncPush();
}
```

Replace every former sync `save()` call with `commit()`. Prefer a scripted replace that skips `saveQuote` / `opts.save` / `.save(` / comments. Do not wrap every mutation in a mutator callback in this step — `commit()` after existing mutations is enough; optional mutator is for step 4.

- [x] **Step 4: Update derived-unit-price assertions**

Where tests require a body not to call `save()`, also require it not to call `commit()`.

- [x] **Step 5: Verify**

```bash
npm test
npm run e2e -- e2e/smoke.spec.mjs -g "section URLs"
```

- [x] **Step 6: Update architecture plan**

Mark Phase 2 step 5 done; next = step 4 (`domain/`). Note reliability gate landed with this path.
