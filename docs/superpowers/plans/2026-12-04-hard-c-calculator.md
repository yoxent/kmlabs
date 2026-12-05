# Hard-C Calculator (view-model + React) Implementation Plan

**Goal:** Fifth hard-C peel — Calculator tab (Machine / Loss / Pricing + printers)
as pure view-model + React dumb UI under soft-C.

**Spec:** `docs/superpowers/specs/2026-12-04-hard-c-calculator-design.md`  
**Pattern:** `docs/superpowers/specs/2026-12-03-hard-c-view-model-react-design.md`

## Constraints

- Never verify against the live shop (`pg:dev` `:3999`, code `test`).
- Do not commit unless asked.
- Export **only** `calculatorView` from `lib/view-calculator.mjs`.
- Do not peel rate-header or sticky result into React.

## File map

| File | Responsibility |
|------|----------------|
| `lib/view-calculator.mjs` | Pure `calculatorView(state, ui, opts)` |
| `tests/view-calculator.test.mjs` | View-model unit tests |
| `components/shop/calculator-panel.tsx` | Dumb React panel |
| `components/shop/kmlabs-shop.ts` | `calculator` actions |
| `components/shop/shop-shell.tsx` | Mount + `data-calculator-react` |
| `webapp/index.html` | Build/notify; intents; hide vanilla |
| `scripts/prebuild.mjs` | `PREBUILD_MODULES` + public rewrite |
| `tests/hard-c-calculator.test.mjs` | Bridge/shell contracts |
| ledger / `AGENTS.md` | Status |

## Tasks

1. View-model + unit tests (TDD)
2. Prebuild wiring
3. Bridge + skip vanilla paint
4. React panel + shell mount
5. Contract tests + ledger + `npm test` floor
