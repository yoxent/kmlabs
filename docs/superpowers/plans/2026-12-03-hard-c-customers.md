# Hard-C Customers (view-model + React dumb UI) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** First hard-C peel — Customers panel (metrics, month preview, toolbar, table, empty states) as a pure view-model + React dumb UI under soft-C, establishing the project-wide peel pattern.

**Architecture:** `lib/view-customers.mjs` builds a serialisable snapshot from `state` + presentation UI. React `CustomersPanel` paints only that snapshot and emits intents. Blob wires intents (`load`/`delete`/search/sort/…), keeps demand/cost overlays, and keeps Calendar/Production fan-out outside the view-model. Soft-C unlock already gates shell chrome.

**Tech Stack:** Next.js App Router; React 19; existing shadcn/base-maia; Remix icons; `shop-model` / `presentation-state` / `dom.mjs`; `node:test`; `pg:dev` `:3999`.

**Spec:** `docs/superpowers/specs/2026-12-03-hard-c-view-model-react-design.md`

## Global Constraints

- Never verify against the live shop. `npm test` / `pg:dev` `:3999` code `test`.
- Do **not** commit unless the user explicitly asks (skip plan commit steps).
- Hold **≥749** tests; raise only with new/retargeted coverage.
- View-models: no DOM / `document` / React. React panels: no costing / `commit` / merge.
- OrbynAdmin = layout shape only — no mock `@/data`, TeamSwitcher, ⌘K, ThemeCustomizer.
- Soft-C mount-once + `__kmlabsShop` section nav stay; unlock chrome already required.
- Demand/cost **modal bodies** stay in the blob; React only calls open intents.
- Status pills on Customers remain **read-only** display (+ optional date tip data).

## File map

| File | Responsibility |
|------|----------------|
| `docs/superpowers/specs/2026-12-03-hard-c-view-model-react-design.md` | Pattern + Customers scope |
| `lib/view-customers.mjs` | Pure `customersView(state, ui, opts)` |
| `tests/view-customers.test.mjs` | View-model unit tests |
| `components/shop/kmlabs-shop.ts` | Bridge types: view channel + customer actions |
| `components/shop/customers-panel.tsx` | Dumb React panel |
| `components/shop/shop-shell.tsx` | Mount panel when unlocked + section=customers |
| `webapp/index.html` | Build/notify view; hide `#panel-customers` surface; wire actions; fan-out stays |
| `scripts/prebuild.mjs` | Do **not** add `view-customers` to client PREBUILD unless blob imports it as a module (prefer blob import via prebuild if used from `kmlabs.js`; otherwise Node-only + React import from `lib/`) |
| `tests/soft-c-shell.test.mjs` / `tests/hard-c-customers.test.mjs` | Bridge + shell contracts |
| ledger / history / `AGENTS.md` | hard-C Customers in progress/done; pattern named |

**Prebuild note:** Prefer React importing `customersView` from `../lib/view-customers.mjs` (server/client bundle via Next) and the blob calling a thin bridge builder that either duplicates the call through an injected function or imports the same module via prebuild. One builder — if both need it, add `lib/view-customers.mjs` to `PREBUILD_MODULES` and import from the blob like other `lib/*.mjs`. **Default in this plan:** add to `PREBUILD_MODULES` so blob + tests + (optional) React can share one file.

---

### Task 1: Prerequisites already in tree

Unlock chrome + `quoteIn`→`findQuote` are already modified on disk. Confirm tests green before peels.

**Files:**
- Existing: `components/shop/shop-shell.tsx`, `webapp/index.html`, `tests/soft-c-shell.test.mjs`, `tests/client-modules.test.mjs`

- [ ] **Step 1: Run prerequisite tests**

```bash
node --test tests/soft-c-shell.test.mjs tests/client-modules.test.mjs
```

Expected: all pass (unlock bridge + no page-scope `quoteIn`).

- [ ] **Step 2: Manual check on pg:dev** — locked gate/order form has no sidebar; unlock shows sidebar; Quotation saved-search shows a label without `quoteIn` error.

---

### Task 2: Pure `customersView`

**Files:**
- Create: `lib/view-customers.mjs`
- Create: `tests/view-customers.test.mjs`
- Modify: `scripts/prebuild.mjs` (`PREBUILD_MODULES` + import block)
- Modify: `package.json` `test` script to include `tests/view-customers.test.mjs`
- Modify: `tests/client-modules.test.mjs` / `tests/prebuild-sources.test.mjs` if they assert module lists

**Interfaces:**
- Consumes: `quoteTotal`, `quotesForCustomerBook`, `quoteProfitSummary`, `customerBookByDpMonth`, `pickCustomerDpMonthKey`, `quoteIssues`, `productionStatusOf`, `statusDateFor`, `migrateQuoteNumber`, `quoteSocialList` from `shop-model.mjs`; `compareCustomers`, `defaultCustSortDir`, `recordItemCount`, status lists from `presentation-state.mjs`; `money` from `dom.mjs`
- Produces: `export function customersView(state, ui, opts)` → snapshot below

**Snapshot shape (lock these names in tests):**

```js
{
  summary: {
    count: number,
    totalLabel: string,
    costLabel: string,
    costNotes: string[],   // same lines as custCostNote today
    profitLabel: string,
    profitIsLoss: boolean
  },
  month: null | {
    selectedKey: string,
    options: { key: string, label: string }[],
    count: number,
    valueLabel: string,
    costLabel: string,
    profitLabel: string,
    profitIsLoss: boolean
  },
  toolbar: {
    search: string,
    showCompleted: boolean,
    sortKey: string,
    sortDir: "asc" | "desc"
  },
  empty: null | {
    kind: "none" | "hidden-match" | "all-finished" | "no-match" | "no-open",
    hiddenMatch?: number,
    hiddenCount?: number,
    search?: string,
    totalQuotes?: number,
    cta?: "show-completed"
  },
  rows: Array<{
    id: string,
    editing: boolean,
    settled: boolean,
    issueCount: number,
    numberLabel: string,
    buyer: string,
    isTest: boolean,
    social: { platform: string, handle: string }[],
    quoteDateLabel: string,
    deliveryDateLabel: string,
    itemCount: number,
    totalLabel: string,
    statuses: Array<{
      track: "order" | "payment" | "delivery" | "production",
      label: string,
      tone: string,       // token from statusTone mapping
      dateLabel: string | null,
      isSet: boolean
    }>
  }>,
  hiddenCompletedCount: number
}
```

`opts` must include at least: `{ findProduct, rates, todayYm, lineColorParts }` so colour-issue detection matches today’s `quoteIssues(q, lineColorParts)`.

- [ ] **Step 1: Write failing tests** in `tests/view-customers.test.mjs`

Cover at least:
1. Empty book → `empty.kind === "none"`, `rows.length === 0`
2. One open quote → one row; summary count/total labels; `empty === null`
3. Hide completed filters settled rows; `hiddenCompletedCount` > 0
4. Search miss with only completed match → `empty.kind === "hidden-match"`
5. Month book: when DP-paid stamps exist, `month.options` non-empty; `selectedKey` from `pickCustomerDpMonthKey`
6. Module has no `document` / `innerHTML` / `getElementById` in source

- [ ] **Step 2: Run tests — expect FAIL** (module missing)

```bash
node --test tests/view-customers.test.mjs
```

- [ ] **Step 3: Implement `customersView` in `lib/view-customers.mjs`**

Port logic from blob helpers (`visibleRecords`, `custIsCompleted`/`isCompleted`, `isSettled`, cost note bits, month options) without DOM. Social = structured `{platform,handle}[]` via `quoteSocialList`, not SVG HTML. Date labels: small local `formatQuoteDate` copy (ISO → display) inside this module or shared later — do not import from `index.html`.

- [ ] **Step 4: Wire prebuild** — append `"lib/view-customers.mjs"` to `PREBUILD_MODULES`; emit import block; update list-asserting tests.

- [ ] **Step 5: Run tests — expect PASS**

```bash
node --test tests/view-customers.test.mjs tests/client-modules.test.mjs tests/prebuild-sources.test.mjs
```

---

### Task 3: Bridge — view channel + Customers actions

**Files:**
- Modify: `components/shop/kmlabs-shop.ts`
- Modify: `webapp/index.html` (`__kmlabsShop` object + notify helpers)
- Modify: `tests/soft-c-shell.test.mjs` or create `tests/hard-c-customers.test.mjs`

**Interfaces:**
- Extends `KmlabsShopBridge`:

```ts
getView: (sectionId: string) => unknown | null;
subscribeView: (sectionId: string, listener: (snap: unknown) => void) => () => void;
customers: {
  setSearch: (text: string) => void;
  setSort: (key: string) => void;
  setShowCompleted: (on: boolean) => void;
  setMonth: (key: string) => void;
  refresh: () => void;
  load: (id: string) => void;
  delete: (id: string) => void;
  openDemand: () => void;
  openCost: () => void;
};
```

- Blob: `notifyShopView("customers")` after building snapshot into a module-level `shopViews.customers`.
- `subscribeView("customers", fn)` should immediately call `fn` with current snapshot (may be `null` until first build).

- [ ] **Step 1: Failing contract test** — HTML/`kmlabs.js` must mention `subscribeView`, `getView`, `customers.setSearch` (or equivalent object).

- [ ] **Step 2: Implement bridge fields + `notifyShopView`**

- [ ] **Step 3: In `renderCustomers`**, after existing fan-out (`renderCalendar` / `renderProduction` / tab notice), compute `shopViews.customers = customersView(...)` and `notifyShopView("customers")`. Keep demand/cost modal refresh when open. Do **not** remove vanilla DOM paint yet (Task 5 hides it).

- [ ] **Step 4: Implement `customers.*` actions** mutating `ui` / calling existing `loadRecord`, `deleteRecordWithConfirm`, `manualRefresh`, `openDemandSummary`, `openCostBreakdown`, then rebuild via `renderCustomers()`.

- [ ] **Step 5: Tests pass**

---

### Task 4: React `CustomersPanel` (dumb)

**Files:**
- Create: `components/shop/customers-panel.tsx`
- Optional: small presentational bits in same file (keep YAGNI — no separate design-system package)

**Interfaces:**
- Consumes: `getKmlabsShop()`, snapshot from `subscribeView("customers")`
- Produces: UI only — metrics cards, month select, search, show-completed segment, table, empty states
- Clicks call `shop.customers.*` only

- [ ] **Step 1: Scaffold panel** that returns `null` when snapshot is `null`

- [ ] **Step 2: Paint summary + month + toolbar + table/empty from snapshot fields** (Task 2 shape). Use existing Tailwind/shadcn patterns in-repo; plain `<table>` is fine if no `components/ui/table` yet — do not add Orbyn vendor files.

- [ ] **Step 3: Wire controls** — search input → `setSearch`; sort headers → `setSort`; show/hide completed → `setShowCompleted`; month `<select>` → `setMonth`; Load/Delete → `load`/`delete`; info buttons → `openDemand`/`openCost`; refresh → `refresh`.

- [ ] **Step 4: Status cells** — render label + tone class; if `dateLabel`, expose as `title` / accessible description (no edit controls).

- [ ] **Step 5: Typecheck**

```bash
npm run typecheck
```

Expected: exit 0 for new panel.

---

### Task 5: Soft-C mount + hide vanilla Customers surface

**Files:**
- Modify: `components/shop/shop-shell.tsx`
- Modify: `webapp/index.html` (CSS or `hidden` on the customers **surface** wrapper)
- Modify: `tests/hard-c-customers.test.mjs` / soft-c tests

**Mount rule:** When `unlocked && section === "customers"`, render `<CustomersPanel />` inside `SidebarInset` (above or instead of relying on blob panel). Prefer rendering inside `app-main` beside children, or as a sibling that covers the customers area — **must not** remount `ShopUI`.

**Hide rule:** Mark the vanilla customers surface (the `.cust-overview` / table block inside `#panel-customers`, not the whole tabpanel if overlays are nested inside it). Prefer a dedicated wrapper id e.g. `#customersVanillaSurface` set `hidden` when React peel is active (`html[data-customers-react="1"]` set by AppScript/shell). Demand/cost overlays must remain usable.

- [ ] **Step 1: Add `#customersVanillaSurface` wrapper** in `webapp/index.html` around metrics+month+toolbar+table (not overlays).

- [ ] **Step 2: Shell sets `data-customers-react="1"`** on `html` or `document.documentElement` when unlocked+customers; CSS `html[data-customers-react="1"] #customersVanillaSurface { display: none !important; }`

- [ ] **Step 3: Render `<CustomersPanel />` from `ShopShell` when unlocked && section===`customers`

- [ ] **Step 4: Stop writing row HTML into `#custBody` when React peel active** (optional optimisation: skip vanilla table paint to avoid double work). Still run `customersView` + notify + calendar/production fan-out.

- [ ] **Step 5: Verify on pg:dev**
  1. Unlock → Customers: React panel visible; vanilla surface not visible
  2. Search / hide completed / sort change the table
  3. Month picker updates month metrics
  4. Load opens Quotation; Delete still uses confirm modal
  5. Demand + cost info buttons still open blob overlays
  6. Lock / order form: no Customers panel, no sidebar

---

### Task 6: Ledger + AGENTS

**Files:**
- Modify: `docs/ui-ux-and-architecture-plan.md` — hard-C Customers peel status; Specs/Last plan → this pair; note project-wide view-model+React pattern
- Modify: `docs/ui-ux-and-architecture-plan.history.md` — one dated row
- Modify: `AGENTS.md` Learned — hard-C pattern + Customers peel state

- [ ] **Step 1: Update ledger Open/Roadmap** — Customers peel done or in-progress per reality; NEXT remains further hard-C peels as needed
- [ ] **Step 2: History row + AGENTS one-liners**
- [ ] **Step 3: Full verify**

```bash
npm test
```

Expected: ≥749 pass (plus new view-customers / hard-c tests).

```bash
npm run e2e -- e2e/smoke.spec.mjs -g "section URLs"
```

Expected: section URL smoke green.

---

## Self-review (spec coverage)

| Spec item | Task |
|-----------|------|
| Project-wide view-model + React dumb UI | Tasks 2–5 (Customers proves it) |
| Customers scope #2 (metrics, month, toolbar, table, empty) | 2, 4 |
| Demand/cost overlays stay blob; open intents | 3, 4 |
| Fan-out calendar/production outside view-model | 3, 5 |
| Status pills read-only | 2, 4 |
| Soft-C unlock prerequisite | 1 |
| `quoteIn` fix prerequisite | 1 |
| Hide vanilla surface; soft-C owns React tree | 5 |
| No Orbyn mock data | Global + 4 |
| Ledger update | 6 |

No TBD/placeholder steps. Commit steps omitted per user rule (ask before commit).
