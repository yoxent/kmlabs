# App version update banner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a tab is still running an older client build than the server, show a topbar middle control “Update available — refresh” that reloads on click.

**Architecture:** Reuse the content hash `scripts/prebuild.mjs` already writes into `clientSrc` (`/kmlabs.js?v=<hash>`). Persist the same hash as `appVersion` in a generated module. Extend `GET /api/state/stamp` with `appVersion`. The client reads boot version from the loaded script’s `?v=` and compares on each existing 3s stamp poll.

**Tech Stack:** Next.js route `app/api/state/stamp/route.ts`; prebuild in `scripts/prebuild.mjs`; vanilla JS / CSS in `webapp/index.html`; `node:test` for prebuild/version alignment and UI source asserts.

**Spec:** `docs/superpowers/specs/2026-12-01-app-version-update-banner-design.md`

## Global Constraints

- Version ≠ `app_state` revision — independent stamp field.
- Do **not** hash the script after injecting a version string; hash first, then publish the hash (via `clientSrc` + generated module).
- Boot version = `v` query on `script[data-kmlabs-app]`, not the first stamp response.
- Never auto-reload; click → `location.reload()` only.
- Do not use `#syncBanner` for this message.
- Missing / non-string `appVersion` → no prompt.
- Fall back to `"dev"` on both sides only when hash unavailable.
- Do not commit unless the user explicitly asks (repo rule overrides plan commit checkboxes — treat commit steps as optional).

---

## File map

| File | Responsibility |
|------|----------------|
| `scripts/prebuild.mjs` | Write `app/generated/version.ts` with the same hash as `clientSrc` |
| `app/generated/version.ts` | Generated — `export const appVersion = "…"` |
| `app/api/state/stamp/route.ts` | Include `appVersion` in JSON |
| `webapp/index.html` | Topbar middle slot, CSS, stamp compare + reload |
| `tests/…` | Prebuild hash alignment + markup/source asserts |
| `docs/superpowers/specs/2026-12-01-app-version-update-banner-design.md` | Status → implemented |
| `AGENTS.md` | Optional one-line note that stamp also carries `appVersion` |

---

### Task 1: Prebuild writes `appVersion`

**Files:**
- Modify: `scripts/prebuild.mjs` (~78–90)
- Create (generated): `app/generated/version.ts`
- Test: `tests/prebuild-version.test.mjs` (new) **or** extend an existing prebuild-related test if one already reads generated markup

**Interfaces:**
- Consumes: existing `version = createHash("sha256").update(clientJs).digest("hex").slice(0, 12)`
- Produces:
```ts
// app/generated/version.ts
export const appVersion: string; // same 12-char hex as clientSrc ?v=
```
- `clientSrc` stays `/kmlabs.js?v=${version}` — do not change hash inputs

- [ ] **Step 1: Write the failing test**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";

test("prebuild appVersion matches clientSrc cache-buster", () => {
  const run = spawnSync(process.execPath, ["scripts/prebuild.mjs"], {
    cwd: new URL("..", import.meta.url).pathname.replace(/\/$/, "").replace(/^\/([A-Za-z]:)/, "$1"),
    encoding: "utf8",
  });
  // On Windows prefer fileURLToPath + resolve; adjust cwd to repo root.
  assert.equal(run.status, 0, run.stderr || run.stdout);

  return Promise.all([
    readFile(new URL("../app/generated/markup.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/generated/version.ts", import.meta.url), "utf8"),
  ]).then(([markup, versionFile]) => {
    const src = markup.match(/clientSrc = "(\/kmlabs\.js\?v=([0-9a-f]+))"/);
    assert.ok(src, "clientSrc with v= hash");
    const ver = versionFile.match(/export const appVersion = "([0-9a-f]+)"/);
    assert.ok(ver, "appVersion export");
    assert.equal(ver[1], src[2]);
  });
});
```

Use `fileURLToPath` / `path.resolve` for Windows-safe `cwd` (this repo runs on win32). Pattern:

```js
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/prebuild-version.test.mjs`

Expected: FAIL (missing `version.ts` or no `appVersion`)

- [ ] **Step 3: Implement in `buildApp`**

After computing `version` and before/alongside writing `markup.ts`:

```js
await writeFile(
  "app/generated/version.ts",
  "// Generated from webapp/index.html by scripts/prebuild.mjs. Do not edit.\n" +
    `export const appVersion = ${JSON.stringify(version)};\n`,
);
```

Do **not** inject the hash into `clientJs` before hashing.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/prebuild-version.test.mjs`

Expected: PASS

Wire the new file into `package.json` `"test"` script list next to the other tests.

- [ ] **Step 5: Commit (optional)**

```bash
git add scripts/prebuild.mjs app/generated/version.ts tests/prebuild-version.test.mjs package.json
git commit -m "feat: generate appVersion alongside kmlabs.js cache-buster"
```

---

### Task 2: Stamp returns `appVersion`

**Files:**
- Modify: `app/api/state/stamp/route.ts`
- Test: light unit test importing `appVersion` + asserting route handler shape if feasible; otherwise extend `tests/prebuild-version.test.mjs` to import the module the route uses

**Interfaces:**
- Consumes: `appVersion` from `../../../generated/version` (path relative to the route file)
- Produces: `Response.json({ revision, appVersion }, { headers: { "cache-control": "no-store" } })`

- [ ] **Step 1: Write a failing assertion on the route source / module**

```js
test("stamp route exports appVersion from generated module", async () => {
  const src = await readFile(new URL("../app/api/state/stamp/route.ts", import.meta.url), "utf8");
  assert.match(src, /appVersion/);
  assert.match(src, /generated\/version/);
  const { appVersion } = await import("../app/generated/version.ts");
  assert.equal(typeof appVersion, "string");
  assert.ok(appVersion.length > 0);
});
```

(If the test runner cannot import `.ts`, assert only the source + that `version.ts` exists after prebuild.)

- [ ] **Step 2: Run to verify fail**

Run: `node --test tests/prebuild-version.test.mjs --test-name-pattern "stamp route"`

Expected: FAIL (route has no `appVersion` yet)

- [ ] **Step 3: Implement**

```ts
import { requireCode } from "../../../../lib/auth";
import { currentRevision } from "../../../../lib/numbers";
import { appVersion } from "../../../generated/version";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const denied = await requireCode(request);
  if (denied) return denied;
  const revision = await currentRevision();
  return Response.json(
    { revision, appVersion: appVersion || "dev" },
    { headers: { "cache-control": "no-store" } },
  );
}
```

Update the file-top comment to mention both revision and app build polling.

- [ ] **Step 4: Typecheck**

Run: `npx tsc --noEmit` (or the repo’s `npm run` typecheck script if that is what verify uses)

Expected: PASS

- [ ] **Step 5: Commit (optional)**

```bash
git add app/api/state/stamp/route.ts tests/prebuild-version.test.mjs
git commit -m "feat: include appVersion on state stamp responses"
```

---

### Task 3: Topbar prompt + stamp comparison

**Files:**
- Modify: `webapp/index.html` (CSS near `.topbar-in` ~70–79; markup ~2743–2760; `refreshTick` ~6182; small helpers near sync UI)
- Test: `tests/ui-sorting-and-texts.test.mjs`

**Interfaces:**
- Consumes: stamp JSON `appVersion`; boot version from `script[data-kmlabs-app]` `src` query `v`
- Produces: middle topbar control visible only when stale; click → `location.reload()`

- [ ] **Step 1: Markup + CSS**

Inside `.topbar-in`, between `.brand` and `.top-actions`:

```html
    <div class="top-update" id="topUpdate" hidden>
      <button type="button" class="top-update-btn" id="topUpdateBtn">Update available — refresh</button>
    </div>
```

CSS (keep quieter than primary actions):

```css
  .top-update{flex:1;display:flex;justify-content:center;min-width:0}
  .top-update[hidden]{display:none !important}
  .top-update-btn{
    appearance:none;border:0;background:transparent;font:inherit;font-size:13px;font-weight:600;
    color:var(--km-muted);text-decoration:underline dotted;text-underline-offset:3px;cursor:pointer;
    padding:4px 8px;border-radius:var(--radius-sm);
  }
  .top-update-btn:hover{color:var(--ink)}
  .top-update-btn:focus-visible{outline:2px solid var(--km-accent);outline-offset:2px}
```

Ensure `.topbar-in` still spaces brand | center | actions (existing `justify-content:space-between` + `flex:1` on center works).

- [ ] **Step 2: Boot version + paint helpers**

Near sync/refresh code:

```js
  function bootAppVersion() {
    var el = document.querySelector("script[data-kmlabs-app]");
    var src = el && el.getAttribute("src");
    if (!src) return "dev";
    try {
      var u = new URL(src, window.location.href);
      var v = u.searchParams.get("v");
      return v && String(v).trim() ? String(v).trim() : "dev";
    } catch (e) {
      return "dev";
    }
  }

  var BOOT_APP_VERSION = null;
  function ensureBootAppVersion() {
    if (BOOT_APP_VERSION == null) BOOT_APP_VERSION = bootAppVersion();
    return BOOT_APP_VERSION;
  }

  function paintAppUpdate(show) {
    var wrap = document.getElementById("topUpdate");
    if (!wrap) return;
    wrap.hidden = !show;
  }

  function considerAppVersion(remote) {
    if (typeof remote !== "string" || !remote) {
      paintAppUpdate(false);
      return;
    }
    paintAppUpdate(remote !== ensureBootAppVersion());
  }
```

Wire `#topUpdateBtn` once (DOMContentLoaded / existing wire block):

```js
  var topUpdateBtn = document.getElementById("topUpdateBtn");
  if (topUpdateBtn) {
    topUpdateBtn.addEventListener("click", function () {
      location.reload();
    });
  }
```

- [ ] **Step 3: Hook `refreshTick`**

After `var data = await res.json();` and the revision check path, always consider version when present:

```js
      if (typeof data.appVersion === "string") considerAppVersion(data.appVersion);
      else paintAppUpdate(false);
```

Place this so a matching revision still updates the prompt (version can change without data revision moving). Keep existing revision / `holdingUnsavedWork` / `syncPull` logic unchanged.

- [ ] **Step 4: Source tests**

```js
test("topbar update control is present in source", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /id="topUpdate"/);
  assert.match(html, /id="topUpdateBtn"/);
  assert.match(html, /Update available — refresh/);
  assert.match(html, /bootAppVersion|data-kmlabs-app/);
  assert.match(html, /considerAppVersion/);
});
```

Run: `node --test tests/ui-sorting-and-texts.test.mjs --test-name-pattern "topbar update"`

Expected: PASS

- [ ] **Step 5: Manual check on PGlite**

1. Load the app, unlock session — middle slot empty.
2. In DevTools, temporarily force `considerAppVersion("other")` or patch `BOOT_APP_VERSION` — control appears.
3. Click → full reload.
4. Confirm `#syncBanner` is untouched.

- [ ] **Step 6: Commit (optional)**

```bash
git add webapp/index.html tests/ui-sorting-and-texts.test.mjs
git commit -m "feat: show topbar refresh prompt when client build is stale"
```

---

### Task 4: Docs

**Files:**
- Modify: `docs/superpowers/specs/2026-12-01-app-version-update-banner-design.md` (Status → implemented)
- Modify: `AGENTS.md` only if the polling paragraph should mention `appVersion` (one short clause — do not rewrite the revision section)

- [ ] **Step 1: Mark spec implemented; optional AGENTS note**

Example AGENTS clause (only if you edit it): stamp responses also carry `appVersion` (client build id) beside `revision`.

- [ ] **Step 2: Run focused + full tests**

Run:

```bash
node --test tests/prebuild-version.test.mjs tests/ui-sorting-and-texts.test.mjs
npm test
```

Expected: PASS for new coverage; no new failures elsewhere.

- [ ] **Step 3: Commit (optional)**

```bash
git add docs/superpowers/specs/2026-12-01-app-version-update-banner-design.md AGENTS.md
git commit -m "docs: mark app version update banner implemented"
```

---

## Spec coverage checklist

| Spec requirement | Task |
| --- | --- |
| Content hash as version; no post-inject rehash | 1 |
| Generated module for server | 1 |
| Stamp `{ revision, appVersion }` | 2 |
| Boot from script `?v=` | 3 |
| Poll compare; missing field → hide | 3 |
| Topbar middle copy + click reload | 3 |
| Not sync banner; no auto-reload | 3 |
| Spec / AGENTS | 4 |
