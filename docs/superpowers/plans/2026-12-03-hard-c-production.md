# Hard-C Production (view-model + React dumb UI) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Second hard-C peel — whole Production tab (metrics, toolbar, board, empty states, Calendar reveal) as pure view-model + React dumb UI under soft-C.

**Architecture:** `lib/view-production.mjs` builds a serialisable snapshot from `state` + `ui` + fold maps + `focusQuoteId`. React `ProductionPanel` paints only that snapshot and emits intents. Blob wires intents to existing `setProduction*` helpers, keeps Calendar DnD / capacity refusals / fan-out, and skips vanilla board HTML when React is active. Soft-C unlock already gates shell chrome.

**Tech Stack:** Next.js App Router; React 19; existing shadcn/base-maia; Remix icons; `shop-model` / `presentation-state` / `domain-production-prints` / `dom.mjs`; `node:test`; `pg:dev` `:3999`.

**Spec:** `docs/superpowers/specs/2026-12-03-hard-c-production-design.md`  
**Pattern (project-wide):** `docs/superpowers/specs/2026-12-03-hard-c-view-model-react-design.md`

## Global Constraints

- Never verify against the live shop. `npm test` / `pg:dev` `:3999` code `test`. No production deploy gate for this peel.
- Do **not** commit unless the user explicitly asks (skip plan commit steps).
- Hold current `npm test` floor (re-derive; was **763** post-Customers); raise only with new/retargeted coverage.
- View-models: no DOM / `document` / React. React panels: no costing / `commit` / merge / schedule writes.
- **Data-driven + dumb UI** is already the project-wide hard-C workflow — do not invent a per-peel architecture.
- OrbynAdmin = layout shape only — no mock `@/data`, TeamSwitcher, ⌘K, ThemeCustomizer.
- Single painter when React active: no dual `productionBoardHtml` + React board.
- Export **only** `productionView` from `lib/view-production.mjs` (PREBUILD auto-import collisions).
- No `load(quoteId)` on Production. Calendar DnD stays blob.

## File map

| File | Responsibility |
|------|----------------|
| `docs/superpowers/specs/2026-12-03-hard-c-production-design.md` | Production peel scope |
| `lib/view-production.mjs` | Pure `productionView(state, ui, opts)` |
| `tests/view-production.test.mjs` | View-model unit tests |
| `components/shop/kmlabs-shop.ts` | Bridge: view channel + `production` actions |
| `components/shop/production-panel.tsx` | Dumb React panel |
| `components/shop/shop-shell.tsx` | Mount when unlocked + section=production; dataset flag |
| `webapp/index.html` | Build/notify view; intents; hide vanilla surface; Calendar focus; skip HTML paint |
| `scripts/prebuild.mjs` | Add `lib/view-production.mjs` to `PREBUILD_MODULES` |
| `package.json` | Include `tests/view-production.test.mjs` (+ hard-c test) in `test` script |
| `tests/hard-c-production.test.mjs` | Bridge + shell + vanilla-hide contracts |
| `tests/client-modules.test.mjs` / `tests/prebuild-sources.test.mjs` | Module list asserts |
| ledger / history / `AGENTS.md` | Production peel status |

**Locked snapshot shape** (use these names in tests):

```js
{
  metrics: {
    waiting: number,
    scheduled: number,
    loadLabel: string,   // e.g. "3h of 70h"
    loadOk: boolean      // false when total > capacity (overload)
  },
  toolbar: {
    group: "owner" | "color" | "material",
    view: "waiting" | "scheduled" | "all",
    showCompleted: boolean,
    soonDays: number,
    search: string,
    sortKey: string,
    sortDir: "asc" | "desc"
  },
  empty: null | { kind: "none" | "all-scheduled" | "no-match" },
  focusQuoteId: null | string,
  board: null | {
    group: "owner" | "color" | "material",
    open: ProductionNode[],
    done: ProductionNode[]
  }
}
```

`ProductionNode` is a discriminated tree (`kind` string). Minimum kinds the React panel must handle by end of Task 4:

- `card` — By Customer card (`quoteId`, `open`, `buyer`, `numberLabel`, `payTone`, `payLabel`, `finished`, `deliveryLabel`, `needLabel`, `latest: { text, tone?, tip? }`, `status`, `children` / checks / dates)
- `mat-panel` / `product-panel` / `color-panel` / `color-product` / `colors` — foldable groups (`key`, `open`, `title`, `children`)
- `check` — print tick (`printKeys: string[]`, `ownerIds: string[]`, `checked`, `partial`, `label`)
- `set-date` — colour-set date (`quoteId`, `printKeys`, `value`)
- `legacy-date` — entry date/mins (`quoteId`, `entryId`, `value`, `minutes`)
- `status` — `{ quoteId, value, options: string[], scope: string }`
- `completed-wrap` — optional wrapper metadata if done list needs a heading/count (or React titles the `done` array itself)

`opts` (blob supplies):

```js
{
  folds: {
    card: Record<string, true>,
    colorPanel: Record<string, true>,
    colorProduct: Record<string, true>,
    mat: Record<string, true>,
    product: Record<string, true>,
    colors: Record<string, true>
  },
  focusQuoteId: string | null,
  // pure deps the blob already has as closures — pass through, do not re-close over DOM:
  findProduct, findFilament, capacityMinutes, todayISO,
  /* plus any pure helpers not yet exported from shop-model that the port needs;
     prefer importing from shop-model/presentation-state/domain-* when already exported */
}
```

---

### Task 1: Baseline green

**Files:**
- Existing: soft-C / hard-C Customers tests, `pg:dev`

- [ ] **Step 1: Run baseline**

```bash
node --test tests/soft-c-shell.test.mjs tests/hard-c-customers.test.mjs tests/view-customers.test.mjs tests/client-modules.test.mjs
```

Expected: all pass.

- [ ] **Step 2: Confirm `pg:dev` is the active shop** (`:3999`, unlock code `test`) — do not touch live `.env.local` DB for this peel.

---

### Task 2: `productionView` — metrics, toolbar, empty (no board tree yet)

**Files:**
- Create: `lib/view-production.mjs`
- Create: `tests/view-production.test.mjs`
- Modify: `scripts/prebuild.mjs` — append `"lib/view-production.mjs"` to `PREBUILD_MODULES`
- Modify: `package.json` `test` script — add `tests/view-production.test.mjs`
- Modify: `tests/client-modules.test.mjs` / `tests/prebuild-sources.test.mjs` if they assert the module list

**Interfaces:**
- Consumes: `scheduleMinutesByDate`, `productionDateRefusal` (as needed later), `productionStatusOf`, `quoteHasSchedule`-equivalent logic, `compareProduction` from `presentation-state.mjs`; hours formatting — local pure helper mirroring blob `hoursShort`
- Produces: `export function productionView(state, ui, opts)` with `board: null` when this task stops at empty/metrics, **or** `board: { group, open: [], done: [] }` with empty arrays when there are no visible rows

Port **filter/sort source** from blob `productionOrders` / `productionBoardSource` / `productionVisible` / `productionNeed` / `productionRow` into the view-model (local helpers OK; do not export them). Prefer calling existing `shop-model` exports over copying.

- [ ] **Step 1: Write failing tests** in `tests/view-production.test.mjs`

Cover at least:
1. Module source has no `document` / `innerHTML` / `getElementById`
2. Export list is only `productionView`
3. No quotes → `empty.kind === "none"`, metrics waiting/scheduled `0`, `board` null or empty lists
4. One unscheduled open quote → `metrics.waiting === 1`, `empty === null` when view is waiting/all
5. `ui.prodView === "scheduled"` with only waiting work → `empty.kind === "all-scheduled"` or `no-match` per today’s copy rules (match blob `renderProduction` empty branches)
6. Toolbar mirrors `ui.prodGroup` / `prodView` / `prodShowCompleted` / `prodSearch` / `prodSort` and `state.inputs.productionSoonDays`
7. Load metric: with known capacity and scheduled minutes in next 7 days, `loadLabel` / `loadOk` match hoursShort math

- [ ] **Step 2: Run — expect FAIL** (module missing)

```bash
node --test tests/view-production.test.mjs
```

- [ ] **Step 3: Implement metrics/toolbar/empty** in `lib/view-production.mjs` (board tree can return null/empty lists).

- [ ] **Step 4: Wire PREBUILD + package.json + list tests**

- [ ] **Step 5: Run — expect PASS**

```bash
node --test tests/view-production.test.mjs tests/client-modules.test.mjs tests/prebuild-sources.test.mjs
```

---

### Task 3: `productionView` — board trees (owner + color + material + completed split)

**Files:**
- Modify: `lib/view-production.mjs`
- Modify: `tests/view-production.test.mjs`

**Interfaces:**
- Consumes: same `productionView(state, ui, opts)`; fold maps in `opts.folds` (closed map → `open: false`)
- Produces: `board.open` / `board.done` descriptor trees matching today’s `productionSplitRows` + `productionGroupHtml` / `productionCompletedPanelHtml` structure (descriptors, not HTML)

Port from blob (read these functions; do not leave a second HTML painter in the view-model):
- `productionBoardHtml` / `productionGroupHtml` / `productionOwnerHtml` / `productionMaterialHtml` / colour grouping
- `productionStatusSelect` → `status` nodes
- print checkboxes → `check` nodes (`partial: true` when today’s `data-prod-print-partial`)
- `productionDatesHtml` / set-date fields → `set-date` / `legacy-date`
- `productionLatestHtml` / `prodTip` → `latest` + `tips` / `tip` strings on the node (no pin-tip HTML)

- [ ] **Step 1: Failing tests** for board

Cover at least:
1. Owner mode: one quote → one `card` in `open` with `quoteId`, buyer, numberLabel, `status.quoteId`
2. Fold map marks card closed → `open: false` on that card
3. Completed/finished quote with `prodShowCompleted` → appears under `done` (or only in done partition per blob split)
4. Colour mode: at least one foldable `color-panel` (or equivalent kind) with nested `check` when quote has colour pieces
5. Material mode: mat/product nesting present for a multi-material fixture
6. Partial check → `partial: true`
7. Latest tip: no delivery → hint text; overload / soon tones carry tip string when blob would show pin-tip
8. Still no DOM APIs in module source

- [ ] **Step 2: Run — expect FAIL** on new assertions

```bash
node --test tests/view-production.test.mjs
```

- [ ] **Step 3: Implement descriptor builders** until tests pass. Keep helpers unexported.

- [ ] **Step 4: Run — expect PASS**

```bash
node --test tests/view-production.test.mjs
```

---

### Task 4: Bridge — generalise view channel + `production` actions

**Files:**
- Modify: `components/shop/kmlabs-shop.ts`
- Modify: `webapp/index.html` (`shopViews`, `notifyShopView`, `subscribeView`, `getView`, `__kmlabsShop.production`, `renderProduction`, Calendar jump)
- Create: `tests/hard-c-production.test.mjs`
- Modify: `package.json` to include that test file

**Interfaces:**
- Extend bridge:

```ts
production: {
  setSearch: (text: string) => void;
  setView: (view: string) => void;
  setGroup: (group: string) => void;
  setShowCompleted: (on: boolean) => void;
  setSoonDays: (n: number) => void;
  setSort: (key: string) => void;
  setFold: (kind: string, key: string, open: boolean) => void;
  setPrints: (printKeys: string[], ownerIds: string[], checked: boolean) => void;
  setSetDate: (quoteId: string, printKeys: string[], value: string) => void;
  setEntryDate: (quoteId: string, entryId: string, value: string) => void;
  addLegacyDate: (quoteId: string) => void;
  removeLegacyDate: (quoteId: string, entryId: string) => void;
  setMinutes: (quoteId: string, entryId: string, value: string | number) => void;
  setProdStatus: (quoteId: string, status: string) => void;
  clearFocus: () => void;
};
```

- Generalise blob view channel (Customers today hard-codes `"customers"`):

```js
var shopViews = { customers: null, production: null };
var shopViewListeners = { customers: [], production: [] };
function notifyShopView(sectionId) {
  var list = shopViewListeners[sectionId] || [];
  var snap = shopViews[sectionId];
  for (var i = 0; i < list.length; i++) {
    try { list[i](snap); } catch (e) { /* isolated */ }
  }
}
```

`getView` / `subscribeView` must accept `"production"` the same way as `"customers"`.

- Module-level `var prodFocusQuoteId = null;` (not persisted). `buildProductionShopView()`:

```js
function productionReactPeelActive() {
  return document.documentElement.dataset.productionReact === "1";
}
function buildProductionShopView() {
  shopViews.production = productionView(state, ui, {
    folds: { /* pass PROD_*_CLOSED maps */ },
    focusQuoteId: prodFocusQuoteId,
    findProduct: findProduct,
    findFilament: findFilament,
    capacityMinutes: capacityMinutes,
    todayISO: todayISO
  });
  notifyShopView("production");
}
```

Call `buildProductionShopView()` from `renderProduction` **before** early returns that skip paint (always notify when production UI should refresh). When `productionReactPeelActive()`, skip writing metrics text / `productionBoardHtml` / empty `innerHTML` (still run Calendar fan-out callers as today from mutators).

- [ ] **Step 1: Failing contract tests** in `tests/hard-c-production.test.mjs`

Assert HTML/`kmlabs` source contains: `productionView`, `shopViews.production` (or equivalent), `production:` actions bag with `setPrints`, `setSetDate`, `setEntryDate`, `clearFocus`; `kmlabs-shop.ts` types include `production:`; later tasks add vanilla surface + ShopShell asserts (can start as incomplete and grow, or add stubs in this task for bridge-only).

- [ ] **Step 2: Implement generalised notify + `production.*` intents** calling existing helpers (`setProductionPrints`, `setProductionSetDate`, `setProductionDate`, `setProductionStatus`, `addProductionDate`, `removeProductionDate`, `setProductionMinutes`, fold map mutators). After each: `renderProduction()` (and existing fan-out already inside those helpers where present).

- [ ] **Step 3: `setSoonDays`** — clamp 0..60, assign `state.inputs.productionSoonDays`, `commit()`, `renderProduction()`.

- [ ] **Step 4: Wire `buildProductionShopView` into `renderProduction`**; keep vanilla paint for now if peel inactive.

- [ ] **Step 5: Tests pass** for bridge contracts written so far

```bash
node --test tests/hard-c-production.test.mjs tests/hard-c-customers.test.mjs
```

Expected: Customers channel still works after generalising `notifyShopView`.

---

### Task 5: React `ProductionPanel` (dumb)

**Files:**
- Create: `components/shop/production-panel.tsx`
- Modify: `components/shop/shop-shell.tsx` (mount + `data-production-react`)

**Interfaces:**
- Consumes: `getKmlabsShop()`, `subscribeView("production")`, `shop.production.*`
- Produces: metrics, toolbar, board, empty — **no** schedule writes
- Partial checks: `useEffect` sets `input.indeterminate = !!partial`
- Tips: render tip text from descriptors (Tooltip or accessible description) — not `wirePinTips`
- `focusQuoteId`: when set, open matching card (`quoteId`), `scrollIntoView`, brief highlight class, then `production.clearFocus()`

- [ ] **Step 1: Scaffold panel** — `null` while snapshot null; subscribe pattern copy from `customers-panel.tsx` (`getView` / `subscribeView`).

- [ ] **Step 2: Paint metrics + toolbar** bound to intents (`setSearch`, `setView`, `setGroup`, `setShowCompleted`, `setSoonDays`).

- [ ] **Step 3: Recursive node painter** for `board.open` / `board.done` (details/summary for folds → `setFold`; checkboxes → `setPrints`; dates → `setSetDate` / `setEntryDate`; status → `setProdStatus`; legacy add/del/mins).

- [ ] **Step 4: Empty states** from `empty.kind` (copy tone of today’s big/sub2 strings).

- [ ] **Step 5: Mount in `ShopShell`**

```tsx
const productionReact = unlocked && section === "production";
// dataset.productionReact = "1" when active (mirror customersReact)
{productionReact ? <ProductionPanel /> : null}
```

Locally override global shop `th,td` padding if any production table headers appear (same Customers note).

- [ ] **Step 6: Extend `tests/hard-c-production.test.mjs`** — ShopShell imports `ProductionPanel`, sets `dataset.productionReact`.

---

### Task 6: Hide vanilla surface + Calendar focus path

**Files:**
- Modify: `webapp/index.html` — wrap Production panel body in `#productionVanillaSurface`; CSS `html[data-production-react="1"] #productionVanillaSurface{display:none !important}`; Calendar “See Production” handler; `renderProduction` skip paint when React active

**Interfaces:**
- Calendar jump (today ~`calModalProduction` handler): set `ui.prodGroup` / `prodView` / `prodShowCompleted` / clear search as today; set `prodFocusQuoteId = id`; `setTab("production")`; `renderProduction()`; **remove** `markProdSeg` DOM updates and `#prodBoard` `querySelector` / `scrollIntoView` on vanilla card.

- [ ] **Step 1: Wrapper + CSS** for vanilla surface (entire metrics+toolbar+board+empty inside `#panel-production`).

- [ ] **Step 2: When `productionReactPeelActive()`**, skip vanilla metrics/`prodBoard`/`prodEmpty` HTML updates; still `buildProductionShopView()`.

- [ ] **Step 3: Rewrite Calendar jump** to focus channel (no board DOM query). If quote not visible after filters, keep today’s toast behaviour via view-model emptiness or an explicit blob check against `productionVisible` **before** notify — do not query React DOM.

- [ ] **Step 4: Contract tests** — `id="productionVanillaSurface"`, CSS rule, Calendar handler no longer contains `data-prod-row` query for focus (assert absence of the old scroll pattern or presence of `prodFocusQuoteId` / `clearFocus`).

- [ ] **Step 5: Manual `pg:dev` smoke**
  1. Unlock → Production: metrics + board render in React
  2. Group / view / search / soon-days update
  3. Tick print → date appears; Calendar updates
  4. Invalid date → toast; field returns to stored value after rebuild
  5. Status → Done ticks prints
  6. Calendar modal “See Production” opens card and scrolls

---

### Task 7: Docs + ledger

**Files:**
- Modify: `docs/ui-ux-and-architecture-plan.md` — Production peel done/in-progress; Specs/Last plan pointers; NEXT remains further peels
- Modify: `docs/ui-ux-and-architecture-plan.history.md` — one line for Production hard-C
- Modify: `AGENTS.md` Learned — Production peel beside Customers
- Modify: `docs/superpowers/specs/2026-12-03-hard-c-production-design.md` — Status **accepted/landed** when verified

- [ ] **Step 1: Update ledger Open/Roadmap** — hard-C Production done (or in-progress if smoke pending); NEXT = further hard-C peels
- [ ] **Step 2: History + AGENTS one-liners**
- [ ] **Step 3: Mark spec status** after Task 6 smoke
- [ ] **Step 4: Full `npm test`** — re-derive pass count; record in ledger baseline hold

```bash
npm test
```

---

## Spec coverage (self-review)

| Spec requirement | Task |
|---|---|
| Project-wide view-model + dumb UI | Global Constraints + all tasks |
| Whole surface metrics/toolbar/board/empty | 2–5 |
| Open/done partition | 3 |
| Tip descriptors (no `#prodBoard` pin-tips) | 3, 5 |
| Indeterminate partial | 3, 5 |
| Split date intents | 4, 5 |
| `setProdStatus` → real helper + fan-out | 4 |
| No `load` intent | Global Constraints |
| `focusQuoteId` / Calendar jump | 4–6 |
| Single painter / hide vanilla | 6 |
| PREBUILD export-only `productionView` | 2 |
| `pg:dev` only; no live deploy gate | Global Constraints, 1, 6 |
| Ledger / AGENTS | 7 |

## Placeholder / consistency check

- Intent names match bridge type block in Task 4 and panel calls in Task 5.
- `notifyShopView` generalised so Customers tests keep passing (Task 4 Step 5).
- No commit steps (user must ask).
