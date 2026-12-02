# Section URLs Stage A — History sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make each shop section bookmarkable at `/{tabId}` (e.g. `/customers`) by syncing `setTab` with the History API, while Next still serves the same shop markup for every section path.

**Architecture:** A small pure module owns the slug ↔ tab map (same ids C will use later). Next gains `app/[section]/page.tsx` that reuses the current shop page for valid sections and 404s otherwise; `/` redirects to `/products`. The client reads the path on boot (URL wins over stored `state.tab`), writes the path from `setTab` / `applyTab`, and handles `popstate` (with the same rate-draft guard as tab clicks).

**Tech Stack:** Vanilla client in `webapp/index.html`; `lib/section-path.mjs` (+ prebuild copy to `public/`); Next.js App Router; `node:test`.

**Spec:** `docs/ui-ux-and-architecture-plan.md` — *Section URLs and shell (A → C)*, decision 5.

## Global Constraints

- Never point verification at the live shop. Use `npm test` and, when a browser check is needed, `npm run pg:dev` on `:3999` with code `test`.
- Do not commit unless the user explicitly asks (repo rule overrides plan commit checkboxes — treat commit steps as optional / skip).
- Stage **A only**. Do not build real per-section React views (that is **C**). Do not add hash routes (**B**). Do not rebase onto OrbynAdmin. Do not do the optional “look” pass in this plan.
- Slugs **must** equal existing tab ids so A’s paths survive into C: `products`, `materials`, `calculator`, `quotation`, `customers`, `production`, `calendar`.
- Do not change costing, merge, or `save()` debounce semantics. Tab changes may still `save()` when they already do today; boot from URL must **not** force an extra save.
- Baseline: run `npm test` before starting and hold that floor (post–Phase 2 step 2: **641 pass / 644 total**). New tests only raise it.
- Update `docs/ui-ux-and-architecture-plan.md` when A lands (mark Stage A done / in progress clearly).

---

## File map

| File | Responsibility |
|------|----------------|
| `lib/section-path.mjs` | Pure slug list + `sectionFromPathname` / `pathForSection` / `isShopSection` |
| `scripts/prebuild.mjs` | Copy `section-path.mjs` to `public/` and include its exports in `%%MODULE_IMPORTS%%` (same pattern as `dom.mjs`) |
| `webapp/index.html` | Boot from path; push/replace path on tab change; `popstate` + rate-draft guard |
| `app/shop-page.tsx` (or shared helper) | Extract current `app/page.tsx` body so root and `[section]` share one render |
| `app/page.tsx` | Redirect `/` → `/products` |
| `app/[section]/page.tsx` | Validate section; render shop; `notFound()` otherwise |
| `.gitignore` | Ignore `public/section-path.mjs` if other public copies are ignored |
| `tests/section-path.test.mjs` | Unit tests for the pure module |
| `tests/section-urls-client.test.mjs` | Source-contract tests that the client wires history |
| `tests/client-modules.test.mjs` | Expect `section-path` in the generated import block / public copy |
| `package.json` | Register new tests |
| `docs/ui-ux-and-architecture-plan.md` | Note Stage A landed |

---

### Task 1: Pure section-path module + failing tests

**Files:**
- Create: `lib/section-path.mjs`
- Create: `tests/section-path.test.mjs`
- Modify: `package.json` (`scripts.test` — append `tests/section-path.test.mjs`)

**Interfaces:**
- Consumes: tab ids already used in `webapp/index.html` `TABS`
- Produces:
  - `SHOP_SECTIONS: string[]` — fixed order matching product importance is fine; membership matters
  - `DEFAULT_SECTION: "products"`
  - `isShopSection(id: string): boolean`
  - `pathForSection(id: string): string` — `"/" + id` when valid; throw or return `null` only if invalid — **return `null` for invalid**
  - `sectionFromPathname(pathname: string): string | null` — first path segment only; ignore trailing slash; `"/"` and unknown → `null`

- [ ] **Step 1: Write the failing tests**

```js
import test from "node:test";
import assert from "node:assert/strict";
import {
  SHOP_SECTIONS,
  DEFAULT_SECTION,
  isShopSection,
  pathForSection,
  sectionFromPathname,
} from "../lib/section-path.mjs";

test("SHOP_SECTIONS lists every shop tab id", () => {
  assert.deepEqual(
    [...SHOP_SECTIONS].sort(),
    ["calculator", "calendar", "customers", "materials", "production", "products", "quotation"].sort(),
  );
  assert.equal(DEFAULT_SECTION, "products");
});

test("isShopSection and pathForSection", () => {
  assert.equal(isShopSection("customers"), true);
  assert.equal(isShopSection("nope"), false);
  assert.equal(pathForSection("quotation"), "/quotation");
  assert.equal(pathForSection("nope"), null);
});

test("sectionFromPathname reads the first segment only", () => {
  assert.equal(sectionFromPathname("/"), null);
  assert.equal(sectionFromPathname("/customers"), "customers");
  assert.equal(sectionFromPathname("/customers/"), "customers");
  assert.equal(sectionFromPathname("/customers/extra"), null);
  assert.equal(sectionFromPathname("/api/state"), null);
  assert.equal(sectionFromPathname(""), null);
});
```

- [ ] **Step 2: Run tests — expect FAIL (module missing)**

Run: `node --test tests/section-path.test.mjs`  
Expected: FAIL — cannot find module / ERR_MODULE_NOT_FOUND

- [ ] **Step 3: Implement `lib/section-path.mjs`**

```js
export const SHOP_SECTIONS = Object.freeze([
  "products",
  "materials",
  "calculator",
  "quotation",
  "customers",
  "production",
  "calendar",
]);

export const DEFAULT_SECTION = "products";

export function isShopSection(id) {
  return typeof id === "string" && SHOP_SECTIONS.indexOf(id) >= 0;
}

export function pathForSection(id) {
  if (!isShopSection(id)) return null;
  return "/" + id;
}

export function sectionFromPathname(pathname) {
  if (typeof pathname !== "string" || !pathname) return null;
  var path = pathname.split("?")[0].split("#")[0];
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  if (path === "/" || path === "") return null;
  var parts = path.split("/").filter(Boolean);
  if (parts.length !== 1) return null;
  return isShopSection(parts[0]) ? parts[0] : null;
}
```

- [ ] **Step 4: Run tests — expect PASS**

Run: `node --test tests/section-path.test.mjs`  
Expected: all PASS

- [ ] **Step 5: Commit (only if user asked)**

```bash
git add lib/section-path.mjs tests/section-path.test.mjs package.json
git commit -m "Add section-path helpers for shop URL slugs"
```

---

### Task 2: Prebuild serves `section-path` like `dom` / `shop-model`

**Files:**
- Modify: `scripts/prebuild.mjs` — copy `lib/section-path.mjs` → `public/section-path.mjs`; fold its named exports into the `%%MODULE_IMPORTS%%` block (same discovery pattern as the other two libs)
- Modify: `.gitignore` — add `/public/section-path.mjs` if `/public/dom.mjs` and `/public/shop-model.mjs` are already ignored
- Modify: `tests/client-modules.test.mjs` — assert public copy exists after prebuild and `kmlabs.js` imports from `./section-path.mjs` (or the path style the other imports use)
- Modify: `scripts/pglite-dev.mjs` — ensure `needsBuild` watches `lib/section-path.mjs` if the watcher is path-listed

**Interfaces:**
- Consumes: Task 1 exports
- Produces: client can call `sectionFromPathname`, `pathForSection`, `isShopSection`, `DEFAULT_SECTION`, `SHOP_SECTIONS` as bare names (or keep namespaced — **prefer bare names** matching `esc` / shop-model style)

- [ ] **Step 1: Extend `tests/client-modules.test.mjs`**

Add assertions (adjust to match existing import regex style in that file):

```js
await access(join(root, "public/section-path.mjs"));
assert.match(client, /from\s+["']\.\/section-path\.mjs["']/);
for (const name of [
  "sectionFromPathname",
  "pathForSection",
  "isShopSection",
  "DEFAULT_SECTION",
  "SHOP_SECTIONS",
]) {
  assert.match(client, new RegExp(`\\b${name}\\b`), name + " must appear in kmlabs.js");
}
```

- [ ] **Step 2: Run the extended client-modules test — expect FAIL**

Run: `node --test tests/client-modules.test.mjs`  
Expected: FAIL on missing `public/section-path.mjs` or import

- [ ] **Step 3: Update `prebuild.mjs`**

Mirror the existing copy + export scrape for `dom.mjs` / `shop-model.mjs`. Add `section-path.mjs` to the module list so one generated import block includes all three. Do not invent a second marker.

- [ ] **Step 4: Run prebuild + tests**

Run: `node scripts/prebuild.mjs` then `node --test tests/client-modules.test.mjs tests/section-path.test.mjs`  
Expected: PASS

- [ ] **Step 5: Commit (only if user asked)**

---

### Task 3: Next serves `/` → `/products` and `/{section}` as the shop

**Files:**
- Create: `app/shop-ui.tsx` (name may match repo taste; one shared component)
- Modify: `app/page.tsx` — `redirect("/products")` from `next/navigation`
- Create: `app/[section]/page.tsx` — validate with `isShopSection` / `SHOP_SECTIONS` from `lib/section-path.mjs`; else `notFound()`; else render the same UI `page.tsx` used to render

**Interfaces:**
- Consumes: `isShopSection` from `../lib/section-path.mjs` (server-side import of the lib file, not `public/`)
- Produces: HTTP 200 shop HTML for each `SHOP_SECTIONS` path; 404 for `/nope`; `/` → 307/308 to `/products`

Move the current `app/page.tsx` body (dev flag + `dangerouslySetInnerHTML` + `AppScript`) into the shared component unchanged. Keep `export const dynamic = "force-dynamic"` on the route files that render the shop (or on the shared module if that is how Next 16 wants it — follow the installed `node_modules/next/dist/docs/` if unsure).

- [ ] **Step 1: Write a small route-contract test**

Create `tests/section-urls-routes.test.mjs` that reads source (same style as other UI source tests):

```js
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("root page redirects to /products", async () => {
  const src = await readFile(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(src, /redirect\(\s*["']\/products["']\s*\)/);
});

test("section page validates with section-path and calls notFound", async () => {
  const src = await readFile(new URL("../app/[section]/page.tsx", import.meta.url), "utf8");
  assert.match(src, /isShopSection/);
  assert.match(src, /notFound/);
  assert.match(src, /section-path/);
});
```

Register it in `package.json`.

- [ ] **Step 2: Run — expect FAIL**

- [ ] **Step 3: Implement shared shop UI + routes**

`app/page.tsx`:

```tsx
import { redirect } from "next/navigation";

export default function RootPage() {
  redirect("/products");
}
```

`app/[section]/page.tsx`:

```tsx
import { notFound } from "next/navigation";
import { isShopSection } from "../../lib/section-path.mjs";
import ShopUI from "../shop-ui";

export const dynamic = "force-dynamic";

export default async function SectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!isShopSection(section)) notFound();
  return <ShopUI />;
}
```

(Adjust `params` sync vs `Promise` to match this repo’s Next 16.4 docs under `node_modules/next/dist/docs/`.)

`app/shop-ui.tsx` = previous `page.tsx` contents (dev flag + markup + `AppScript`).

- [ ] **Step 4: Run route source tests + full `npm test`**

Expected: PASS; baseline held or higher

- [ ] **Step 5: Manual check on `:3999` (when `pg:dev` available)**

Open `/customers` — shop loads (gate/order form as today). Open `/nope` — 404. Open `/` — lands on `/products`.

- [ ] **Step 6: Commit (only if user asked)**

---

### Task 4: Client History sync

**Files:**
- Modify: `webapp/index.html` — boot, `setTab` / `applyTab`, `popstate`
- Create: `tests/section-urls-client.test.mjs` — source contracts
- Modify: `package.json` — register the test

**Interfaces:**
- Consumes: `sectionFromPathname`, `pathForSection`, `isShopSection`, `DEFAULT_SECTION` from generated imports
- Produces:
  - `readSectionFromLocation(): string | null`
  - `writeSectionPath(id, mode)` where `mode` is `"push"` | `"replace"` — no-op if `pathForSection(id)` is null or already equals `location.pathname` (normalize trailing slash)
  - Boot: after state is available and before/with first `applyTab`, if `readSectionFromLocation()` is a section, set `state.tab` to it **without** `save()`; then `writeSectionPath(state.tab, "replace")`
  - `setTab`: after applying, if not `opts.fromHistory`, `writeSectionPath(id, changed ? "push" : "replace")`
  - `popstate`: resolve section; if none, `writeSectionPath(state.tab, "replace")` back; if different from `state.tab` and leaving a rate tab with dirty draft, use `guardRateDraft` — on cancel, `history.pushState`/`replaceState` back to current tab path; on OK, `setTab(id, { fromHistory: true, focus: false })`

Do **not** break `setTab(..., { persist: false })` — URL still updates; only `save()` stays skipped.

Avoid fighting `tabAfterSync`: when a sync updates `state.tab` and calls `applyTab()`, sync the path with **`replace`** (not `push`) so a remote tab change does not spam history. Implement by having `applyTab` call `writeSectionPath(active, "replace")` always, and `setTab` use `push` only when `changed && !opts.fromHistory` — **simpler rule to implement:**

**Chosen rule (implement exactly this):**

1. `writeSectionPath(id, mode)` as above.
2. `setTab`: after `applyTab` logic, if `opts && opts.fromHistory` → do not write path (popstate already changed it). Else if `changed` → `push`. Else → `replace`.
3. `applyTab` does **not** write the path by itself (avoids double writes). After boot and after sync paths that call `applyTab()` without `setTab`, call `writeSectionPath(state.tab, "replace")` explicitly at those call sites (boot end + sync apply). Grep `applyTab()` and fix each site.

- [ ] **Step 1: Write failing source-contract tests**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("client wires section path helpers and popstate", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /sectionFromPathname/);
  assert.match(html, /pathForSection/);
  assert.match(html, /writeSectionPath/);
  assert.match(html, /fromHistory/);
  assert.match(html, /popstate/);
  assert.match(html, /history\.(pushState|replaceState)/);
});
```

- [ ] **Step 2: Run — expect FAIL**

- [ ] **Step 3: Implement helpers near `setTab`**

```js
  function readSectionFromLocation() {
    try {
      return sectionFromPathname(location.pathname);
    } catch (e) {
      return null;
    }
  }

  function writeSectionPath(id, mode) {
    var path = pathForSection(id);
    if (!path) return;
    var cur = location.pathname;
    if (cur.length > 1 && cur.endsWith("/")) cur = cur.slice(0, -1);
    if (cur === path) return;
    var url = path + location.search + location.hash;
    if (mode === "push") history.pushState({ section: id }, "", url);
    else history.replaceState({ section: id }, "", url);
  }
```

Wire boot (URL wins):

```js
    var fromUrl = readSectionFromLocation();
    if (fromUrl) state.tab = fromUrl;
    applyTab();
    writeSectionPath(state.tab, "replace");
```

Update `setTab` per the chosen rule. Add `window.addEventListener("popstate", ...)` inside `wireTabs` (or beside it) with rate-draft guard behavior described above.

- [ ] **Step 4: Run `npm test`**

Expected: PASS

- [ ] **Step 5: Browser verify on `:3999`**

1. Open `/quotation` — Quotation tab active; URL stays `/quotation`.
2. Click Customers — URL becomes `/customers`; back button returns to Quotation.
3. From Products with a dirty rate draft, use the browser back button toward another section — same confirm as clicking away; cancel keeps you on Products and restores `/products`.
4. Soft-refresh on `/production` — Production still active (URL wins over stored tab).

- [ ] **Step 6: Commit (only if user asked)**

---

### Task 5: Docs resume update

**Files:**
- Modify: `docs/ui-ux-and-architecture-plan.md` — under *Section URLs and shell*, mark **A** done (date); note paths are live; **C** still waits on step 7; next extraction step remains Phase 2 step 3 if unfinished

- [ ] **Step 1: Update the Stage A row and remaining-gap #6**

- [ ] **Step 2: Skim *Resuming after drift* one-liner so it mentions A landed**

- [ ] **Step 3: Commit (only if user asked)**

---

## Self-review

1. **Spec coverage:** Decision 5 A (History sync + same markup per path) → Tasks 1–4. Skip B / no Orbyn / no C views → Global Constraints. Slug stability for C → Task 1 ids. Docs → Task 5.
2. **Placeholders:** none intentional.
3. **Consistency:** `DEFAULT_SECTION` / `products` matches existing `DEFAULT_TAB`; Next redirect and module agree.

---

## Out of scope (do not sneak in)

- Orbyn sidebar / theme customizer
- Inventory
- Real App Router per-view React splits (Stage C)
- Phase 2 step 3 `presentation-state` (separate track; do not block A)
