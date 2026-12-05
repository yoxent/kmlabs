# Hard-C: Production peel (second section)

Date: 2026-12-03  
Status: **accepted / landed**  
Ledger: `docs/ui-ux-and-architecture-plan.md` (hard-C)  
Pattern (project-wide): `docs/superpowers/specs/2026-12-03-hard-c-view-model-react-design.md`  
Prior peel: Customers (`lib/view-customers.mjs` + `CustomersPanel`)

## Project-wide rule (do not re-decide per peel)

**Every hard-C peel** uses the same workflow already locked in the pattern
spec — not Production-only:

1. **Data-driven view-model** — pure builder → serialisable snapshot (descriptors,
   not HTML strings).
2. **Dumb React UI** — paints snapshot; emits intents only; no `commit` / merge /
   costing / schedule writes.
3. **Blob owns effects** — intents call existing helpers; fan-out
   (Calendar / Customers / Quote) stays in the orchestrator.
4. **OrbynAdmin = chrome shape only** — no mock data / mock APIs.

Rate-slots remain the vanilla deps-injection precedent; hard-C peels are
view-model + React under soft-C. Later peels reuse this seam; they do not invent
a new architecture.

This Production doc only scopes **what** the Production surface contains and
**which** intents/breakages it must cover.

## Problem

Soft-C + Customers peel left Production as a large vanilla board
(`productionBoardHtml` and friends in `webapp/index.html`). A one-off React
rewrite would re-encode schedule/print rules. Leaving dual painters (HTML string
+ React) would drift. Calendar “See Production” currently queries `#prodBoard`
DOM — a React-only board without a focus channel breaks that jump on `pg:dev`,
not only on a live deploy.

## Decision

Whole **Production** tab surface as hard-C peel #2, mirroring Customers:

| Layer | Role |
|---|---|
| `lib/view-production.mjs` → `productionView(...)` | Pure snapshot from `state` + `ui` + fold maps + optional `focusQuoteId` |
| `components/shop/production-panel.tsx` | Dumb UI; intents only |
| Blob `renderProduction` | Build snapshot → `notifyView("production")`; Calendar fan-out; **skip** vanilla metrics/board HTML when React active |
| `__kmlabsShop.production` | Named intents (beside `customers`) |

**Deploy:** This peel is verified on `pg:dev` (`:3999`, code `test`). Do not
treat live Vercel/DB ship as part of acceptance for this tranche.

### In (React from snapshot)

- Metrics: Waiting, Scheduled, Booked next 7 days (`loadLabel` + overload tone)
- Toolbar: group (`color` / `owner` / `material`), view (`waiting` / `scheduled` /
  `all`), show/hide completed, soon-days, search
- Board: all three group modes; open vs **completed** partition (today’s
  `productionSplitRows` + completed panel); nested folds; pay tone; needs /
  latest / delivery labels; colour-set date fields; legacy entry date / mins /
  add / delete; print checkboxes (incl. **partial → indeterminate**); production
  **status `<select>`** (editable here — unlike Customers’ read-only pills)
- Empty descriptors: `none` | `all-scheduled` | `no-match`
- Tip copy as **descriptors** on Latest (and any other pin-tip sites on the
  board); React paints tip UI — do not depend on `wirePinTips(#prodBoard)`
- `focusQuoteId` when Calendar (or equivalent) asks to reveal a card

### Out (blob keeps)

- `setProductionDate` / `setProductionSetDate` / `setProductionPrints` /
  `setProductionStatus` / legacy add-del-mins — including refusal toasts and
  field snap-back after refused dates
- Calendar DnD (`moveProductionRun`); capacity / `productionDateRefusal` writers
- Cross-tab fan-out after prints/status (`renderCalendar` / `renderCustomers` /
  `renderQuote`)
- Quotation line editors; Inventory

### Explicit non-goals

- No `load(quoteId)` on Production (cards have no Load; quote open stays Calendar
  “See Quotation” / other existing paths)
- No `dispatch(sectionId, intent)` generalisation required this peel — named
  `production: {…}` bag is enough unless the type file becomes awkward
- No panel visual restyle beyond what the dumb UI needs to read
- No live-DB verification; no production deploy gate

## Snapshot sketch

Exact field names lock in the plan/tests.

```
{
  metrics: { waiting, scheduled, loadLabel, loadOk },
  toolbar: {
    group, view, showCompleted, soonDays, search,
    sortKey, sortDir
  },
  empty: null | { kind: "none" | "all-scheduled" | "no-match" },
  focusQuoteId: null | string,
  board: null | {
    group: "owner" | "color" | "material",
    open: [ /* nested node descriptors */ ],
    done: [ /* same shapes; completed panel */ ]
  }
}
```

**Nodes** (discriminated `kind`): panels / cards / colour sets / runs / meta rows.
Typical fields: `key`, `open`, `title`, `meta[]`, `children[]`,
`checks?: [{ printKeys[], ownerIds[], checked, partial }]`,
`setDate?: { quoteId, printKeys[], value }`,
`legacyDates?: [{ quoteId, entryId, value, minutes }]`,
`status?: { quoteId, value, options[] }` (multiple selects per quote allowed in
By Product — same `quoteId`, distinct React keys via scope),
`tips?: [{ label, lines[] }]`,
`payTone?`, `finished?`.

Fold maps (`PROD_*_CLOSED`) stay **device-local in the blob**; snapshot `open`
flags are derived from them. React does not own fold persistence.

## Intents (React → blob)

| Intent | Blob |
|---|---|
| `setSearch` / `setView` / `setGroup` / `setShowCompleted` | `ui.*` + rebuild/notify |
| `setSoonDays(n)` | clamp 0..60 → `state.inputs.productionSoonDays` + `commit` + rebuild |
| `setSort(key)` | existing toggle rule → `ui.prodSort` + rebuild |
| `setFold(kind, key, open)` | update fold map (no commit) + rebuild |
| `setPrints(printKeys, ownerIds, checked)` | `setProductionPrints` (+ fan-out) |
| `setSetDate(quoteId, printKeys, value)` | `setProductionSetDate` + snap-back on refuse |
| `setEntryDate(quoteId, entryId, value)` | `setProductionDate` + snap-back on refuse |
| `addLegacyDate` / `removeLegacyDate` / `setMinutes` | existing helpers |
| `setProdStatus(quoteId, status)` | **`setProductionStatus`** (Done ticks prints; fan-out) |
| `clearFocus()` | clear `focusQuoteId` after React scrolled/opened |

Calendar “See Production” path: set `ui` group/view/completed/search as today,
set `focusQuoteId`, `setTab("production")`, `renderProduction` / notify — **do
not** `markProdSeg` or `querySelector` on `#prodBoard`. React consumes
`focusQuoteId` (open card, scroll, flash), then `clearFocus()`.

## Bridge & mount

- Reuse `getView` / `subscribeView` / `notifyShopView`.
- Add `production: { … }` on `KmlabsShopBridge` next to `customers`.
- `ShopShell`: mount `ProductionPanel` when unlocked + `section === "production"`.
- Vanilla surface wrapper (e.g. `#productionVanillaSurface`) +
  `html[data-production-react="1"]` hide rule — same Customers pattern.
- When React active: **do not** write metrics/board via `productionBoardHtml`;
  single painter only. Keep a host node only if something else still requires
  the id; prefer empty/hidden surface.
- Export **only** `productionView` from `lib/view-production.mjs` (PREBUILD
  auto-import collision guard). Prefer calling existing
  `shop-model` / `presentation-state` / `domain-*` exports; local copies only
  where Customers already did, documented at file top.
- Add `lib/view-production.mjs` to `PREBUILD_MODULES` only (no second watch list).

## Break-point checklist

- [ ] `productionView` portable + unit tests; no DOM; export-only `productionView`
- [ ] React panel paints snapshot only; indeterminate partial checks work
- [ ] Tip descriptors render without `#prodBoard` `wirePinTips`
- [ ] Vanilla production surface hidden when React active; no dual HTML board
- [ ] Toolbar/search/soon-days owned by React intents (no double-driving hidden
      vanilla controls)
- [ ] Calendar → Production reveal via `focusQuoteId` (no board DOM query)
- [ ] Refused dates toast + control snaps to stored value after rebuild
- [ ] `setProdStatus` / `setPrints` still fan out Calendar + Customers + Quote
- [ ] `npm test` floor held (re-derive; don’t trust a stale count)
- [ ] Manual `pg:dev` smoke: group/view/search/soon-days; tick; date refuse;
      status Done; Calendar jump lands on card
- [ ] Ledger + AGENTS: Production peel noted; pattern pointer unchanged
- [ ] No live DB; no production deploy required for acceptance

## Why not thinner peels

Metrics/toolbar-only or HTML-string board would leave the hard part unpeeled and
reintroduce dual painters. Whole-surface + single descriptor painter matches
Customers and is the second proof of the project-wide hard-C workflow.
