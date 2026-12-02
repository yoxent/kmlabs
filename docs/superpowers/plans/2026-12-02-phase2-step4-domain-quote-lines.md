# Phase 2 step 4 tranche — quote line identity domain

> **For agentic workers:** Implement task-by-task. Commit only if the user asks.

**Goal:** Extract quote line identity mutators (`add` / `remove` / `applyLineProduct`) into `lib/domain-quote-lines.mjs`, wire the client, leave colorways/discounts/print/qty in the client.

**Architecture:** Pure mutators on the open draft quote; client builds seeds and catalog fields then calls domain → `quoteTouch` / `commit` + render. Flat name matches existing prebuild.

**Spec:** `docs/superpowers/specs/2026-12-02-domain-extraction-design.md`

## Global Constraints

- Never live shop; `npm test` + section e2e smoke if boot/prebuild changes.
- No Stage C; no Orbyn rebase; no full view/ tab split.
- Hold verify floor (≥678 before this tranche).
- Colorways, discounts, print/qty adapters, status stamps, product CRUD stay out.

---

### Task 1: Domain module + unit tests

**Files:**
- Create: `lib/domain-quote-lines.mjs`
- Create: `tests/domain-quote-lines.test.mjs`
- Modify: `package.json` (`test` script)

**Interfaces:**
- Consumes: nothing from shop-model (client precomputes catalog fields)
- Produces:
  - `findLine(quote, lineId) → line | null`
  - `addQuoteLine(quote, line) → { ok, line, reason? }`
  - `removeQuoteLine(quote, lineId) → { ok, reason? }`
  - `applyLineProduct(quote, line, fields) → { ok, reason? }`
    - `fields`: `{ productId, name?, unitPrice?, production, materialIds, locked? }`

- [x] **Step 1: Write failing tests**
- [x] **Step 2: Implement module to pass**
- [x] **Step 3: Register in package.json and run tests**

### Task 2: Prebuild + client wire

**Files:**
- Modify: `scripts/prebuild.mjs`
- Modify: `tests/client-modules.test.mjs`
- Modify: `.gitignore`
- Modify: `webapp/index.html`

- [x] **Step 1: Wire prebuild** (copy without shop-model rewrite if no import)
- [x] **Step 2: Extend client-modules assertions**
- [x] **Step 3: Thin** `applyLineProduct` / add-line / delete-line

### Task 3: Docs + verify

**Files:**
- Modify: `docs/ui-ux-and-architecture-plan.md`
- Modify: `docs/superpowers/specs/2026-12-02-domain-extraction-design.md`

- [x] **Step 1: Mark quote-line identity landed**
- [x] **Step 2: `npm test` / `npm run verify`** — **687 pass / 687 total**
- [x] **Step 3: Section-URL e2e** — 9 passed
