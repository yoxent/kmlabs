# Phase 2 step 4 tranche — production prints domain

> **For agentic workers:** Implement task-by-task. Commit only if the user asks.

**Goal:** Extract production checkbox sync (completed prints ↔ status ↔ colour-set schedule) into `lib/domain-production-prints.mjs`, wire the client, keep calendar board helpers in the client.

**Architecture:** Pure mutators; client precomputes per-owner `keys` + `minutes` (avoids dragging `lineColorPieces` into domain). Domain owns completedPrints merge, status progression, and schedule stamp/clear. Flat name matches existing prebuild.

**Spec:** `docs/superpowers/specs/2026-12-02-domain-extraction-design.md`

## Global Constraints

- Never live shop; `npm test` + section e2e smoke if boot/prebuild changes.
- No Stage C; no Orbyn rebase; no full view/ tab split.
- Hold verify floor (≥670).
- Status milestone UI glue and `setProductionSetDate` stay client-side.

---

### Task 1: Domain module + unit tests

**Files:**
- Create: `lib/domain-production-prints.mjs`
- Create: `tests/domain-production-prints.test.mjs`

**Interfaces:**
- Consumes: `productionSetKey`, `upsertProductionSetSchedule`, `clearProductionSetSchedule`, `normalizeCompletedPrints`, `normalizeProductionEntries`, `normalizeStatusDates`, `applyStatusProgression`, `productionStatusOf`, `normalizeProductionStatus` from `shop-model.mjs`
- Produces:
  - `completeAllPrints(q, allKeys) → boolean`
  - `applyPrintCompletion(q, allKeys, today) → void`
  - `applyProductionPrints(state, opts) → { ok, touched }`
    - `opts`: `{ checked, today, owners: [{ quoteId, keys, minutes, allKeys? }] }`

- [x] **Step 1: Write failing tests** for check→Started+schedule, last key→Done, uncheck Done→Started+clear, multi-owner `allKeys` filter, draft mirror
- [x] **Step 2: Implement module to pass**
- [x] **Step 3: Run** `node --test tests/domain-production-prints.test.mjs`

### Task 2: Prebuild + client wire

**Files:**
- Modify: `scripts/prebuild.mjs`
- Modify: `tests/client-modules.test.mjs`
- Modify: `webapp/index.html` (`completeAllPrints`, `applyPrintCompletion`, `setProductionPrints`, `setProductionStatus` shell)

- [x] **Step 1: Wire prebuild** copy/hash/import like schedule/rate-slots
- [x] **Step 2: Extend client-modules assertions**
- [x] **Step 3: Thin client** — compute owners → domain → `commit` + render; keep key helpers and DOM adapter

### Task 3: Docs + verify

**Files:**
- Modify: `docs/ui-ux-and-architecture-plan.md`
- Modify: `docs/superpowers/specs/2026-12-02-domain-extraction-design.md`

- [x] **Step 1: Mark production prints landed/in progress in arch plan + design**
- [x] **Step 2: `npm test`** **678 pass / 678 total**
- [x] **Step 3: Section-URL e2e** — 9 passed
