# Calculator nest + dual access codes

**Status:** accepted — plan at `docs/superpowers/plans/2026-12-05-calculator-access-nest.md`  
**Date:** 2026-12-05  
**Slice:** shell + auth role for Calculator only  
**Related:** soft-C shell (`2026-12-03-orbyn-soft-c-design.md`), Stage A `/{section}` paths, `lib/auth.ts` / `auth_sessions`

> **This file is the design record — the *why*.** Implementation tasks land in a
> plan after this spec is approved. Do not start coding from this alone.

---

## Goal in one sentence

Unlock with either code into the **same** shop; put **Calculator** behind an
Orbyn-style nested submenu (3D / Cricut / Laser); let a KMLabs session see
**only** the 3D child; and **refuse** EddyB-only Calculator URLs when a KMLabs
session opens them (including typing the path by hand).

---

## Locked decisions

| # | Decision | Why |
|---|----------|-----|
| 1 | Same `app_state` workspace | Confirmed: one shop; KMLabs is lower visibility, not a second dataset |
| 2 | Server-enforced role, not UI-only hide | Confirmed; DevTools must not be enough to open EddyB Calculator kinds |
| 3 | Approach **1**: nested Calculator routes + session `role` | Approved |
| 4 | KMLabs: Calculator **parent** visible; **only** “3D Printing” child | Confirmed |
| 5 | EddyB: all Calculator children; EddyB code is a **superset** of KMLabs privilege | Confirmed |
| 6 | Cricut + Laser = **blank placeholder** panels this slice | No costing model yet |
| 7 | Manual URL to EddyB-only Calculator path while KMLabs → **blocked** (redirect to 3D Calculator home) | Confirmed this turn |
| 8 | Product tagging, quote hiding, Materials nest, real Cricut/Laser cost models → **deferred** | Out of this slice |

---

## Roles

| Env secret | Session `role` | Calculator children |
|------------|----------------|---------------------|
| `KMLABS_ACCESS_CODE` | `kmlabs` | 3D Printing only |
| `EDDYB_ACCESS_CODE` | `eddyb` | 3D Printing, Cricut, Laser |

- Either code mints a normal HttpOnly session (same cookie shape as today).
- `role` is stored on the `auth_sessions` row at mint time and read on every gate.
- Existing rows with no role (pre-migration) → treat as **`kmlabs`** (fail closed for EddyB-only surfaces).
- If both env values are set to the **same** non-empty string → unlock as **`eddyb`** (superset). Prefer not to configure that.
- Missing `KMLABS_ACCESS_CODE` still means the deployment is not configured (`503`), even if EddyB is set. EddyB is an *additional* code, not a replacement for the shop gate.
- Wrong-code rate limit unchanged: only failed attempts count; a correct code of either kind never does.

### Gate / session API surface

- `checkGate` returns `role` on success (`kmlabs` \| `eddyb`).
- `POST /api/session` JSON includes `{ ok: true, role }` after a successful unlock (and when an existing session is reused).
- Add **`GET /api/session`**: `{ ok: true, role }` for a valid cookie, else `401`. The shell needs role after reload without re-typing the code.
- Client bridge (`__kmlabsShop`): expose `getRole()` / `subscribeRole` (or fold into unlock subscription) so the sidebar and path writer can filter without reading secrets.

---

## Paths

Top-level Stage A sections stay one segment. Calculator gains an optional kind:

| Path | Kind | Who |
|------|------|-----|
| `/calculator` | `3d` (canonical home) | both roles |
| `/calculator/3d` | `3d` | both — normalize to `/calculator` (replace) |
| `/calculator/cricut` | `cricut` | **eddyb only** |
| `/calculator/laser` | `laser` | **eddyb only** |

Helpers live next to `lib/section-path.mjs` (same module or a small sibling):

- `CALCULATOR_KINDS = ['3d', 'cricut', 'laser']`
- `EDDYB_ONLY_CALCULATOR_KINDS = ['cricut', 'laser']`
- `pathForCalculator(kind)` → string
- `calculatorKindFromPathname(pathname)` → kind \| null (null if not under calculator)
- `sectionFromPathname` still returns `"calculator"` for `/calculator` and `/calculator/{kind}`; other multi-segment paths stay invalid for non-calculator sections.

Blob state:

- `state.tab` remains `"calculator"` for all three kinds (rate header / `RATE_TABS` / peel flags stay coherent).
- Add `state.calculatorKind` (`3d` \| `cricut` \| `laser`), default `3d`. Not a second top-level tab in `TABS`.
- `writeSectionPath` / popstate / boot: when tab is calculator, write `pathForCalculator(kind)` instead of bare `/calculator` when kind ≠ `3d` (or always write canonical paths from the helper).

Nav bridge:

- `requestSection('calculator')` → kind `3d`.
- Extend with `requestCalculatorKind(kind)` (or `requestSection('calculator', { kind })`) so the sidebar can open Cricut/Laser without inventing fake tab ids.

---

## URL blocking (KMLabs must not open EddyB Calculator paths)

Two channels exist today: **full document navigation** (type URL / refresh) and **in-app `history.pushState`** (soft-C section changes). Both must refuse.

### A. Cold / hard navigation (server)

Add a shop route that owns Calculator kinds, e.g. `app/(shop)/calculator/[[...kind]]/page.tsx` (static `calculator` segment wins over `[section]`).

On that page (and only for EddyB-only kinds):

1. Resolve session from the cookie (same hash lookup as `checkGate`).
2. If no session or `role !== 'eddyb'` → **`redirect('/calculator')`** (not a content page that briefly paints Laser/Cricut).
3. If `role === 'eddyb'` → `return null` like today’s section page (layout still mounts `ShopUI`).

`/calculator` via `[section]` stays valid for both roles and shows kind `3d`.

### B. Soft navigation / popstate / boot (client)

Role comes from unlock response + `GET /api/session` after reload.

- Sidebar never links EddyB-only kinds for `kmlabs`.
- Path writer never `pushState`s an EddyB-only path for `kmlabs`.
- If location already is `/calculator/cricut` or `/calculator/laser` (bookmark, stale history, forged push) and role is `kmlabs` → **`history.replaceState` to `/calculator`**, force `calculatorKind = '3d'`, do not mount the blank EddyB panel.

### C. What “blocked” means

- User ends on **3D Calculator** (`/calculator`), not a 403 HTML page and not an empty EddyB placeholder.
- No Cricut/Laser chrome or blank copy is shown to KMLabs.
- This slice has **no EddyB-only `app_state` fields** yet; when those appear, state read/write must filter by role in a later spec. Until then, URL + nav + session role are the enforcement surface.

---

## Sidebar (Orbyn nest shape)

`AppSidebar` Calculator entry becomes a **collapsible** parent (shadcn `SidebarMenu` + `Collapsible` / `SidebarMenuSub*`), matching OrbynAdmin’s Products nest shape — **not** Orbyn’s All / Storefront / Add Product labels.

Children:

| Label | Kind | Visible to |
|-------|------|------------|
| 3D Printing | `3d` | kmlabs, eddyb |
| Cricut | `cricut` | eddyb |
| Laser | `laser` | eddyb |

- Parent row: expands/collapses; activating parent (or sole child for KMLabs) opens 3D.
- KMLabs: parent still listed under Shop; submenu shows **only** 3D Printing (or parent-only with no empty EddyB stubs).
- Active state: section is calculator **and** `calculatorKind` matches.
- Other nav items (Products, Materials, …) stay flat this slice.

---

## Panels

| Kind | UI |
|------|----|
| `3d` | Existing `CalculatorPanel` / blob calculator (unchanged costing) |
| `cricut` | Blank placeholder: title “Cricut”, short “Coming soon” (or equivalent muted empty state). No rates, no forms. |
| `laser` | Same pattern for Laser |

`shop-shell`: mount today’s calculator React peel only when `section === 'calculator' && kind === '3d'`. Mount blank hosts for cricut/laser when role allows.

Vanilla `#panel-calculator` / rate header: only for kind `3d` (hide rate header on blank kinds so Update/Revert does not appear over an empty page).

---

## Config / ops

- `.env.example`: document `EDDYB_ACCESS_CODE` (optional locally; required only when EddyB unlock should work).
- `scripts/pglite-dev.mjs`: keep `KMLABS_ACCESS_CODE=test`; optionally set a distinct `EDDYB_ACCESS_CODE` in the generated env for manual checks (e.g. `eddyb`) — do not reuse `test`.
- Prebuild on Vercel: continue requiring `KMLABS_ACCESS_CODE`; do **not** require EddyB for deploy.
- Migration: `auth_sessions.role text not null default 'kmlabs'` with check constraint (`kmlabs` \| `eddyb`). Update insert/lookup SQL. Apply via normal migrate path; PGlite gets it on startup.

---

## Out of scope (explicit)

- Tagging products / materials as 3D vs Cricut vs Laser
- Hiding quotes that contain EddyB lines
- Real Cricut / Laser costing, rate sets, or Materials libraries for those crafts
- Nested Products / Materials nav
- Separate workspaces or deploys
- Changing public order-form catalog rules

Those stay for a later design once Calculator blanks have something to cost.

---

## Break-point checklist (for the plan / implementer)

- [ ] `EDDYB_ACCESS_CODE` unlocks with `role: eddyb`; KMLabs code → `role: kmlabs`
- [ ] `GET`/`POST /api/session` expose `role`; cookie sessions survive reload with role
- [ ] Sidebar: KMLabs sees Calculator → 3D only; EddyB sees three children
- [ ] `/calculator` shows 3D for both roles
- [ ] KMLabs cold load of `/calculator/cricut` or `/calculator/laser` redirects to `/calculator` (server)
- [ ] KMLabs soft/popstate path to those URLs replaces to `/calculator` and never paints blanks
- [ ] EddyB can open both blank pages; copy is placeholder only
- [ ] Pre-migration / null role behaves as KMLabs for EddyB-only paths
- [ ] Unit tests for path helpers + role matching; e2e or CDP smoke for redirect + nav filter on `pg:dev`
- [ ] No product/quote scoping shipped in this slice

---

## Open points resolved in conversation

1. Same workspace, KMLabs lower visibility → yes  
2. Server-enforced → yes  
3. Quotes with EddyB lines hidden from KMLabs → **deferred** (not this slice)  
4. Calculator nest (3D / Cricut / Laser blanks) + dual codes for that nest → **this slice**  
5. Manual EddyB Calculator URL as KMLabs → **block / redirect to 3D**
