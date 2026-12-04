# Hard-C Quotation (view-model + React) Implementation Plan

**Goal:** Seventh hard-C peel — Quotation editor as pure view-model + React
dumb UI; `#qPreview`, canvas stack, line-color modal, leave-guard stay blob.

**Spec:** `docs/superpowers/specs/2026-12-04-hard-c-quotation-design.md`  
**Pattern:** `docs/superpowers/specs/2026-12-03-hard-c-view-model-react-design.md`

## Constraints

- Never verify against the live shop (`pg:dev` `:3999`, code `test`).
- Do not commit unless asked.
- Export **only** `quotationView` from `lib/view-quotation.mjs`.
- Do not fork canvas layout math into the view-model.

## File map

| File | Responsibility |
|------|----------------|
| `lib/view-quotation.mjs` | Pure `quotationView(state, opts)` |
| `tests/view-quotation.test.mjs` | View-model unit tests |
| `components/shop/quotation-panel.tsx` | Dumb React panel (portal) |
| `components/shop/kmlabs-shop.ts` | `quotation` actions |
| `components/shop/shop-shell.tsx` | Mount + `data-quotation-react` |
| `webapp/index.html` | Host/surface/CSS; build/notify; intents; skip vanilla |
| `scripts/prebuild.mjs` | `PREBUILD_MODULES` |
| `tests/hard-c-quotation.test.mjs` | Bridge/shell contracts |
| `tests/client-modules.test.mjs` | Public module presence |
| ledger / `AGENTS.md` | Status |

## Tasks

1. View-model + unit tests (TDD)
2. Prebuild wiring
3. Bridge + skip vanilla paint + intents; keep `#qPreview` path
4. React panel + shell mount
5. Contract tests + ledger + `npm test` floor
