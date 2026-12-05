# Calculator nest + dual access codes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nested Calculator nav (3D / Cricut / Laser blanks) with session roles from `KMLABS_ACCESS_CODE` vs `EDDYB_ACCESS_CODE`, and hard redirects when a KMLabs session opens EddyB-only Calculator URLs.

**Spec:** `docs/superpowers/specs/2026-12-05-calculator-access-nest-design.md`

**Architecture:** Pure helpers for role matching and calculator paths; `auth_sessions.role` stamped at unlock; `GET`/`POST /api/session` expose `role`; Next route under `app/(shop)/calculator/` redirects KMLabs away from EddyB kinds on cold load; blob + shell keep kind in memory/URL (not `app_state`) and refuse soft navigations the same way. Cricut/Laser are placeholder panels only.

**Tech Stack:** Next.js App Router, PGlite/`auth_sessions`, `lib/auth.ts`, soft-C React shell (`AppSidebar`), Base UI Collapsible, `node:test`, Playwright/`pg:dev` for smoke.

## Global Constraints

- **Never run `npm run build`** — it runs `migrate` against `.env.local` (live DB).
- **Never verify against the live shop.** Use `pg:dev` on `:3999`, codes `test` / `eddyb`.
- **Do not** put `calculatorKind` into shared `app_state` / `commit()` payload — memory + URL only.
- **Do not** ship product tagging, quote hiding, or real Cricut/Laser costing (spec out-of-scope).
- Every new `tests/*.test.mjs` **must** be listed in `package.json` `scripts.test` (`tests/test-script-guard.test.mjs`).
- Prefer `Write`/`StrReplace` for tracked files (never PowerShell `>` / `Copy-Item` restore).
- After `PREBUILD_MODULES` or `lib/section-path.mjs` changes with `pg:dev` already up: `npm run pg:sync` once.
- Commits only when the user asks (skip commit steps unless told to commit).

---

## File map

| File | Responsibility |
|------|----------------|
| `lib/access-role.mjs` | **create** — pure `matchAccessRole`, `canAccessCalculatorKind`, role constants |
| `lib/section-path.mjs` | **modify** — calculator kinds + path parse/write helpers; nested `/calculator/{kind}` still yields section `calculator` |
| `migrations/008_auth_sessions_role.sql` | **create** — `role` column on `auth_sessions` |
| `lib/session.mjs` | **modify** — insert/lookup SQL include `role` |
| `lib/auth.ts` | **modify** — dual codes, role on gate + `startSession` |
| `app/api/session/route.ts` | **modify** — POST returns `role`; add GET |
| `app/(shop)/calculator/[[...kind]]/page.tsx` | **create** — server redirect for EddyB-only kinds |
| `components/ui/collapsible.tsx` | **create** — Base UI Collapsible wrapper |
| `components/shop/shop-nav.ts` | **modify** — Calculator children metadata |
| `components/shop/app-sidebar.tsx` | **modify** — collapsible Calculator nest filtered by role |
| `components/shop/calculator-placeholder-panel.tsx` | **create** — Cricut/Laser blank UI |
| `components/shop/shop-shell.tsx` | **modify** — mount 3D vs placeholder by kind |
| `components/shop/kmlabs-shop.ts` | **modify** — role + calculator kind on bridge |
| `webapp/index.html` | **modify** — kind/URL/role/gateCheck/bridge |
| `.env.example` | **modify** — document `EDDYB_ACCESS_CODE` |
| `scripts/pglite-dev.mjs` | **modify** — write `EDDYB_ACCESS_CODE=eddyb` into sandbox `.env.local` |
| `tests/access-role.test.mjs` | **create** |
| `tests/section-path.test.mjs` | **modify** |
| `tests/session.test.mjs` | **modify** — SQL pins for role |
| `tests/section-urls-routes.test.mjs` | **modify** — calculator page pins |
| `tests/soft-c-shell.test.mjs` | **modify** — nest + role bridge pins |
| `package.json` | **modify** — register new tests |
| `AGENTS.md` | **modify** — access-model + workspace facts for dual codes / Calculator nest |
| Spec status line | **modify** — mark accepted |

---

### Task 1: Pure role + calculator path helpers

**Files:**
- Create: `lib/access-role.mjs`
- Create: `tests/access-role.test.mjs`
- Modify: `lib/section-path.mjs`
- Modify: `tests/section-path.test.mjs`
- Modify: `package.json` (`scripts.test` — add `tests/access-role.test.mjs`)

**Interfaces:**
- Produces:
  - `ACCESS_ROLES = Object.freeze(['kmlabs', 'eddyb'])`
  - `DEFAULT_ACCESS_ROLE = 'kmlabs'`
  - `matchAccessRole(supplied, kmlabsCode, eddybCode) → 'kmlabs' | 'eddyb' | null`
  - `canAccessCalculatorKind(role, kind) → boolean`
  - `CALCULATOR_KINDS = Object.freeze(['3d', 'cricut', 'laser'])`
  - `EDDYB_ONLY_CALCULATOR_KINDS = Object.freeze(['cricut', 'laser'])`
  - `DEFAULT_CALCULATOR_KIND = '3d'`
  - `isCalculatorKind(id) → boolean`
  - `pathForCalculator(kind) → string | null` (`3d` → `/calculator`; others → `/calculator/{kind}`)
  - `calculatorKindFromPathname(pathname) → kind | null`
  - `sectionFromPathname` returns `"calculator"` for `/calculator` and `/calculator/{validKind}`; still `null` for `/customers/extra`

- [ ] **Step 1: Write failing tests for `access-role`**

Create `tests/access-role.test.mjs`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_ACCESS_ROLE,
  matchAccessRole,
  canAccessCalculatorKind,
} from "../lib/access-role.mjs";

test("matchAccessRole: empty kmlabs code never matches", () => {
  assert.equal(matchAccessRole("x", "", "eddyb"), null);
  assert.equal(matchAccessRole("eddyb", "", "eddyb"), null);
});

test("matchAccessRole: kmlabs code", () => {
  assert.equal(matchAccessRole("shop", "shop", "eddyb"), "kmlabs");
});

test("matchAccessRole: eddyb code", () => {
  assert.equal(matchAccessRole("eddyb", "shop", "eddyb"), "eddyb");
});

test("matchAccessRole: identical codes unlock as eddyb", () => {
  assert.equal(matchAccessRole("same", "same", "same"), "eddyb");
});

test("matchAccessRole: wrong code", () => {
  assert.equal(matchAccessRole("nope", "shop", "eddyb"), null);
});

test("canAccessCalculatorKind", () => {
  assert.equal(canAccessCalculatorKind("kmlabs", "3d"), true);
  assert.equal(canAccessCalculatorKind("kmlabs", "cricut"), false);
  assert.equal(canAccessCalculatorKind("kmlabs", "laser"), false);
  assert.equal(canAccessCalculatorKind("eddyb", "cricut"), true);
  assert.equal(canAccessCalculatorKind("eddyb", "laser"), true);
  assert.equal(canAccessCalculatorKind(DEFAULT_ACCESS_ROLE, "laser"), false);
});
```

- [ ] **Step 2: Run tests — expect FAIL (module missing)**

Run: `node --test tests/access-role.test.mjs`  
Expected: fail to resolve `../lib/access-role.mjs`

- [ ] **Step 3: Implement `lib/access-role.mjs`**

```js
export const ACCESS_ROLES = Object.freeze(["kmlabs", "eddyb"]);
export const DEFAULT_ACCESS_ROLE = "kmlabs";

function norm(s) {
  return typeof s === "string" ? s.trim() : "";
}

/* Single matcher used by auth.ts and unit tests. timingSafeEqual so the HTTP
   gate does not grow a second string-compare path. */
import { timingSafeEqual } from "node:crypto";

function safeEqual(a, b) {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) {
    const len = Math.max(ab.length, bb.length, 1);
    const pa = Buffer.alloc(len);
    const pb = Buffer.alloc(len);
    ab.copy(pa);
    bb.copy(pb);
    timingSafeEqual(pa, pb);
    return false;
  }
  return timingSafeEqual(ab, bb);
}

export function matchAccessRole(supplied, kmlabsCode, eddybCode) {
  const got = norm(supplied);
  const km = norm(kmlabsCode);
  const ed = norm(eddybCode);
  if (!got || !km) return null;
  /* EddyB first so identical configured secrets unlock as the superset. */
  if (ed && safeEqual(got, ed)) return "eddyb";
  if (safeEqual(got, km)) return "kmlabs";
  return null;
}

export function canAccessCalculatorKind(role, kind) {
  const r = role === "eddyb" ? "eddyb" : DEFAULT_ACCESS_ROLE;
  if (kind === "3d") return true;
  if (kind === "cricut" || kind === "laser") return r === "eddyb";
  return false;
}
```

- [ ] **Step 4: Extend `tests/section-path.test.mjs`**

Add (keep existing `/customers/extra` → null):

```js
import {
  // ...existing
  CALCULATOR_KINDS,
  DEFAULT_CALCULATOR_KIND,
  pathForCalculator,
  calculatorKindFromPathname,
  isCalculatorKind,
} from "../lib/section-path.mjs";

test("calculator kinds and paths", () => {
  assert.deepEqual([...CALCULATOR_KINDS], ["3d", "cricut", "laser"]);
  assert.equal(DEFAULT_CALCULATOR_KIND, "3d");
  assert.equal(pathForCalculator("3d"), "/calculator");
  assert.equal(pathForCalculator("cricut"), "/calculator/cricut");
  assert.equal(pathForCalculator("laser"), "/calculator/laser");
  assert.equal(pathForCalculator("nope"), null);
  assert.equal(isCalculatorKind("cricut"), true);
});

test("sectionFromPathname accepts calculator kinds", () => {
  assert.equal(sectionFromPathname("/calculator"), "calculator");
  assert.equal(sectionFromPathname("/calculator/cricut"), "calculator");
  assert.equal(sectionFromPathname("/calculator/laser"), "calculator");
  assert.equal(sectionFromPathname("/calculator/3d"), "calculator");
  assert.equal(sectionFromPathname("/calculator/nope"), null);
  assert.equal(sectionFromPathname("/customers/extra"), null);
});

test("calculatorKindFromPathname", () => {
  assert.equal(calculatorKindFromPathname("/calculator"), "3d");
  assert.equal(calculatorKindFromPathname("/calculator/"), "3d");
  assert.equal(calculatorKindFromPathname("/calculator/3d"), "3d");
  assert.equal(calculatorKindFromPathname("/calculator/cricut"), "cricut");
  assert.equal(calculatorKindFromPathname("/quotation"), null);
});
```

- [ ] **Step 5: Implement path helpers in `lib/section-path.mjs`**

Update `sectionFromPathname`:

```js
export const CALCULATOR_KINDS = Object.freeze(["3d", "cricut", "laser"]);
export const EDDYB_ONLY_CALCULATOR_KINDS = Object.freeze(["cricut", "laser"]);
export const DEFAULT_CALCULATOR_KIND = "3d";

export function isCalculatorKind(id) {
  return typeof id === "string" && CALCULATOR_KINDS.indexOf(id) >= 0;
}

export function pathForCalculator(kind) {
  if (!isCalculatorKind(kind)) return null;
  if (kind === "3d") return "/calculator";
  return "/calculator/" + kind;
}

export function calculatorKindFromPathname(pathname) {
  if (typeof pathname !== "string" || !pathname) return null;
  var path = pathname.split("?")[0].split("#")[0];
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  var parts = path.split("/").filter(Boolean);
  if (parts[0] !== "calculator") return null;
  if (parts.length === 1) return DEFAULT_CALCULATOR_KIND;
  if (parts.length === 2 && isCalculatorKind(parts[1])) return parts[1];
  return null;
}

export function sectionFromPathname(pathname) {
  // ... normalize path as today ...
  var parts = path.split("/").filter(Boolean);
  if (parts.length === 1) return isShopSection(parts[0]) ? parts[0] : null;
  if (parts.length === 2 && parts[0] === "calculator" && isCalculatorKind(parts[1])) {
    return "calculator";
  }
  return null;
}
```

- [ ] **Step 6: Register test + run**

Add `tests/access-role.test.mjs` to `package.json` `scripts.test`.  
Run: `node --test tests/access-role.test.mjs tests/section-path.test.mjs`  
Expected: PASS

- [ ] **Step 7: Commit** (only if user asked)

```bash
git add lib/access-role.mjs lib/section-path.mjs tests/access-role.test.mjs tests/section-path.test.mjs package.json
git commit -m "$(cat <<'EOF'
feat: add access-role and nested calculator path helpers

EOF
)"
```

---

### Task 2: Migration + session SQL + auth gate roles

**Files:**
- Create: `migrations/008_auth_sessions_role.sql`
- Modify: `lib/session.mjs` (LOOKUP + INSERT)
- Modify: `lib/auth.ts`
- Modify: `tests/session.test.mjs`
- Test: also pin migration text from `tests/session.test.mjs` (already reads `005_…`)

**Interfaces:**
- Consumes: `matchAccessRole` from `lib/access-role.mjs`
- Produces:
  - `startSession(trusted?: boolean, role?: AccessRole): Promise<string>`
  - `Gate = { ok: true; usedCode: boolean; role: 'kmlabs' | 'eddyb' } | { ok: false; response }`
  - `configuredEddyBCode(): string`
  - Session lookup returns role; missing/null → `kmlabs`

- [ ] **Step 1: Write failing session SQL pins**

In `tests/session.test.mjs`, extend the migration/SQL assertions:

```js
test("auth_sessions role column migration exists", async () => {
  const sqlText = await readFile("migrations/008_auth_sessions_role.sql", "utf8");
  assert.match(sqlText, /alter table.*auth_sessions/i);
  assert.match(sqlText, /\brole\b/);
  assert.match(sqlText, /kmlabs/);
  assert.match(sqlText, /eddyb/);
});

test("session SQL reads and writes role", async () => {
  const { SESSION_LOOKUP_SQL, SESSION_INSERT_SQL } = await import("../lib/session.mjs");
  assert.match(SESSION_LOOKUP_SQL, /\brole\b/);
  assert.match(SESSION_INSERT_SQL, /\brole\b/);
});
```

- [ ] **Step 2: Run — expect FAIL (no migration / no role in SQL)**

Run: `node --test tests/session.test.mjs`  
Expected: FAIL on new tests

- [ ] **Step 3: Add migration `migrations/008_auth_sessions_role.sql`**

```sql
-- Role stamped when the access code is traded for a session. kmlabs is the
-- restricted view; eddyb is the superset. Default kmlabs fail-closes EddyB-only
-- Calculator surfaces for rows created before this column existed.
alter table public.auth_sessions
  add column if not exists role text not null default 'kmlabs';

alter table public.auth_sessions
  drop constraint if exists auth_sessions_role_check;

alter table public.auth_sessions
  add constraint auth_sessions_role_check
  check (role in ('kmlabs', 'eddyb'));
```

- [ ] **Step 4: Update `lib/session.mjs` SQL**

```js
export const SESSION_LOOKUP_SQL = `select last_seen_at, role from auth_sessions
 where token_hash = $1 and expires_at > now()`;

export const SESSION_INSERT_SQL = `insert into auth_sessions (token_hash, expires_at, role)
values ($1, now() + make_interval(secs => $2), $3)
on conflict (token_hash) do update
   set expires_at = excluded.expires_at,
       last_seen_at = now(),
       role = excluded.role`;
```

- [ ] **Step 5: Wire `lib/auth.ts`**

- Import `matchAccessRole`, `DEFAULT_ACCESS_ROLE` from `./access-role.mjs`.
- `configuredEddyBCode()` → trim `EDDYB_ACCESS_CODE`.
- `checkGate`: still 503 if `KMLABS_ACCESS_CODE` empty.
- On valid session row: `role = row.role === 'eddyb' ? 'eddyb' : 'kmlabs'`; return `{ ok: true, usedCode: false, role }`.
- On code header: `const role = matchAccessRole(supplied, configuredCode(), configuredEddyBCode());` if role → `{ ok: true, usedCode: true, role }`; else existing rate-limit path.
- `startSession(trusted = false, role = DEFAULT_ACCESS_ROLE)`: pass role as third SQL param (`role === 'eddyb' ? 'eddyb' : 'kmlabs'`).

- [ ] **Step 6: Run session tests**

Run: `node --test tests/session.test.mjs tests/access-role.test.mjs`  
Expected: PASS

- [ ] **Step 7: Commit** (only if user asked)

---

### Task 3: Session API returns role (`GET` + `POST`)

**Files:**
- Modify: `app/api/session/route.ts`
- Create: `tests/session-api-role.test.mjs` (source pins — no live server required)
- Modify: `package.json` (`scripts.test`)

**Interfaces:**
- Consumes: `checkGate`, `startSession(trusted, role)`
- Produces: JSON `{ ok: true, role: 'kmlabs' | 'eddyb' }` on GET (valid session) and POST (unlock or existing session)

- [ ] **Step 1: Failing source pin test**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const src = () => readFile(new URL("../app/api/session/route.ts", import.meta.url), "utf8");

test("POST /api/session returns role", async () => {
  const text = await src();
  assert.match(text, /export async function POST/);
  assert.match(text, /role/);
  assert.match(text, /startSession\(/);
});

test("GET /api/session returns role for a valid cookie", async () => {
  const text = await src();
  assert.match(text, /export async function GET/);
  assert.match(text, /role/);
});
```

- [ ] **Step 2: Run — expect FAIL on GET export**

- [ ] **Step 3: Implement route**

`POST`: on success, `Response.json({ ok: true, role: gate.role }, …)`; when minting, `startSession(trusted, gate.role)`.

`GET`:

```ts
export async function GET(request: Request) {
  const gate = await checkGate(request);
  if (!gate.ok) return gate.response;
  return Response.json({ ok: true, role: gate.role }, { headers: noStore });
}
```

Note: `GET` with a code header alone could mint usedCode without cookie — acceptable (same as other gated GETs); prefer documenting that clients use cookie after unlock. Do **not** call `startSession` from GET.

- [ ] **Step 4: Register test + run PASS**

- [ ] **Step 5: Commit** (only if user asked)

---

### Task 4: Server redirect for EddyB-only Calculator URLs

**Files:**
- Create: `app/(shop)/calculator/[[...kind]]/page.tsx`
- Create: `lib/session-role.ts` (or `.mjs`) helper `sessionRoleFromCookieHeader(cookieHeader): Promise<'kmlabs'|'eddyb'|null>` used by the page — keep DB lookup next to auth, export from `lib/auth.ts` as `readSessionRole(request: Request): Promise<AccessRole | null>` to avoid duplication
- Modify: `tests/section-urls-routes.test.mjs`
- Prefer exporting `readSessionRole` from `lib/auth.ts` rather than a new file if thin

**Interfaces:**
- Consumes: `canAccessCalculatorKind`, `isCalculatorKind`, `DEFAULT_CALCULATOR_KIND`, `readSessionRole`
- Produces: RSC page that `redirect('/calculator')` when role cannot access kind

- [ ] **Step 1: Failing route pin**

```js
test("calculator kind page redirects KMLabs away from eddyb kinds", async () => {
  const src = await readFile(
    new URL("../app/(shop)/calculator/[[...kind]]/page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(src, /redirect\(/);
  assert.match(src, /canAccessCalculatorKind|EDDYB_ONLY|cricut|laser/);
  assert.match(src, /readSessionRole|checkGate/);
  assert.doesNotMatch(src, /<ShopUI\s*\/>/);
});
```

- [ ] **Step 2: Implement `readSessionRole` on `lib/auth.ts`**

Reuse session lookup: if token valid return role; else `null`.

- [ ] **Step 3: Create page**

```tsx
import { notFound, redirect } from "next/navigation";
import { readSessionRole } from "../../../../lib/auth";
import {
  canAccessCalculatorKind,
  /* from section-path — re-export canAccess from access-role in page */
} from "../../../../lib/access-role.mjs";
import {
  DEFAULT_CALCULATOR_KIND,
  isCalculatorKind,
} from "../../../../lib/section-path.mjs";
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "../../../../lib/session.mjs";

export const dynamic = "force-dynamic";

export default async function CalculatorKindPage({
  params,
}: {
  params: Promise<{ kind?: string[] }>;
}) {
  const { kind: parts } = await params;
  const raw = !parts || parts.length === 0 ? DEFAULT_CALCULATOR_KIND : parts[0];
  if (parts && parts.length > 1) notFound();
  if (!isCalculatorKind(raw)) notFound();
  if (raw === "3d") redirect("/calculator");

  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value ?? "";
  const role = (await readSessionRoleFromToken(token)) ?? "kmlabs";
  if (!canAccessCalculatorKind(role, raw)) redirect("/calculator");
  return null;
}
```

Implement `readSessionRoleFromToken` / wire cookie → auth cleanly (exact names in auth.ts; page must not embed SQL).

Also: bare `/calculator` continues to resolve via `app/(shop)/[section]/page.tsx` (section `calculator`) — no redirect loop.

- [ ] **Step 4: Run `node --test tests/section-urls-routes.test.mjs` — PASS**

- [ ] **Step 5: Commit** (only if user asked)

---

### Task 5: Collapsible UI + sidebar nest (role-filtered)

**Files:**
- Create: `components/ui/collapsible.tsx`
- Modify: `components/shop/shop-nav.ts`
- Modify: `components/shop/app-sidebar.tsx`
- Modify: `components/shop/kmlabs-shop.ts`
- Modify: `tests/soft-c-shell.test.mjs`

**Interfaces:**
- Bridge additions:
  - `getRole(): 'kmlabs' | 'eddyb'`
  - `subscribeRole(fn): () => void`
  - `getCalculatorKind(): '3d' | 'cricut' | 'laser'`
  - `subscribeCalculatorKind(fn): () => void`
  - `requestCalculatorKind(kind: string, trigger?: Element | null): void`
- Nav: `CALCULATOR_NAV_CHILDREN = [{ id: '3d', title: '3D Printing' }, { id: 'cricut', title: 'Cricut' }, { id: 'laser', title: 'Laser' }]`

- [ ] **Step 1: Failing soft-c pins**

```js
test("AppSidebar nests Calculator children", async () => {
  const src = await readFile(new URL("../components/shop/app-sidebar.tsx", import.meta.url), "utf8");
  assert.match(src, /Collapsible|SidebarMenuSub/);
  assert.match(src, /3D Printing|cricut|Cricut/);
  assert.match(src, /getRole|subscribeRole/);
  assert.match(src, /requestCalculatorKind/);
});

test("shop-nav lists calculator children", async () => {
  const src = await readFile(new URL("../components/shop/shop-nav.ts", import.meta.url), "utf8");
  assert.match(src, /CALCULATOR_NAV_CHILDREN|cricut|laser/);
});
```

- [ ] **Step 2: Add `components/ui/collapsible.tsx`** (Base UI, mirror `separator.tsx` style)

```tsx
"use client"

import { Collapsible as CollapsiblePrimitive } from "@base-ui/react/collapsible"
import { cn } from "cn"

function Collapsible({ ...props }: CollapsiblePrimitive.Root.Props) {
  return <CollapsiblePrimitive.Root data-slot="collapsible" {...props} />
}
function CollapsibleTrigger({ ...props }: CollapsiblePrimitive.Trigger.Props) {
  return <CollapsiblePrimitive.Trigger data-slot="collapsible-trigger" {...props} />
}
function CollapsibleContent({ className, ...props }: CollapsiblePrimitive.Panel.Props) {
  return (
    <CollapsiblePrimitive.Panel
      data-slot="collapsible-content"
      className={cn("overflow-hidden", className)}
      {...props}
    />
  )
}
export { Collapsible, CollapsibleTrigger, CollapsibleContent }
```

(Adjust export names if Base UI types use `Panel` — keep `data-slot="collapsible-content"` for Orbyn-shaped markup.)

- [ ] **Step 3: Extend `shop-nav.ts` + `kmlabs-shop.ts` types** for role/kind/requestCalculatorKind

- [ ] **Step 4: Rewrite Calculator item in `app-sidebar.tsx`**

- Flat map for non-calculator items unchanged.
- Calculator: `Collapsible` defaultOpen when `section === 'calculator'`.
- Children filtered: `canAccessCalculatorKind(role, child.id)` — import from `access-role.mjs` (or duplicate tiny filter for client; prefer importing the pure helper).
- Sub button click → `getKmlabsShop()?.requestCalculatorKind(child.id)`.
- Parent trigger click can toggle; optional second handler: `requestCalculatorKind('3d')` when KMLabs has a single child.
- Subscribe to role + calculator kind + section.

- [ ] **Step 5: Run soft-c + typecheck subset**

Run: `node --test tests/soft-c-shell.test.mjs`  
Run: `npx tsc --noEmit` (or `npm run typecheck`)  
Expected: PASS (fix type issues in collapsible props if needed)

- [ ] **Step 6: Commit** (only if user asked)

---

### Task 6: Blob kind/URL/role + placeholder panels

**Files:**
- Modify: `webapp/index.html` (bridge, path I/O, gateCheck, rate header visibility)
- Create: `components/shop/calculator-placeholder-panel.tsx`
- Modify: `components/shop/shop-shell.tsx`
- Modify: `tests/soft-c-shell.test.mjs` / `tests/section-urls-client.test.mjs` as needed

**Interfaces:**
- Module-level (or non-persisted) `shopAccessRole`, `calculatorKind`
- `writeSectionPath`: if tab === `calculator`, use `pathForCalculator(calculatorKind)`
- `readSectionFromLocation`: set tab + kind from `sectionFromPathname` + `calculatorKindFromPathname`; if kind forbidden for role → force `3d` + `history.replaceState` to `/calculator`
- `gateCheck`: parse JSON `role`, store via `setShopAccessRole`
- After unlock / `sessionAlive` success: `GET /api/session` to refresh role
- `requestCalculatorKind(kind)`: guard rate draft if leaving rate tabs; if `!canAccessCalculatorKind(role, kind)` → no-op / snap to 3d; set kind, `setTab('calculator')`, write path

- [ ] **Step 1: Placeholder panel**

```tsx
export function CalculatorPlaceholderPanel({ title }: { title: string }) {
  return (
    <div className="p-6">
      <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">Coming soon.</p>
    </div>
  );
}
```

- [ ] **Step 2: `shop-shell.tsx`**

- Track `calculatorKind` via bridge.
- `calculatorReact` = unlocked && section === 'calculator' && kind === '3d'
- `calculatorPlaceholder` = unlocked && section === 'calculator' && (kind === 'cricut' || kind === 'laser')
- Render `CalculatorPlaceholderPanel` with title Cricut/Laser
- Keep `data-calculator-react` only for 3D peel

- [ ] **Step 3: Blob changes in `webapp/index.html`**

Minimal behavior checklist (implement with existing style):

1. `var shopAccessRole = "kmlabs";` + listeners; `var calculatorKind = "3d";` + listeners.
2. Import/use `pathForCalculator`, `calculatorKindFromPathname`, `canAccessCalculatorKind`, `matchAccessRole` not needed in blob if role comes from API only.
3. `gateCheck`: on ok, `var body = await res.json(); setShopAccessRole(body.role === "eddyb" ? "eddyb" : "kmlabs"); return { ok: true };`
4. After successful `sessionAlive` on boot, `GET /api/session` and set role.
5. `writeSectionPath`: calculator → `pathForCalculator(calculatorKind)`.
6. On popstate/boot path read: apply kind; if forbidden, replace to `/calculator` and kind `3d`.
7. `applyTab`: if active !== `calculator` or kind === `3d`, existing rate header rule; if kind is cricut/laser, force `header.hidden = true`.
8. Expose bridge methods listed in Task 5.
9. **Do not** add `calculatorKind` / `shopAccessRole` to objects sent through `commit` / `sendState`.

- [ ] **Step 4: Source pins** for bridge methods in `tests/soft-c-shell.test.mjs`

```js
assert.match(html, /requestCalculatorKind/);
assert.match(html, /getRole|shopAccessRole/);
assert.match(html, /pathForCalculator/);
```

- [ ] **Step 5: Run unit tests**

Run: `node --test tests/soft-c-shell.test.mjs tests/section-path.test.mjs tests/section-urls-client.test.mjs tests/client-modules.test.mjs`  
Fix any prebuild export-name collisions if `section-path` new exports collide (exact-name auto-import).

- [ ] **Step 6: Commit** (only if user asked)

---

### Task 7: Env, PGlite sandbox, docs, verify on `pg:dev`

**Files:**
- Modify: `.env.example`
- Modify: `scripts/pglite-dev.mjs` (add `EDDYB_ACCESS_CODE=eddyb` line when writing sandbox `.env.local`)
- Modify: `AGENTS.md` (Access model + Learned Workspace Facts — dual code, Calculator nest, URL redirect)
- Modify: `docs/superpowers/specs/2026-12-05-calculator-access-nest-design.md` status → **accepted**
- Optional: `e2e/calculator-access.spec.mjs` smoke (unlock `test`, visit `/calculator/cricut`, expect final URL `/calculator`)

- [ ] **Step 1: `.env.example`**

```env
# Optional second code. Unlocks role=eddyb (superset): all Calculator children.
# KMLabs code alone unlocks role=kmlabs (3D Calculator only).
EDDYB_ACCESS_CODE=
```

- [ ] **Step 2: `pglite-dev.mjs` env write**

```js
"KMLABS_ACCESS_CODE=" + (process.env.KMLABS_TEST_CODE || "test"),
"EDDYB_ACCESS_CODE=" + (process.env.EDDYB_TEST_CODE || "eddyb"),
```

- [ ] **Step 3: AGENTS.md** — update Access model paragraph to mention dual codes + Calculator kind gating; one Learned fact for nest + redirect.

- [ ] **Step 4: Restart sandbox and smoke**

```bash
# stop existing pg:dev if needed, then:
npm run pg:fresh
# or pg:dev after sync — migration 008 must apply
```

Manual / Playwright on `http://127.0.0.1:3999`:

1. Unlock `test` → Calculator submenu shows only 3D; open `/calculator/cricut` → lands on `/calculator`.
2. Logout / clear session; unlock `eddyb` → three children; Cricut/Laser show “Coming soon.”

- [ ] **Step 5: Full unit suite**

Run: `npm test`  
Expected: PASS (fix any `test-script-guard` omissions)

- [ ] **Step 6: Commit** (only if user asked) — include docs + AGENTS with the behavior change

---

## Spec coverage self-review

| Spec requirement | Task |
|------------------|------|
| Dual codes → roles | 1, 2, 3 |
| Role on `auth_sessions` | 2 |
| GET/POST expose role | 3 |
| Nested Calculator paths | 1, 4, 6 |
| KMLabs parent + 3D only | 5, 6 |
| EddyB all three + blanks | 5, 6 |
| Cold URL block redirect | 4, 7 |
| Soft/popstate block | 6 |
| No product/quote scoping | Global Constraints |
| `calculatorKind` not in app_state | Global Constraints + Task 6 |
| `.env.example` / pglite eddyb | 7 |
| Pre-migration role → kmlabs | 2 (default + coalesce) |

## Placeholder scan

No TBD / “implement later” steps remain. Commit steps are optional pending user request.

## Type / name consistency

- Roles: `'kmlabs' | 'eddyb'` everywhere; default `kmlabs`.
- Kinds: `'3d' | 'cricut' | 'laser'`; default `3d`.
- Bridge: `requestCalculatorKind`, `getRole`, `subscribeRole`, `getCalculatorKind`, `subscribeCalculatorKind`.
- Helper: `canAccessCalculatorKind(role, kind)`, `pathForCalculator(kind)`, `matchAccessRole(...)`.
