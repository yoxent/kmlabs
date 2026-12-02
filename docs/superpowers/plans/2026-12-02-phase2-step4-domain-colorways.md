# Phase 2 step 4 tranche — colourways domain

> **For agentic workers:** Implement task-by-task. Commit only if the user asks.

**Goal:** Extract colourway mutators into `lib/domain-colorways.mjs`, wire thin client wrappers that resolve stock and generate ids, leave discounts/print-qty/product CRUD alone.

**Architecture:** Pure mutators on the line; client supplies `parts`, resolved colour, and `newWayId`. Flat name; imports shop-model clamp/absorb/`num`.

**Spec:** `docs/superpowers/specs/2026-12-02-domain-extraction-design.md`

## Global Constraints

- Never live shop; `npm run verify` + section e2e if prebuild changes.
- Hold floor (≥687 before this tranche).
- Do not re-introduce colourways inside `applyLineProduct`.

---

### Task 1: Domain + tests

- Create: `lib/domain-colorways.mjs`, `tests/domain-colorways.test.mjs`
- Modify: `package.json` test script

- [x] TDD: add/remove/qty/trim/color + draft materialize
- [x] Register in package.json

### Task 2: Prebuild + client

- Modify: `scripts/prebuild.mjs`, `tests/client-modules.test.mjs`, `.gitignore`, `webapp/index.html`

- [x] Wire prebuild with shop-model `?v=` rewrite
- [x] Thin lineId wrappers; helpers used via import

### Task 3: Docs + verify

- [x] Architecture plan + domain-extraction design + AGENTS
- [x] `npm run verify`; section-URL e2e if prebuild touched
