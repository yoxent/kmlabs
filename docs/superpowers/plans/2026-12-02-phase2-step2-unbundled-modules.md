# Phase 2 step 2 — unbundled ES modules Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stop stripping `export` from `lib/shop-model.mjs` and `lib/dom.mjs`; serve them as real static modules and load the shop client as `type="module"`.

**Architecture:** `scripts/prebuild.mjs` copies both libraries into `public/` unchanged, generates a named `import { … }` block into `public/kmlabs.js` from their export lists (so existing bare call sites stay valid), and drops `stripExports` plus the old `%%SHOP_MODEL%%` / `%%DOM_HELPERS%%` injects. `AppScript` sets `script.type = "module"`. No bundler.

**Tech Stack:** Vanilla client JS in `webapp/index.html`; `lib/shop-model.mjs`; `lib/dom.mjs`; `scripts/prebuild.mjs`; Next.js static `public/`; `node:test`.

**Spec:** `docs/ui-ux-and-architecture-plan.md` (Phase 2 step 2; decision 3 = unbundled, closed 2026-12-02).

## Global Constraints

- Never point verification at the live shop. Use `npm test` and, when a browser check is needed, `npm run pg:dev` on `:3999` with code `test`.
- Do not commit unless the user explicitly asks (repo rule overrides plan commit checkboxes — treat commit steps as optional / skip).
- Decision 3 is closed as **unbundled**. Do not add esbuild, webpack, or any bundler.
- Decision 4 (domain extraction) stays out of scope.
- Do not rewrite client call sites to `model.foo()` / `dom.esc()` — keep bare names via generated named imports.
- Do not change `esc()` semantics or any shop-model rule bodies.
- Do not extract views, presentation-state, or domain layers in this plan.
- Baseline: run `npm test` before starting and hold that floor (was **640** after Phase 2 step 1). New tests only raise it.
- Update `docs/ui-ux-and-architecture-plan.md` when step 2 lands — do not leave the resume lying.

---

## File map

| File | Responsibility |
|------|----------------|
| `scripts/prebuild.mjs` | Copy modules to `public/`; generate imports; delete `stripExports` and inject path |
| `webapp/index.html` | Single `/* %%MODULE_IMPORTS%% */` marker; remove IIFE + old placeholders |
| `app/AppScript.tsx` | Load `kmlabs.js` as `type="module"` |
| `.gitignore` | Ignore generated `public/shop-model.mjs` and `public/dom.mjs` |
| `tests/dom.test.mjs` | Marker asserts for `%%MODULE_IMPORTS%%` (not `%%DOM_HELPERS%%`) |
| `tests/client-modules.test.mjs` | Contract: prebuild outputs, imports, no strip, no inlined exports |
| `package.json` | Register the new test file |
| `scripts/pglite-dev.mjs` | Comment only if needed — `needsBuild` already watches both libs |
| `docs/ui-ux-and-architecture-plan.md` | Mark Phase 2 step 2 done; next = step 3 |

---

### Task 1: Failing tests for the module contract

**Files:**
- Modify: `tests/dom.test.mjs`
- Create: `tests/client-modules.test.mjs`
- Modify: `package.json` (`scripts.test` — append `tests/client-modules.test.mjs`)

**Interfaces:**
- Consumes: current inject-and-strip prebuild (tests must fail before Tasks 2–4)
- Produces: the assertions Tasks 2–4 must satisfy

- [ ] **Step 1: Update the DOM marker test to expect the new marker**

In `tests/dom.test.mjs`, replace the injection-marker test with:

```js
test("the client script source reserves a module-imports marker (no inject placeholders)", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /\/\* %%MODULE_IMPORTS%% \*\//);
  assert.doesNotMatch(html, /\/\* %%DOM_HELPERS%% \*\//);
  assert.doesNotMatch(html, /\/\* %%SHOP_MODEL%% \*\//);
  assert.doesNotMatch(html, /^  function esc\(/m);
  assert.doesNotMatch(html, /^  function money\(/m);
  assert.doesNotMatch(html, /^  function stamp\(/m);
});
```

Keep the behavioral `esc` / `money` / … unit tests unchanged.

- [ ] **Step 2: Write `tests/client-modules.test.mjs`**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function exportNames(source) {
  const names = [];
  for (const m of source.matchAll(/^export (?:async )?function ([A-Za-z0-9_]+)/gm)) {
    names.push(m[1]);
  }
  for (const m of source.matchAll(/^export const ([A-Za-z0-9_]+)/gm)) {
    names.push(m[1]);
  }
  return names;
}

test("prebuild no longer defines stripExports", async () => {
  const prebuild = await readFile(join(root, "scripts/prebuild.mjs"), "utf8");
  assert.doesNotMatch(prebuild, /\bfunction stripExports\b/);
  assert.doesNotMatch(prebuild, /%%SHOP_MODEL%%/);
  assert.doesNotMatch(prebuild, /%%DOM_HELPERS%%/);
  assert.match(prebuild, /%%MODULE_IMPORTS%%/);
});

test("AppScript loads the shop client as an ES module", async () => {
  const src = await readFile(join(root, "app/AppScript.tsx"), "utf8");
  assert.match(src, /script\.type\s*=\s*["']module["']/);
});

test("prebuild copies modules and emits named imports into kmlabs.js", async () => {
  const run = spawnSync(process.execPath, ["scripts/prebuild.mjs"], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, VERCEL: "" },
  });
  assert.equal(run.status, 0, run.stderr || run.stdout);

  await access(join(root, "public/shop-model.mjs"));
  await access(join(root, "public/dom.mjs"));
  await access(join(root, "public/kmlabs.js"));

  const modelSrc = await readFile(join(root, "lib/shop-model.mjs"), "utf8");
  const domSrc = await readFile(join(root, "lib/dom.mjs"), "utf8");
  const publicModel = await readFile(join(root, "public/shop-model.mjs"), "utf8");
  const publicDom = await readFile(join(root, "public/dom.mjs"), "utf8");
  assert.equal(publicModel, modelSrc);
  assert.equal(publicDom, domSrc);
  assert.match(publicModel, /^export function /m);

  const client = await readFile(join(root, "public/kmlabs.js"), "utf8");
  assert.match(client, /^import \{/m);
  assert.match(client, /from\s+["']\/shop-model\.mjs\?v=[a-f0-9]+["']/);
  assert.match(client, /from\s+["']\/dom\.mjs\?v=[a-f0-9]+["']/);
  assert.doesNotMatch(client, /^export function /m);

  for (const name of exportNames(domSrc)) {
    assert.match(client, new RegExp(`\\b${name}\\b`));
  }
  // Spot-check high-fan-in model names stay in scope via the import list
  for (const name of ["mergeProducts", "quoteLineCost", "rateSetInputs", "esc"]) {
    assert.match(client, new RegExp(`\\b${name}\\b`), name + " must appear in kmlabs.js");
  }
});

test("generated public modules are gitignored", async () => {
  const gi = await readFile(join(root, ".gitignore"), "utf8");
  assert.match(gi, /\/public\/shop-model\.mjs/);
  assert.match(gi, /\/public\/dom\.mjs/);
  assert.match(gi, /\/public\/kmlabs\.js/);
});
```

- [ ] **Step 3: Register the test in `package.json`**

Append `tests/client-modules.test.mjs` to the `scripts.test` list (same pattern as `tests/dom.test.mjs`).

- [ ] **Step 4: Run the new tests and confirm they fail**

Run: `node --test tests/dom.test.mjs tests/client-modules.test.mjs`

Expected: FAIL — old `%%DOM_HELPERS%%` still present; `stripExports` still defined; `AppScript` has no `type = "module"`; prebuild does not emit `/shop-model.mjs`.

- [ ] **Step 5: Commit (optional — only if the user asks)**

```bash
git add tests/dom.test.mjs tests/client-modules.test.mjs package.json
git commit -m "$(cat <<'EOF'
test: lock Phase 2 step 2 unbundled module contract

EOF
)"
```

---

### Task 2: Rewrite `prebuild` to copy modules and generate imports

**Files:**
- Modify: `scripts/prebuild.mjs`
- Modify: `.gitignore`

**Interfaces:**
- Consumes: `lib/shop-model.mjs`, `lib/dom.mjs`, client script containing `/* %%MODULE_IMPORTS%% */` (Task 3 adds the marker; this task may land in the same branch after Task 3, or temporarily keep both old markers until Task 3 — **prefer landing Task 3's HTML marker in the same change set as this task if tests are run together**)
- Produces: `public/shop-model.mjs`, `public/dom.mjs`, `public/kmlabs.js` starting with generated imports; no `stripExports`

**Locked prebuild behaviour:**

1. Read `lib/shop-model.mjs` and `lib/dom.mjs` as UTF-8 (no mutation).
2. `exportNames(source)` collects `/^export (?:async )?function ([A-Za-z0-9_]+)/gm` and `/^export const ([A-Za-z0-9_]+)/gm` (brace re-exports not used today; keep the const form for forward safety).
3. Content-hash each file (`sha256` hex slice 0..12) for `?v=` on the import URLs.
4. Write both files verbatim to `public/shop-model.mjs` and `public/dom.mjs`.
5. Build an import block:

```js
import {
  /* every shop-model export name, one per line, sorted for stability */
} from "/shop-model.mjs?v=<modelHash>";
import {
  /* every dom export name, one per line, sorted */
} from "/dom.mjs?v=<domHash>";
```

6. Require `/* %%MODULE_IMPORTS%% */` in the extracted client script; replace that marker with the import block. Fail the build if the marker is missing.
7. Hash the final `clientJs` for `clientSrc` (`/kmlabs.js?v=…`) exactly as today.
8. Delete `stripExports` and all `%%SHOP_MODEL%%` / `%%DOM_HELPERS%%` handling.
9. Keep CSS / markup / logo copy behaviour unchanged.
10. Keep `assertDeployConfigured` and the `import.meta.url` script/import dual entry unchanged.

- [ ] **Step 1: Update `.gitignore`**

Under the existing generated-files block, add:

```gitignore
/public/shop-model.mjs
/public/dom.mjs
```

Keep `/public/kmlabs.js`.

- [ ] **Step 2: Replace the inject section of `buildApp` in `scripts/prebuild.mjs`**

Replace `stripExports` and the inject block with (full intended shape of the helpers + client assembly):

```js
function exportNames(source) {
  const names = new Set();
  for (const m of source.matchAll(/^export (?:async )?function ([A-Za-z0-9_]+)/gm)) {
    names.add(m[1]);
  }
  for (const m of source.matchAll(/^export const ([A-Za-z0-9_]+)/gm)) {
    names.add(m[1]);
  }
  return [...names].sort();
}

function moduleImportBlock(modulePath, version, names) {
  if (names.length === 0) {
    console.error(`prebuild: ${modulePath} exported no names`);
    process.exit(1);
  }
  return (
    "import {\n  " +
    names.join(",\n  ") +
    `\n} from ${JSON.stringify(modulePath + "?v=" + version)};\n`
  );
}

// inside buildApp, after extracting `js` from the HTML script:
const modelSource = await readFile("lib/shop-model.mjs", "utf8");
const domSource = await readFile("lib/dom.mjs", "utf8");
const modelHash = createHash("sha256").update(modelSource).digest("hex").slice(0, 12);
const domHash = createHash("sha256").update(domSource).digest("hex").slice(0, 12);

if (!js.includes("/* %%MODULE_IMPORTS%% */")) {
  console.error("prebuild: shop script is missing /* %%MODULE_IMPORTS%% */");
  process.exit(1);
}

const imports =
  moduleImportBlock("/shop-model.mjs", modelHash, exportNames(modelSource)) +
  moduleImportBlock("/dom.mjs", domHash, exportNames(domSource));

const clientJs = js.replace("/* %%MODULE_IMPORTS%% */", imports);
const version = createHash("sha256").update(clientJs).digest("hex").slice(0, 12);

await mkdir("app/generated", { recursive: true });
await mkdir("public", { recursive: true });
await copyFile("assets/images/logo.png", "public/logo.png");
await writeFile("public/shop-model.mjs", modelSource);
await writeFile("public/dom.mjs", domSource);
await writeFile("app/globals.css", css);
await writeFile("public/kmlabs.js", clientJs);
await writeFile(
  "app/generated/markup.ts",
  "// Generated from webapp/index.html by scripts/prebuild.mjs. Do not edit.\n" +
    `export const appMarkup = ${JSON.stringify(body)};\n` +
    `export const clientSrc = ${JSON.stringify(`/kmlabs.js?v=${version}`)};\n`,
);
console.log("prebuild: ok");
```

Update the file header comment: the client is an ES module that imports `shop-model` and `dom` from `public/`, not an inlined plain script.

- [ ] **Step 3: Commit (optional)**

```bash
git add scripts/prebuild.mjs .gitignore
git commit -m "$(cat <<'EOF'
build: copy shop modules to public and emit named imports

EOF
)"
```

---

### Task 3: Convert `webapp/index.html` to a module body

**Files:**
- Modify: `webapp/index.html` (script block only: open ~3726, close ~19143)

**Interfaces:**
- Consumes: generated imports from Task 2 (bare `esc`, `money`, `mergeProducts`, …)
- Produces: script source that is valid as `type="module"` top-level

- [ ] **Step 1: Replace the script open**

Find:

```html
<script>
(function () {
  "use strict";
  /* %%SHOP_MODEL%% */

  var THEME_KEY = "kmlabs-theme";
```

Replace with:

```html
<script>
  /* %%MODULE_IMPORTS%% */

  var THEME_KEY = "kmlabs-theme";
```

Modules are strict by default; do not keep the IIFE or a redundant `"use strict"`.

- [ ] **Step 2: Remove the DOM helpers placeholder**

Find the formatting section marker and delete only the placeholder line:

```js
  /* ---------------- formatting ---------------- */
  /* %%DOM_HELPERS%% */
  function moneyOrDash(n) { return isFinite(Number(n)) ? money(n) : "—"; }
```

becomes:

```js
  /* ---------------- formatting ---------------- */
  function moneyOrDash(n) { return isFinite(Number(n)) ? money(n) : "—"; }
```

- [ ] **Step 3: Remove the IIFE close**

At the end of the script, replace:

```js
})();
</script>
```

with:

```js
</script>
```

Do not delete the `__kmlabsTest` (or equivalent) probe object above it — only the `})();` wrapper.

- [ ] **Step 4: Sanity-check markers**

Confirm with search that `webapp/index.html` has exactly one `%%MODULE_IMPORTS%%` and zero `%%SHOP_MODEL%%` / `%%DOM_HELPERS%%` / `(function () {` shop wrappers.

- [ ] **Step 5: Commit (optional)**

```bash
git add webapp/index.html
git commit -m "$(cat <<'EOF'
refactor: make the shop client a module body for real imports

EOF
)"
```

---

### Task 4: Load the client as `type="module"`

**Files:**
- Modify: `app/AppScript.tsx`

**Interfaces:**
- Consumes: `clientSrc` from `app/generated/markup.ts` (unchanged shape: `/kmlabs.js?v=…`)
- Produces: browser loads `kmlabs.js` as an ES module so static `import` works

- [ ] **Step 1: Set module type on the injected script**

```tsx
"use client";

import { useEffect } from "react";
import { clientSrc } from "./generated/markup";

/* Starts the shop script after hydration, so React does not wipe the DOM the
   script builds. Kept apart from the page so the page itself can stay a server
   component and read the server's environment. */
export default function AppScript() {
  useEffect(() => {
    if (document.querySelector("script[data-kmlabs-app]")) return;
    const script = document.createElement("script");
    script.type = "module";
    script.src = clientSrc;
    script.dataset.kmlabsApp = "1";
    document.body.appendChild(script);
  }, []);
  return null;
}
```

Drop `script.async = false` — module scripts are deferred by default; classic `async` does not apply the same way and is unnecessary here.

- [ ] **Step 2: Commit (optional)**

```bash
git add app/AppScript.tsx
git commit -m "$(cat <<'EOF'
feat: load the shop client as an ES module

EOF
)"
```

---

### Task 5: Verify suite + update the architecture resume

**Files:**
- Modify: `docs/ui-ux-and-architecture-plan.md`
- Touch only if comments drifted: `scripts/pglite-dev.mjs` (`needsBuild` comment — libs are now copied, not inlined)

**Interfaces:**
- Consumes: Tasks 1–4 complete
- Produces: green `npm test`; resume points at Phase 2 step 3

- [ ] **Step 1: Run the full unit suite**

Run: `npm test`

Expected: all previous tests pass; `tests/dom.test.mjs` and `tests/client-modules.test.mjs` pass; total ≥ previous baseline (was 640).

- [ ] **Step 2: Rebuild and spot-check generated output**

Run: `node scripts/prebuild.mjs`

Then confirm:

- `public/kmlabs.js` begins with `import {`
- `public/shop-model.mjs` still contains `export function`
- `rg -n "export function" public/kmlabs.js` returns no matches
- `app/generated/markup.ts` still exports `clientSrc` with a `?v=` hash

- [ ] **Step 3: Browser smoke on the copy (not live)**

With `npm run pg:dev` on `:3999`, unlock with code `test`. In DevTools Network: `kmlabs.js`, `shop-model.mjs`, and `dom.mjs` return 200. Console has no module resolve errors. Open Products — page still boots.

If `pg:dev` was already running across these edits, confirm a `↻` rebuild line appeared after `webapp/index.html` / `lib/*.mjs` / `scripts/prebuild.mjs` changes; if the copy looks stale, `npm run pg:sync`.

- [ ] **Step 4: Update `docs/ui-ux-and-architecture-plan.md`**

Bring these claims current (wording may vary; meaning must match):

- Status line: Phase 2 step 2 done; next is step 3 (`presentation-state`)
- Remaining gaps: step 2 done; inject markers gone; modules served from `public/`
- Current picture: prebuild no longer strips `export` / inlines the model
- Phase 2 table step 2 marked done (2026-12-02)
- Resume + one-line summary: next = Phase 2 step 3; decision 4 still open

- [ ] **Step 5: Update the `needsBuild` comment in `scripts/pglite-dev.mjs` if it still says “inlines”**

Change the comment to say the libs are copied into `public/` and the client import block is regenerated — keep the same `needsBuild` regexes.

- [ ] **Step 6: Commit (optional)**

```bash
git add docs/ui-ux-and-architecture-plan.md scripts/pglite-dev.mjs
git commit -m "$(cat <<'EOF'
docs: mark Phase 2 step 2 (unbundled modules) done

EOF
)"
```

---

## Self-review

1. **Spec coverage:** Decision 3 unbundled → Tasks 2–4. Stop stripping exports → Task 2. Serve as real modules → Tasks 2–4. Keep bare call sites → generated named imports in Task 2. Resume update → Task 5. Dom helpers leave inject path in the same step (approved design) → Tasks 2–3.
2. **Placeholders:** None; commands and code are concrete.
3. **Type consistency:** Marker is only `/* %%MODULE_IMPORTS%% */`. Public paths are `/shop-model.mjs` and `/dom.mjs`. `AppScript` uses `script.type = "module"`. `clientSrc` shape unchanged.

---
