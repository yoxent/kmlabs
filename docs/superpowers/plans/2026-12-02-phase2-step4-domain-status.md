# Phase 2 step 4 tranche — status domain

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking. Commit only if the user asks.

**Goal:** Extract shared quote status stamp / set-track / date-override into `lib/domain-status.mjs`, wire production-prints to import the shared stamp, leave Done→prints on `completeAllPrints`.

**Architecture:** Pure mutators on the quote; caller passes `today`. Shop-model owns progression rules. Prebuild copies with shop-model `?v=` rewrite; production-prints also rewrites `./domain-status.mjs?v=`. Export `overrideQuoteStatusDate` (not `overrideStatusDate`) to avoid colliding with the shop-model import already injected into the client.

**Tech Stack:** Node test runner, flat `lib/domain-*.mjs` → `public/` via `scripts/prebuild.mjs`, shop client in `webapp/index.html`.

**Spec:** `docs/superpowers/specs/2026-12-02-domain-status-design.md`

## Global Constraints

- Never live shop; `npm run verify` + section-URL e2e if prebuild touched.
- Hold floor (≥**705** before this tranche).
- Done→prints stays `completeAllPrints` (client still calls it after production Done).
- DOM `syncStatusDateFields` / `readStatusDateFieldsInto` stay in the client.
- Discounts / print-qty stay out (next leftover after this tranche).
- Remove local client `function stampQuoteStatus` (prebuild will import that name).

## File map

| File | Role |
|---|---|
| `lib/domain-status.mjs` | stamp / set track / override date |
| `tests/domain-status.test.mjs` | Unit tests |
| `package.json` | Register test file |
| `lib/domain-production-prints.mjs` | Import shared stamp; drop private copy |
| `scripts/prebuild.mjs` | Hash, import, shop-model + status rewrite for prints |
| `tests/client-modules.test.mjs` | Assert wire |
| `.gitignore` | `/public/domain-status.mjs` |
| `webapp/index.html` | Thin wrappers; remove local stamp |
| Docs / AGENTS | Mark landed; re-derive pass count |

---

### Task 1: Domain module + unit tests

**Files:**
- Create: `lib/domain-status.mjs`
- Create: `tests/domain-status.test.mjs`
- Modify: `package.json` (`test` script — append `tests/domain-status.test.mjs`)

**Interfaces:**
- Consumes: `applyStatusProgression`, `overrideStatusDate`, `normalizeProductionStatus` from `./shop-model.mjs`
- Produces:
  - `stampQuoteStatus(q, track, status, today) → { ok, reason? }`
  - `overrideQuoteStatusDate(q, track, status, day) → { ok, reason? }`
  - `setQuoteTrackStatus(q, track, status, today) → { ok, reason? }`

- [x] **Step 1: Write failing tests**

Create `tests/domain-status.test.mjs`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import {
  stampQuoteStatus,
  overrideQuoteStatusDate,
  setQuoteTrackStatus,
} from "../lib/domain-status.mjs";
import { statusDateFor } from "../lib/shop-model.mjs";

test("stampQuoteStatus refuses missing quote", () => {
  assert.equal(stampQuoteStatus(null, "order", "Quote Sent", "2026-12-02").reason, "missing-quote");
});

test("stampQuoteStatus fills progression for a track", () => {
  const q = { id: "q1", statusDates: {} };
  const result = stampQuoteStatus(q, "payment", "Fully Paid", "2026-12-02");
  assert.equal(result.ok, true);
  assert.equal(statusDateFor(q, "payment", "DP paid"), "2026-12-02");
  assert.equal(statusDateFor(q, "payment", "Fully Paid"), "2026-12-02");
});

test("stampQuoteStatus keeps an existing milestone day", () => {
  const q = {
    id: "q1",
    statusDates: { payment: { "DP paid": "2026-11-01" } },
  };
  stampQuoteStatus(q, "payment", "Fully Paid", "2026-12-02");
  assert.equal(statusDateFor(q, "payment", "DP paid"), "2026-11-01");
  assert.equal(statusDateFor(q, "payment", "Fully Paid"), "2026-12-02");
});

test("setQuoteTrackStatus sets order/payment/delivery fields and stamps", () => {
  const q = { id: "q1", orderStatus: "Pending", payStatus: "Pending", deliveryStatus: "Pending", statusDates: {} };
  assert.equal(setQuoteTrackStatus(q, "order", "Quote Sent", "2026-12-02").ok, true);
  assert.equal(q.orderStatus, "Quote Sent");
  assert.equal(statusDateFor(q, "order", "Quote Sent"), "2026-12-02");

  assert.equal(setQuoteTrackStatus(q, "payment", "DP paid", "2026-12-02").ok, true);
  assert.equal(q.payStatus, "DP paid");

  assert.equal(setQuoteTrackStatus(q, "delivery", "In transit", "2026-12-02").ok, true);
  assert.equal(q.deliveryStatus, "In transit");
});

test("setQuoteTrackStatus normalizes production status then stamps", () => {
  const q = { id: "q1", productionStatus: "Pending", statusDates: {} };
  assert.equal(setQuoteTrackStatus(q, "production", "bogus", "2026-12-02").ok, true);
  assert.equal(q.productionStatus, "Pending");
  assert.equal(setQuoteTrackStatus(q, "production", "Started", "2026-12-02").ok, true);
  assert.equal(q.productionStatus, "Started");
  assert.equal(statusDateFor(q, "production", "Started"), "2026-12-02");
});

test("setQuoteTrackStatus refuses unknown track", () => {
  const q = { id: "q1", statusDates: {} };
  assert.equal(setQuoteTrackStatus(q, "nope", "x", "2026-12-02").reason, "missing-track");
});

test("overrideQuoteStatusDate writes a calendar day", () => {
  const q = { id: "q1", payStatus: "DP paid", statusDates: { payment: { "DP paid": "2026-11-01" } } };
  const result = overrideQuoteStatusDate(q, "payment", "DP paid", "2026-12-15");
  assert.equal(result.ok, true);
  assert.equal(statusDateFor(q, "payment", "DP paid"), "2026-12-15");
});

test("overrideQuoteStatusDate refuses bad day or missing quote", () => {
  const q = { id: "q1", statusDates: {} };
  assert.equal(overrideQuoteStatusDate(null, "payment", "DP paid", "2026-12-15").reason, "missing-quote");
  assert.equal(overrideQuoteStatusDate(q, "payment", "DP paid", "not-a-day").ok, false);
});
```

- [x] **Step 2: Run tests — expect FAIL**

Run: `node --test tests/domain-status.test.mjs`  
Expected: module not found

- [x] **Step 3: Implement `lib/domain-status.mjs`**

```js
import {
  applyStatusProgression,
  overrideStatusDate,
  normalizeProductionStatus,
  normalizeStatusDates,
  STATUS_DATE_STEPS,
} from "./shop-model.mjs";

const TRACK_FIELDS = {
  order: "orderStatus",
  payment: "payStatus",
  delivery: "deliveryStatus",
  production: "productionStatus",
};

export function stampQuoteStatus(q, track, status, today) {
  if (!q || typeof q !== "object") return { ok: false, reason: "missing-quote" };
  q.statusDates = applyStatusProgression(q.statusDates, track, status, today);
  return { ok: true };
}

export function overrideQuoteStatusDate(q, track, status, day) {
  if (!q || typeof q !== "object") return { ok: false, reason: "missing-quote" };
  const before = JSON.stringify(normalizeStatusDates(q.statusDates));
  const next = overrideStatusDate(q.statusDates, track, status, day);
  q.statusDates = next;
  if (JSON.stringify(normalizeStatusDates(next)) === before) {
    return { ok: false, reason: "unchanged" };
  }
  return { ok: true };
}

export function setQuoteTrackStatus(q, track, status, today) {
  if (!q || typeof q !== "object") return { ok: false, reason: "missing-quote" };
  const field = TRACK_FIELDS[track];
  if (!field) return { ok: false, reason: "missing-track" };
  if (track === "production") {
    q.productionStatus = normalizeProductionStatus(status);
  } else {
    q[field] = status;
  }
  return stampQuoteStatus(q, track, q[field], today);
}
```

Note: if `overrideQuoteStatusDate` “unchanged” detection is awkward (normalize always clones), prefer detecting via shop-model rules instead — e.g. refuse when `!STATUS_DATE_STEPS[track]` or day fails ISO by checking `overrideStatusDate` result equals a no-op. Simplest acceptable approach matching the spec: call `overrideStatusDate`, assign, return `{ ok: true }` when the day looks like ISO and the step exists; otherwise `{ ok: false, reason: "invalid" }`. Adjust tests to match the chosen refusal reasons; keep behaviour correct.

Preferred override implementation (clearer):

```js
export function overrideQuoteStatusDate(q, track, status, day) {
  if (!q || typeof q !== "object") return { ok: false, reason: "missing-quote" };
  const steps = STATUS_DATE_STEPS[track] || [];
  const iso = String(day || "").trim();
  if (!steps.length || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    return { ok: false, reason: "invalid" };
  }
  /* Let shop-model rename/validate the status key; unknown step → unchanged map. */
  const before = statusDateSnapshot(q);
  q.statusDates = overrideStatusDate(q.statusDates, track, status, iso);
  if (statusDateSnapshot(q) === before) return { ok: false, reason: "invalid" };
  return { ok: true };
}

function statusDateSnapshot(q) {
  return JSON.stringify(normalizeStatusDates(q && q.statusDates));
}
```

- [x] **Step 4: Run tests — expect PASS**

Run: `node --test tests/domain-status.test.mjs`

- [x] **Step 5: Register in `package.json`** after `tests/domain-products.test.mjs`

---

### Task 2: Prebuild + production-prints + client wire

**Files:**
- Modify: `lib/domain-production-prints.mjs`
- Modify: `scripts/prebuild.mjs`
- Modify: `tests/client-modules.test.mjs`
- Modify: `.gitignore`
- Modify: `webapp/index.html`

**Interfaces:**
- Consumes: Task 1 exports
- Produces: served imports; client uses domain; prints import shared stamp

- [x] **Step 1: Update `domain-production-prints.mjs`**

- Remove local `function stampQuoteStatus`
- Remove direct `applyStatusProgression` import if unused
- Add: `import { stampQuoteStatus } from "./domain-status.mjs";`
- Keep calling `stampQuoteStatus(q, "production", q.productionStatus, today)` inside `applyPrintCompletion`

- [x] **Step 2: Wire prebuild**

Mirror domain-colorways / production-prints pattern:

- Read + hash `lib/domain-status.mjs`
- `moduleImportBlock("/domain-status.mjs", …)`
- Write `public/domain-status.mjs` via `rewriteShopModelImport(...)`
- When writing `public/domain-production-prints.mjs`, also rewrite  
  `./domain-status.mjs` → `./domain-status.mjs?v=` + status hash  
  (same style as schedule rewrite). Fail prebuild if the rewrite did not apply.

- [x] **Step 3: `client-modules` + `.gitignore`**

Assert domain-status in prebuild source, public access, shop-model `?v=` on public status module, production-prints imports status `?v=`, client import path, import names:

`stampQuoteStatus`, `overrideQuoteStatusDate`, `setQuoteTrackStatus`

Add `/public/domain-status.mjs` to `.gitignore`.

- [x] **Step 4: Thin `webapp/index.html`**

1. Delete local `function stampQuoteStatus`.
2. Quotation status `<select>` handler: use `setQuoteTrackStatus(q, pair[2], value, todayISO())` (value already normalized for production in the handler). On production Done → `completeAllPrints(q)` as today.
3. Quotation date `<input>`: `overrideQuoteStatusDate(q, pair[2], status, dateEl.value)`.
4. `setProductionStatus`:  
   `setQuoteTrackStatus(q, "production", next, todayISO())` then Done → `completeAllPrints(q, quotePrintKeys(q))`; keep current-draft mirror + commit/render in client.
5. Leave `syncStatusDateFields` / `readStatusDateFieldsInto` as-is (they may still call shop-model `overrideStatusDate` internally for bulk read — or switch the one assign to `overrideQuoteStatusDate`; either is fine if behaviour matches).

- [x] **Step 5: Focused tests**

```bash
node --test tests/domain-status.test.mjs tests/domain-production-prints.test.mjs tests/client-modules.test.mjs
```

(If there is no `domain-production-prints.test.mjs`, run whatever production-prints / shop-model status tests exist plus client-modules.)

Expected: pass. Confirm no duplicate `stampQuoteStatus` function declaration remains in `webapp/index.html`.

---

### Task 3: Docs + verify

**Files:**
- Modify: `docs/ui-ux-and-architecture-plan.md`
- Modify: `docs/superpowers/specs/2026-12-02-domain-extraction-design.md` (status → Landed)
- Modify: `docs/superpowers/specs/2026-12-02-domain-status-design.md` (Status → implemented)
- Modify: `AGENTS.md` Learned fact (status landed; discounts/print-qty remain)
- Modify: this plan’s checkboxes when done

- [x] **Step 1: Mark status landed**; remaining step-4 leftover = discounts/print-qty only
- [x] **Step 2: `npm run verify`** — record new pass count (was **705**)
- [x] **Step 3: Section-URL e2e**

```bash
npm run e2e -- e2e/smoke.spec.mjs -g "section URLs"
```

Expected: 9 passed

- [x] **Step 4: Check off plan boxes**

---

## Spec coverage (self-review)

| Spec requirement | Task |
|---|---|
| stamp / overrideQuote / setQuoteTrackStatus | 1 |
| production-prints imports shared stamp | 2 |
| Done→prints stays completeAllPrints | 2 |
| No overrideStatusDate export name collision | 1–2 |
| Remove local client stampQuoteStatus | 2 |
| DOM sync helpers stay client | 2 |
| Docs + verify ≥705 + section e2e | 3 |
| Discounts/print-qty out of scope | — |
