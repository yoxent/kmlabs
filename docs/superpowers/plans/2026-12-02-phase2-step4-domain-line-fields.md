# Phase 2 step 4 tranche — quote line fields (closes step 4)

> **For agentic workers:** Implement task-by-task. Commit only if the user asks.

**Goal:** Extract the last client-only quote-line field patches — quantity, the
three discount fields, print text per part, and the line note — into
`lib/domain-line-fields.mjs`, so step 4 closes. The client keeps the DOM
around them (caret, row refresh, toast, render).

**Architecture:** Pure mutators on one line record, `{ ok, … }` out, no DOM /
`commit` / `toast`. Same flat-name pattern as the other seven domain modules;
`scripts/prebuild.mjs` copies it to `public/` and auto-imports its exports by
exact name, so no client function may share an export name.

**Spec:** `docs/superpowers/specs/2026-12-02-domain-extraction-design.md`

## Global Constraints

- Never live shop; `npm test` + `npm run verify`; section-URL e2e because
  prebuild changes.
- Hold the verify floor (last measured **713** before this tranche; ended **731**
  after line fields + the prebuild-sources watcher guard).
- No Stage C; no Orbyn rebase; no `view/` tab split; no `sync/` move.
- Shop rules stay in `shop-model.mjs`. Domain orchestrates the record mutation.
- `setPrintTextForPart` stays as a client wrapper name — `tests/ui-sorting-and-texts.test.mjs`
  asserts the preset handler calls it.

---

### Task 1: Domain module + unit tests

**Files:**
- Create: `lib/domain-line-fields.mjs`
- Create: `tests/domain-line-fields.test.mjs`
- Modify: `lib/shop-model.mjs` (export the percent clamp beside the peso one)
- Modify: `webapp/index.html` (delete the local `clampLineDiscount`; prebuild
  now provides it)
- Modify: `package.json` (`test` script)

**Interfaces:**

```js
export function parseLineQtyField(raw)              // positive int | null
export function setLineQty(line, raw)               // { ok, qty, reason? }
export function settleLineQty(line, raw)            // { ok, qty } — blank/zero → 1, trims colour ways
export function setLineDiscount(line, raw)          // { ok, mode, value }
export function setLineDiscountMode(line, mode)     // { ok, mode, value }
export function setLineDiscountScope(line, scope)   // { ok, scope }
export function setLinePrintText(line, part, text)  // { ok }
export function setLineNotes(line, text)            // { ok }
```

Imports from `shop-model.mjs`: `num`, `clampLineDiscount`,
`clampLineDiscountAmount`, `convertLineDiscount`, `lineDiscountMode`,
`lineDiscountScope`. Imports from `./domain-colorways.mjs`:
`trimColorwaysToLineQty`, `clearQtyOverflow`.

- [x] **Step 1: Write failing tests** — parse, qty write/settle, discount
  clamp per mode, mode conversion, scope normalisation, print replace/drop
  blank/keep other parts/delete legacy `printText`, notes, missing line.
- [x] **Step 2: Implement module to pass.**
- [x] **Step 3: Register in `package.json`; run**
  `node --test tests/domain-line-fields.test.mjs tests/shop-model.test.mjs`.

### Task 2: Prebuild + client wire

**Files:**
- Modify: `scripts/prebuild.mjs` (read, hash, import block, copy, and the
  `./domain-colorways.mjs?v=` rewrite + assert)
- Modify: `tests/client-modules.test.mjs`
- Modify: `.gitignore`
- Modify: `webapp/index.html`

- [x] **Step 1: Wire prebuild.** `domain-line-fields` imports shop-model and
  `domain-colorways`, so it needs both `?v=` rewrites and a prebuild assert
  for each, the same shape `domain-production-prints` uses.
- [x] **Step 2: Extend `client-modules`** with the public path, the
  colourways rewrite assertion, and the required import names.
- [x] **Step 3: Thin the client**
  - `lineQtyFromField` → `parseLineQtyField`.
  - `f === "qty"` input → `setLineQty(line, el.value)`.
  - qty change → `settleLineQty(qtyLine, el.value)`.
  - `f === "discount"` → `setLineDiscount(line, el.value)`.
  - discount change → `setLineDiscount(discounted, el.value)`, write
    `result.value` back into the box.
  - `discountMode` change → `setLineDiscountMode(unitLine, el.value)`.
  - `discountScope` change → `setLineDiscountScope(scopeLine, el.value)`.
  - `f === "notes"` → `setLineNotes(line, el.value)`.
  - `setPrintTextForPart` becomes a one-line wrapper over `setLinePrintText`.

### Task 3: Docs + verify

**Files:**
- Modify: `docs/ui-ux-and-architecture-plan.md`
- Modify: `docs/superpowers/specs/2026-12-02-domain-extraction-design.md`
- Modify: `AGENTS.md` Learned facts

- [x] **Step 1: Mark step 4 **done** in the plan, the spec, and `AGENTS.md`;
  next is step 6 (`sync/`).
- [x] **Step 2: `npm run verify`** — **726** after line fields; **731** after
  `tests/prebuild-sources.test.mjs` (watcher-list guard for the module-404).
- [x] **Step 3: Section-URL e2e**
  `npm run e2e -- e2e/smoke.spec.mjs -g "section URLs"` — **9 passed**.

---

## Spec coverage (self-review)

| Spec requirement | Task |
|---|---|
| Discounts / print-qty field patches move to a domain module | 1 |
| One cohesive area per commit; no DOM in domain | 1 |
| Prebuild copies + rewrites, `.gitignore`, `client-modules` | 2 |
| Client keeps caret / row refresh / commit / render | 2 |
| Step 4 closed; next is step 6, not C | 3 |
| Step 6, step 7, App Router C out of scope | — |
