# Hard-C: view-model + React dumb UI (project pattern)

Date: 2026-12-03  
Status: **landed** (Customers first peel, 2026-12-03)  
Ledger: `docs/ui-ux-and-architecture-plan.md` (hard-C)  
History: `docs/ui-ux-and-architecture-plan.history.md`  
Prior: soft-C `docs/superpowers/specs/2026-12-03-orbyn-soft-c-design.md`  
First peel: **Customers** (whole panel except demand/cost modal bodies)

## Problem

Soft-C hosts the shop blob under an Orbyn-shaped shell. Hard-C peels must not
re-encode business rules in React, and must not copy OrbynAdmin mock APIs or
demo data. Peeling Customers (or any later section) as a one-off HTML move would
also fail to set a repeatable seam for the rest of the shop.

## Decision

**Project-wide pattern (all hard-C peels):**

1. **Pure view-model** — a portable builder turns `state` + presentation UI into
   JSON-friendly data (rows, cards, empty-state descriptors, sort/filter
   descriptors). No DOM, no `document`, no React.
2. **React dumb UI** — presentational components under `components/shop/` paint
   that snapshot only. Clicks emit intents; they do not call `commit`, merge, or
   costing.
3. **Blob owns effects** — load/delete/search/sort/show-completed/month-pick,
   modal openers, and cross-tab fan-out stay in the client / domain / sync layer
   via deps or `__kmlabsShop` action hooks.
4. **OrbynAdmin = shape only** — table/card/toolbar layout cues from Orbyn
   (Data Table / metric cards). No Orbyn mock datasets, ⌘K, TeamSwitcher,
   ThemeCustomizer, or notification chrome.

Rate-slot chrome (`createRateSlotUi`) remains the vanilla Approach-1 precedent
for *deps injection*; hard-C peels prefer React painters fed by view-models so
the soft-C shell can host section UI without remounting `ShopUI`.

### View-model rules

- Inputs: shop `state`, presentation fields (`custSearch`, `custSort`, …), and
  pure helpers already in `shop-model` / `presentation-state` / `domain-*`.
- Outputs: serialisable plain objects/arrays (strings, numbers, booleans,
  nested records). Prefer **descriptors** over HTML (`empty: { kind:
  "hidden-match", hiddenMatch: 1 }` not an `innerHTML` string).
- Formatting that UI must display (money labels, date labels, status tone
  class keys) may be precomputed as **display strings / tokens** in the
  view-model so React stays dumb — but pricing/cost math stays in `shop-model`.
- Side effects that today’s render accidentally does (e.g. Customers calling
  `renderCalendar` / `renderProduction`) stay in the blob orchestrator, **not**
  in the view-model module.

### React dumb UI rules

- Mount inside soft-C (`ShopShell` / section host), gated by unlock + active
  section (same unlock bridge as sidebar chrome).
- Snapshot in: a local `use…Snapshot` hook calls `getView`/`subscribeView`;
  actions go back through `getKmlabsShop()`.
- No direct reads of `window` shop state for business fields; subscribe to
  pushed snapshots (or a bridge getter that returns the last built model).
- shadcn / base-maia primitives already in-repo; add table/card pieces as
  needed. Do not vendor Orbyn source.

### Bridge (extends soft-C `__kmlabsShop`)

Keep section nav (`requestSection` / `getSection` / `subscribe`) and unlock
(`isUnlocked` / `subscribeUnlocked`). Add a **section view** channel, generic
enough for later peels:

```
getView(sectionId) -> snapshot | null
subscribeView(sectionId, listener) -> unsubscribe
// blob calls notifyShopView(sectionId) after building
```

Actions for the active peel live under a per-section namespace on the bridge
(`customers`, `production`, `materials`, …), each with named methods. Customers
intents are listed below.

**Mount:** React `CustomersPanel` renders from soft-C (`ShopShell` or a thin
section host) when unlocked and `section === "customers"`. The vanilla
`#panel-customers` **surface** (metrics, month preview, toolbar, table) is
`hidden` while that panel is active so only one UI shows. Demand/cost
**overlays** stay in blob markup outside that hidden surface (opened via
intents). Do not portal into `#panel-customers` — soft-C owns the React tree.

## First peel: Customers (scope #2)

**In:**

- Lifetime metrics cards (count, total, cost + note lines, profit / loss tone)
- Month preview (DP-paid month buckets; month picker; mirrors lifetime metrics;
  full-book, ignores Hide completed)
- Toolbar: search, show/hide completed, refresh
- Table: flag/issue mark, quote no., buyer (+ test tag), social, dates, items,
  total, four status **display** pills (+ milestone date tip data), Load/Delete
- Empty states as descriptors + CTA intent (`show-completed`)
- Sort header state (key + direction)

**Out (stay blob):**

- Demand summary modal body + open/close focus trap
- Manufacturing cost breakdown modal body + open/close focus trap
- Confirm-delete dialog (React may call `customers.delete(id)`; blob opens confirm)
- Calendar / Production re-render fan-out from the old `renderCustomers()`
- Status **editing** (Customers pills are read-only display + optional milestone
  date tip data; status dropdowns remain on Quotation)

**Actions (React → blob):**

| Intent | Blob does |
|---|---|
| `setSearch(text)` | `ui.custSearch` + rebuild/notify |
| `setSort(key)` | toggle dir via `defaultCustSortDir` + rebuild |
| `setShowCompleted(on)` | `ui.custShowCompleted` + rebuild |
| `setMonth(ym \| "none")` | month preview selection + rebuild |
| `refresh()` | `manualRefresh` |
| `load(id)` | `loadRecord` → Quotation |
| `delete(id)` | `deleteRecordWithConfirm` |
| `openDemand()` / `openCost()` | existing modal openers |

### Customers view-model sketch

```
{
  summary: { count, totalLabel, costLabel, costNotes[], profitLabel, profitIsLoss },
  month: null | { selectedKey, options[], count, valueLabel, costLabel,
                  profitLabel, profitIsLoss },  // full-book DP-paid buckets
  toolbar: { search, showCompleted, sortKey, sortDir },
  empty: null | { kind, …counts, cta?: "show-completed" },
  rows: [{
    id, editing, settled, issueCount,
    numberLabel, buyer, isTest, social: [{ platform, handle }],
    quoteDateLabel, deliveryDateLabel, itemCount, totalLabel,
    statuses: [{ track, label, tone, dateLabel?, isSet }],
  }],
  hiddenCompletedCount
}
```

Exact field names lock in the plan/tests; this sketch is the contract shape.

## Prerequisites (same tranche or immediately before)

- Soft-C: shell chrome withheld until unlock (`isUnlocked` / `subscribeUnlocked`)
- `quoteIn` → `findQuote` in saved-quote search (sync-extract leftover)

## Out of project-wide pattern scope (still ledger-open)

- Quote renderer (step 8); bundling (step 9)
- Replacing `#rateHeader` with React PageHeader
- Peeling Quotation / Calculator / Calendar DnD in this tranche
- CRDT/OT; live DB verification; Orbyn mock rebase

## Break-point checklist

- [x] Portable `customersView` (or `lib/view-customers.mjs` builder) with unit tests; no DOM
- [x] React Customers panel paints only from snapshot; no costing imports
- [x] Vanilla customers table/metrics host hidden or emptied while React mounts
- [x] Demand/cost overlays still open from card info intents
- [x] `renderCustomers` orchestrator still fans out calendar/production
- [x] Soft-C unlock gate still hides sidebar/header before code entry
- [x] Ledger: hard-C Customers peel noted; pattern named for later peels
- [x] `npm test` floor held (763); Customers smoke path exercised on `pg:dev` after sync (Task 6 verify)

## Why not vanilla-only painter first

A string painter would match rate-slots speed but would not sit in the Orbyn
shell as a first-class section surface. The view-model is the reusable seam;
React is the painter hard-C wants under soft-C. Later peels swap section
painters, not the pattern.
