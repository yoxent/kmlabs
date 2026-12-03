# Hard-C Products (view-model + React) Implementation Plan

**Goal:** Fourth hard-C peel — Products tab (toolbar, accordion cards, Texts) as pure view-model + React dumb UI under soft-C.

**Spec:** `docs/superpowers/specs/2026-12-04-hard-c-products-design.md`  
**Pattern:** `docs/superpowers/specs/2026-12-03-hard-c-view-model-react-design.md`

## Constraints

- Never verify against the live shop (`pg:dev` `:3999`, code `test`).
- Do not commit unless asked.
- Export **only** `productsView` from `lib/view-products.mjs`.
- No nested product routes; no Storefront nav.

## File map

| File | Responsibility |
|------|----------------|
| `lib/view-products.mjs` | Pure `productsView(state, ui, opts)` |
| `tests/view-products.test.mjs` | View-model unit tests |
| `components/shop/products-panel.tsx` | Dumb React panel |
| `components/shop/kmlabs-shop.ts` | `products` actions |
| `components/shop/shop-shell.tsx` | Mount + `data-products-react` |
| `webapp/index.html` | Build/notify; intents; hide vanilla |
| `scripts/prebuild.mjs` | `PREBUILD_MODULES` + public rewrite |
| `tests/hard-c-products.test.mjs` | Bridge/shell contracts |
| ledger / `AGENTS.md` | Status |

## Tasks

1. View-model + unit tests (TDD)
2. Prebuild wiring
3. Bridge + skip vanilla paint
4. React panel + shell mount
5. Contract tests + ledger + `npm test` floor
