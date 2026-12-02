# Orbyn soft-C Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Orbyn-shaped React chrome (sidebar + sticky header) around today’s shop client blob, without remounting the blob on section changes and without rebasing onto Orbyn mock data/APIs.

**Architecture:** `app/(shop)/layout.tsx` mounts `ShopUI` once beside sidebar/header. Section page only validates the slug. Sidebar calls `window.__kmlabsShop.requestSection` → `guardRateDraft` + `setTab`; Stage A History sync stays authoritative for the URL. `#tabbarShell` is CSS-hidden under `html[data-shop-shell="1"]`.

**Tech Stack:** Next.js App Router; React 19; shadcn sidebar (base-maia / `@base-ui`); Remix icons; existing vanilla shop client; `node:test`; Playwright.

**Spec:** `docs/superpowers/specs/2026-12-03-orbyn-soft-c-design.md`

## Global Constraints

- Never verify against the live shop. `npm test` / `pg:dev` `:3999` code `test`.
- Do **not** commit unless the user explicitly asks (skip plan commit steps).
- Hold **≥742** tests; raise only with new/retargeted coverage.
- Shell/UI only — no Orbyn mock `@/data`, TeamSwitcher, NavUser, ThemeCustomizer, ⌘K, notifications.
- Keep `shop-model` / domain / `sync` / `app_state` / access gate / `#rateHeader` / dialogs in the blob.
- Slugs = Stage A ids from `lib/section-path.mjs`.
- Nav for sections = bridge + `setTab`, not Next `Link` remounts of the blob.
- Look this tranche = chrome only (do not restyle every shop panel).

## File map

| File | Responsibility |
|------|----------------|
| `docs/superpowers/specs/2026-12-03-orbyn-soft-c-design.md` | Design |
| `app/(shop)/layout.tsx` | Shell + `<ShopUI />` once |
| `app/(shop)/[section]/page.tsx` | Validate section; empty body |
| `app/[section]/page.tsx` | Remove after move |
| `components/shop/shop-nav.ts` | Seven section labels + icons |
| `components/shop/app-sidebar.tsx` | Flat nav → bridge |
| `components/shop/app-header.tsx` | Trigger + section title |
| `components/ui/sidebar.tsx` (+ peers) | shadcn CLI |
| `webapp/index.html` | `__kmlabsShop` + subscribe from `applyTab` |
| shop CSS (prebuild style slice) | hide `#tabbarShell` under shell |
| `tests/section-urls-routes.test.mjs` | Retarget ShopUI → layout |
| `tests/soft-c-shell.test.mjs` | Bridge + shell contracts |
| ledger / history / `AGENTS.md` | soft-C done → NEXT=hard-C |

---

### Task 1: Docs already authored

Design + this plan land before code. Ledger Specs/Last plan update is Task 5.

- [x] **Step 1: Design + plan files present under `docs/superpowers/`**

---

### Task 2: Route group + mount-once

**Files:**
- Create: `app/(shop)/layout.tsx`
- Create: `app/(shop)/[section]/page.tsx`
- Delete: `app/[section]/page.tsx`
- Modify: `tests/section-urls-routes.test.mjs`

**Interfaces:**
- Consumes: `ShopUI`, `isShopSection`
- Produces: layout-owned `ShopUI`; section page returns `null` after validation

- [x] **Step 1: Write failing/retargeted route tests**

```js
test("shop layout mounts ShopUI once", async () => {
  const src = await readFile(new URL("../app/(shop)/layout.tsx", import.meta.url), "utf8");
  assert.match(src, /ShopUI/);
});

test("section page validates with section-path and calls notFound", async () => {
  const src = await readFile(
    new URL("../app/(shop)/[section]/page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(src, /isShopSection/);
  assert.match(src, /notFound/);
  assert.doesNotMatch(src, /<ShopUI\s*\/>/);
});
```

- [x] **Step 2: Run — expect FAIL** (paths missing)

Run: `node --test tests/section-urls-routes.test.mjs`

- [x] **Step 3: Add layout + move section page**

`app/(shop)/layout.tsx`:

```tsx
import ShopUI from "../shop-ui";

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <ShopUI />
      {children}
    </>
  );
}
```

`app/(shop)/[section]/page.tsx`: same validation as today; return `null` instead of `<ShopUI />`. Delete `app/[section]/page.tsx`.

- [x] **Step 4: Run route tests — PASS; e2e section URLs — 9 passed**

Run: `node --test tests/section-urls-routes.test.mjs`  
Run: `npm run e2e -- e2e/smoke.spec.mjs -g "section URLs"`  
Expected: PASS

- [ ] **Step 5: Commit** — skip unless user asks

---

### Task 3: Client bridge + hide tabbar

**Files:**
- Modify: `webapp/index.html` (`applyTab`, boot)
- Modify: shop `<style>` (or CSS that prebuild embeds) for `#tabbarShell`
- Create: `tests/soft-c-shell.test.mjs`
- Modify: `package.json` `scripts.test` to include the new test
- Modify: `app/shop-ui.tsx` or a tiny client effect in layout to set `data-shop-shell`

**Interfaces:**
- Produces:
  - `window.__kmlabsShop.requestSection(id, trigger?)`
  - `window.__kmlabsShop.getSection()`
  - `window.__kmlabsShop.subscribe(listener) → unsubscribe`
- `html[data-shop-shell="1"] #tabbarShell { display: none !important; }`

- [x] **Step 1: Failing source tests**

```js
test("client exposes __kmlabsShop bridge", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /__kmlabsShop/);
  assert.match(html, /requestSection/);
  assert.match(html, /getSection/);
  assert.match(html, /subscribe/);
});

test("shell CSS hides tabbarShell", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /data-shop-shell/);
  assert.match(html, /#tabbarShell/);
});
```

- [x] **Step 2: Run — expect FAIL**

- [x] **Step 3: Implement bridge**

Near `wireTabs` / after helpers exist:

```js
var shopSectionListeners = [];
function notifyShopSection() {
  for (var i = 0; i < shopSectionListeners.length; i++) {
    try { shopSectionListeners[i](state.tab); } catch (e) {}
  }
}
function requestShopSection(id, trigger) {
  if (!tabExists(id)) return;
  if (id === state.tab) return;
  var go = function () { setTab(id, { focus: false }); };
  if (RATE_TABS.indexOf(state.tab) < 0) go();
  else guardRateDraft(trigger || null, go);
}
window.__kmlabsShop = {
  requestSection: requestShopSection,
  getSection: function () { return state.tab; },
  subscribe: function (fn) {
    if (typeof fn !== "function") return function () {};
    shopSectionListeners.push(fn);
    return function () {
      shopSectionListeners = shopSectionListeners.filter(function (x) { return x !== fn; });
    };
  }
};
```

Call `notifyShopSection()` at end of `applyTab`.

CSS in shop styles:

```css
html[data-shop-shell="1"] #tabbarShell { display: none !important; }
```

Client component or `ShopUI` effect: `document.documentElement.dataset.shopShell = "1"` on mount; clear on unmount.

- [x] **Step 4: Run soft-c + section client tests — PASS**

- [ ] **Step 5: Commit** — skip unless user asks

---

### Task 4: Orbyn-shaped chrome

**Files:**
- Create: `components/shop/shop-nav.ts`, `app-sidebar.tsx`, `app-header.tsx`
- Add: `components/ui/sidebar.tsx` (+ shadcn peers)
- Modify: `app/(shop)/layout.tsx`

**Interfaces:**
- Consumes: `__kmlabsShop`, `SHOP_SECTIONS` labels
- Produces: sidebar + header wired like Orbyn `(app)/layout` without ThemeCustomizer

- [x] **Step 1: Add shadcn sidebar**

Run: `npx shadcn@latest add sidebar --yes` (accept peers needed for this style). Prefer Remix icons already in the project (`@remixicon/react`).

- [x] **Step 2: `shop-nav.ts`**

```ts
import type { RemixiconComponentType } from "@remixicon/react";
// Map each of: products, materials, calculator, quotation, customers, production, calendar
// to { id, title, icon } matching TABS labels in webapp/index.html.
export type ShopNavItem = { id: string; title: string; icon: RemixiconComponentType };
export const SHOP_NAV: ShopNavItem[];
export function shopNavTitle(id: string): string;
```

- [x] **Step 3: Sidebar + header**

`AppSidebar`: `SidebarMenuButton` per item; `onClick` → `__kmlabsShop.requestSection(id)`; active when `getSection()` / subscribe matches; close mobile on navigate.

`AppHeader`: sticky; `SidebarTrigger`; current title via `shopNavTitle`.

- [x] **Step 4: Wire layout**

```tsx
<SidebarProvider>
  <AppSidebar />
  <SidebarInset>
    <AppHeader />
    <div className="min-w-0 flex-1">
      <ShopUI />
      {children}
    </div>
  </SidebarInset>
</SidebarProvider>
```

- [x] **Step 5: pg:dev smoke** — sidebar switches sections; dirty rate prompts; Back keeps Stage A guard. E2e section URLs still pass.

- [ ] **Step 6: Commit** — skip unless user asks

---

### Task 5: Verify + ledger

**Files:**
- `docs/ui-ux-and-architecture-plan.md`
- `docs/ui-ux-and-architecture-plan.history.md`
- `AGENTS.md`
- Spec break-point checklist → checked

- [x] **Step 1: `npm test`** — ≥742 pass

- [x] **Step 2: `npm run e2e -- e2e/smoke.spec.mjs -g "section URLs"`** — 9 passed

- [x] **Step 3: Ledger** — soft-C **done**; **NEXT=hard-C**; Specs/Last plan → soft-C files; history row; `AGENTS.md` next = hard-C peels

- [x] **Step 4: Spec checklist** — all checked

- [ ] **Step 5: Commit** — skip unless user asks

---

## Self-review (plan vs spec)

| Spec requirement | Task |
|---|---|
| ShopUI once in layout | 2 |
| Section page validate-only | 2 |
| `__kmlabsShop` bridge + rate guard | 3 |
| Hide `#tabbarShell` under shell | 3 |
| Orbyn-shaped sidebar/header, no mocks | 4 |
| E2e + ledger soft-C done | 5 |
