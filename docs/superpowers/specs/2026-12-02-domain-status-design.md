# Domain status (Phase 2 step 4 tranche)

Date: 2026-12-02
Status: implemented

## Problem

Quote status milestone stamping is duplicated: a thin client
`stampQuoteStatus` and a private copy inside
`lib/domain-production-prints.mjs`. Quotation and Production both set track
statuses then stamp; calendar date overrides call shop-model directly.
That blocks unit tests of the set+stamp path without the DOM.

## Decision

Extract shared status mutators into `lib/domain-status.mjs` (approach B +
shared stamp):

- Pure mutators; no `commit` / DOM / `localStorage` / `todayISO`.
- Caller passes `today` (and print keys stay outside this module).
- Production **Done → tick all prints** stays
  `completeAllPrints` in `domain-production-prints` (client still calls it
  after setting production to Done).
- `domain-production-prints` deletes its private stamp and imports
  `stampQuoteStatus` from this module.

## API

```js
export function stampQuoteStatus(q, track, status, today) → { ok, reason? }
export function overrideQuoteStatusDate(q, track, status, day) → { ok, reason? }
export function setQuoteTrackStatus(q, track, status, today) → { ok, reason? }
```

Tracks: `order` | `payment` | `delivery` | `production`.

`setQuoteTrackStatus`:

- `order` → `q.orderStatus = status`
- `payment` → `q.payStatus = status`
- `delivery` → `q.deliveryStatus = status`
- `production` → `q.productionStatus = normalizeProductionStatus(status)`
- then `stampQuoteStatus`

Imports from `shop-model.mjs`: `applyStatusProgression`,
`overrideStatusDate`, `normalizeProductionStatus` (and whatever normalize
helpers those need). Do **not** re-export shop-model's
`overrideStatusDate` under the same name — prebuild would collide with the
existing client import. Domain export is `overrideQuoteStatusDate`.

## Behaviour locks

- Stamp uses `applyStatusProgression` (first-write fills skipped steps;
  existing days kept).
- Override uses `overrideStatusDate` (unknown step / bad day → no write,
  `{ ok: false }`).
- Missing quote → `{ ok: false, reason: "missing-quote" }`.
- No cascade into quotes' lines, rate sets, or materials.
- DOM helpers `syncStatusDateFields` / `readStatusDateFieldsInto` stay in
  the client (they touch `qEls`).

## Gap audit

### Pass 1 — call sites

| Site | After |
|---|---|
| Quotation status `<select>` change | `setQuoteTrackStatus`; if production Done → `completeAllPrints` |
| Quotation status date `<input>` | `overrideQuoteStatusDate` |
| `setProductionStatus` | `setQuoteTrackStatus` (or set + `stampQuoteStatus`); Done → `completeAllPrints`; mirror `state.current` stays client |
| `applyPrintCompletion` in production-prints | import shared `stampQuoteStatus` |
| `saveQuote` / new quote | `readStatusDateFieldsInto` / `syncStatusDateFields` unchanged |

### Pass 2 — tabs / collisions

| Surface | Impact |
|---|---|
| Quotation | writers above |
| Production / Calendar | via `setProductionStatus` + prints-domain stamp |
| Customers | read-only statuses / DP month buckets — no mutate |
| Products / Materials / Calculator | none |
| Rate slots / public order form | none |
| Prebuild | remove local client `function stampQuoteStatus`; do not export a binding named `overrideStatusDate` |

## Out of scope

- Discounts / print-qty field adapters (next leftover to close step 4)
- Moving `completeAllPrints` / Done coupling into this module
- Step 6 `sync/` / step 7 views / App Router **C**

## Verification

- `tests/domain-status.test.mjs` + `package.json` test entry
- Prebuild: copy + shop-model `?v=`; production-prints rewrite to
  `domain-status.mjs?v=`
- `client-modules` + `.gitignore`
- Hold floor: **705** (`npm run verify`); section-URL e2e if prebuild touched
- Architecture plan + parent domain-extraction design + AGENTS fact

## Parent

Extends `docs/superpowers/specs/2026-12-02-domain-extraction-design.md`.
