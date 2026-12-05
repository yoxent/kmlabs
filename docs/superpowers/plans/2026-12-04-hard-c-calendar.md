# Hard-C Calendar (view-model + React) Implementation Plan

**Goal:** Sixth hard-C peel — Calendar toolbar + grid as pure view-model + React
dumb UI; DnD and peek modal stay blob.

**Spec:** `docs/superpowers/specs/2026-12-04-hard-c-calendar-design.md`  
**Pattern:** `docs/superpowers/specs/2026-12-03-hard-c-view-model-react-design.md`

## Constraints

- Never verify against the live shop (`pg:dev` `:3999`, code `test`).
- Do not commit unless asked.
- Export **only** `calendarView` from `lib/view-calendar.mjs`.
- Preserve `data-cal-*` on chips/days for blob DnD.

## File map

| File | Responsibility |
|------|----------------|
| `lib/view-calendar.mjs` | Pure `calendarView(state, opts)` |
| `tests/view-calendar.test.mjs` | View-model unit tests |
| `components/shop/calendar-panel.tsx` | Dumb React panel |
| `components/shop/kmlabs-shop.ts` | `calendar` actions |
| `components/shop/shop-shell.tsx` | Mount + `data-calendar-react` |
| `webapp/index.html` | Build/notify; intents; skip vanilla; DnD rebind |
| `scripts/prebuild.mjs` | `PREBUILD_MODULES` |
| `tests/hard-c-calendar.test.mjs` | Bridge/shell contracts |
| ledger / `AGENTS.md` | Status |

## Tasks

1. View-model + unit tests (TDD)
2. Prebuild wiring
3. Bridge + skip vanilla paint + dynamic grid for DnD
4. React panel + shell mount
5. Contract tests + ledger + `npm test` floor
