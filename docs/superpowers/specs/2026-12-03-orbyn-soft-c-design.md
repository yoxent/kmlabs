# Orbyn soft-C (React shell + shop blob)

Date: 2026-12-03  
Status: landed 2026-12-03  
Ledger: `docs/ui-ux-and-architecture-plan.md` (soft-C)  
History: `docs/ui-ux-and-architecture-plan.history.md`  
Ref: `masondevx/orbynadmin` `(app)/layout` + `AppSidebar` / `AppHeader` shape only

## Problem

Stage A gives `/{section}` paths while chrome is still the vanilla `#tabbarShell`.
A full vanilla `view-*` of every tab before React would double-tax peels under
Orbyn. Soft-C puts Orbyn-shaped chrome around today’s client blob first.

## Decision

React `(shop)` layout: sidebar + sticky header + **one** `ShopUI` mount. Shop
logic stays in the blob (`shop-model` / domain / `sync` / `app_state` / gate /
`#rateHeader` / dialogs). No Orbyn mock data, dashboards, TeamSwitcher, NavUser,
ThemeCustomizer, ⌘K, or notifications.

### Mount once

`ShopUI` lives in `app/(shop)/layout.tsx`. `app/(shop)/[section]/page.tsx` only
validates the slug (`isShopSection` → else `notFound`) and renders nothing.
Section changes must not remount `dangerouslySetInnerHTML` / `AppScript`.

### Nav bridge (not Next `Link` for sections)

```
window.__kmlabsShop = {
  requestSection(id, trigger?),  // guardRateDraft + setTab (same as #tabbar)
  getSection(),                  // state.tab
  subscribe(listener)            // fired from applyTab
}
```

URL: existing `writeSectionPath` / `popstate` (Stage A). Active nav:
`document.body` `data-tab` (set in `applyTab`) and/or `subscribe`.

### Hide vanilla tabbar

`html[data-shop-shell="1"]` → CSS-hide `#tabbarShell` (markup kept for hard-C).
Mobile More unused while shell is on; collapsible sidebar/sheet replaces it.

### Hide vanilla topbar (Look chrome, 2026-12-03)

Same flag hides `header.topbar`. Brand moves to floating `AppSidebar` lg
row; Order form + theme live in `AppHeader` (`h-16`). Markup kept so
`#storeBack` / theme listeners still work via click-through.

### Look this tranche

Chrome only. Do not restyle every shop panel; do not restyle `#tabbar` then
replace it. Remix icons; shadcn `sidebar` for this repo’s base-maia / `@base-ui`
stack — not Tabler, not wholesale Orbyn vendor. Floating brand + header
actions shaped after Orbyn without TeamSwitcher / ⌘K / NavUser.

## Out of scope

- hard-C section peels; quote renderer; bundling
- React rate dialogs; `#rateHeader` → `PageHeader`
- Hash routes; live DB verification
- Orbyn mock API rebase

## Break-point checklist

- [x] `ShopUI` only in `(shop)/layout` (not in section page)
- [x] Section page validates + empty body
- [x] `__kmlabsShop.requestSection` uses rate-leave guard + `setTab`
- [x] `#tabbarShell` hidden under `data-shop-shell`
- [x] `header.topbar` hidden under `data-shop-shell` (Look chrome)
- [x] No Orbyn mock nav/data/customizer
- [x] E2e section URLs green; unit floor held
