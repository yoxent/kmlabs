# Quote payment list (A / B / C) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Store per-quote payments and a peso DP-due so partial progress, custom DP, and full-pay-without-DP are amount-true; status mirrors the list and shortcuts append payments.

**Architecture:** Pure payment math and merge in `lib/shop-model.mjs`; payment-track shortcuts + sync in `lib/domain-status.mjs`; Quotation UI in `webapp/index.html` (prebuild → `public/kmlabs.js`); `writeState` unions payments by id.

**Tech Stack:** Existing shop ES modules, Node test runner, prebuild copy to `public/`.

**Spec:** `docs/superpowers/specs/2026-12-03-quote-payment-list-design.md`

## Global Constraints

- List is source of truth once `payments` key exists; legacy quotes without that key keep status-based balance.
- Shortcuts only append; never delete payments when status moves backward.
- DP due default = half of `quoteDownPaymentBase` (fees out).
- In-app UI only (no `prompt` / `confirm`).
- Do not invent payments from legacy statuses.
- Never test against the live shop DB.

---

### Task 1: Shop-model payment helpers + tests

**Files:**
- Modify: `lib/shop-model.mjs` (near `quoteDownPaymentBase` / after fee helpers)
- Modify: `tests/shop-model.test.mjs`
- Modify: `lib/state.ts` (call merge after status-date merge)

**Produces:**
- `quoteUsesPaymentLedger(q) → boolean`
- `normalizeQuotePayments(raw) → [{ id, amount, date }]`
- `quotePaymentsTotal(q) → number`
- `quoteDownPaymentDue(q) → number`
- `derivePayStatusFromPayments(q) → string`
- `effectivePayStatus(q) → string`
- `quotePaymentSummary(q) → { down, balance, paid, payStatus }`
- `mergeQuotePayments(storedQuotes, incomingQuotes) → quotes`
- Keep existing `quotePaymentSplit(total, payStatus, downBase)` for legacy math

- [x] **Step 1: Write failing tests** for normalize, due default/custom, derive thresholds (incl. zero-total → Pending), summary balance, merge by id, legacy effective status without `payments` key
- [x] **Step 2: Implement helpers + `mergeQuotePayments` in writeState**
- [x] **Step 3: Run** `node --test tests/shop-model.test.mjs` — expect PASS

---

### Task 2: Domain status payment shortcut

**Files:**
- Modify: `lib/domain-status.mjs`
- Modify: `tests/domain-status.test.mjs`

**Produces:**
- `ensureQuotePaymentLedger(q) → void` (sets `payments` array if missing)
- `appendQuotePayment(q, amount, date) → row | null`
- `syncPayStatusFromPayments(q, today) → { ok }` (derive + stamp when ledger)
- `applyPayStatusShortcut(q, status, today) → { ok, reason? }`
- `setQuoteTrackStatus` payment track → shortcut path

- [x] **Step 1: Update/add tests** — DP paid appends DP due; Fully Paid appends remainder; Pending no-op then snap; existing stamps kept
- [x] **Step 2: Implement mutators**
- [x] **Step 3: Run** `node --test tests/domain-status.test.mjs` — expect PASS

---

### Task 3: Quotation UI + preview

**Files:**
- Modify: `webapp/index.html` (markup near payment status; JS mirror of special-request list pattern; preview uses `quotePaymentSummary`)
- Prebuild regenerates `public/kmlabs.js`

**UI:**
- `#qDownPaymentDue`, `#qPaymentList`, `#qAddPayment` near payment status
- Render/read payments; editing DP due or payments enables ledger + `syncPayStatusFromPayments`
- Status change path already calls `setQuoteTrackStatus` (gets shortcut)
- New quote / duplicate: `payments: []`, clear `downPaymentDue` or leave unset
- `saveQuote` persists `downPaymentDue` + `payments`; `payStatus` from `effectivePayStatus`

- [x] **Step 1: Markup + CSS (compact rows)**
- [x] **Step 2: Wire render/listeners/preview/save/new quote**
- [x] **Step 3: `npm run prebuild` and `npm run verify` (or focused tests + client-modules)**

---

### Task 4: Docs touch

- [x] Mark spec status built if verify passes; Notion hub note is out of band unless asked
