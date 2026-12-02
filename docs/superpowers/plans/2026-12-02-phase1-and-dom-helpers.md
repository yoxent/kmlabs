# Phase 1 design contract + Phase 2 `dom` helpers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Land the design-contract half of the UI/UX plan (type scale, print tokens, component vocabulary), then extract the zero-dependency formatting helpers into `lib/dom.mjs` so a later view module can import them.

**Architecture:** Phase 1 stays inside the `<style>` block of `webapp/index.html` plus one short vocabulary doc. Phase 2 step 1 follows the same inject-and-strip path as `lib/shop-model.mjs`: a portable ES module, unit-tested by direct import, inlined into the plain client script by `scripts/prebuild.mjs` until decision 3 turns the client into real modules. No framework, no bundler, no `type="module"` conversion in this plan.

**Tech Stack:** Vanilla CSS/JS in `webapp/index.html`; `lib/dom.mjs`; `scripts/prebuild.mjs`; `node:test`.

**Spec:** `docs/ui-ux-and-architecture-plan.md` (Phase 1 items 5–7, Phase 2 step 1).

## Global Constraints

- Never point verification at the live shop. Use `npm test` and, when a browser check is needed, `npm run pg:dev` on `:3999` with code `test`.
- Do not commit unless the user explicitly asks (repo rule overrides plan commit checkboxes — treat commit steps as optional / skip).
- Decision 3 (unbundled vs esbuild) stays open. This plan must not convert the client to `type="module"` or add a bundler.
- Decision 4 (domain extraction) stays out of scope.
- Do not move helpers beyond the Phase 2 step 1 list: `esc`, `money`, `nf`, `pct`, `minutes`, `stamp`, `roundTo` (plus private `group`, which only `nf` needs).
- Do not rename or unify `scaledMeasure` / `scaledAssemblyTime`, and do not touch `drawQuoteCanvas` / `renderQuotePreview` beyond what a shared `esc` call already does.
- Keep `esc()` semantics identical: `&` `<` `>` `"` → entities. Every `innerHTML` site depends on this.
- Baseline before starting: run `npm test` and record the pass count (was 631 on 2026-12-02). Hold that floor; new tests only raise it.
- Update `docs/ui-ux-and-architecture-plan.md` status when a phase or step finishes — do not leave the resume lying.

---

## File map

| File | Responsibility |
|------|----------------|
| `webapp/index.html` | Type-scale CSS variables; print token trim; replace px font sizes; remove inlined helpers; add `/* %%DOM_HELPERS%% */` marker |
| `docs/ui-component-vocabulary.md` | States of `.btn`, `.field`, `.card`, `.tabbtn`, chips/badges, modals |
| `tests/ui-type-scale.test.mjs` | Asserts the style block uses the scale (allowlisted exceptions only) |
| `lib/dom.mjs` | Portable helpers: `esc`, `roundTo`, `nf`, `money`, `pct`, `minutes`, `stamp` (+ private `group`) |
| `tests/dom.test.mjs` | Unit tests importing `lib/dom.mjs` directly |
| `scripts/prebuild.mjs` | Strip `export` from `lib/dom.mjs` and inject at the marker, same as shop-model |
| `scripts/pglite-dev.mjs` | Add `lib/dom.mjs` to `needsBuild` so the watcher rebuilds the client |
| `package.json` | Register `tests/dom.test.mjs` and `tests/ui-type-scale.test.mjs` in the `test` script |
| `docs/ui-ux-and-architecture-plan.md` | Mark Phase 1 done / Phase 2 step 1 done when each lands |

---

### Task 1: Type scale tokens and replace px sizes

**Files:**
- Modify: `webapp/index.html` (`:root` near `--accent-ink`, then every `font-size:Npx` in the `<style>` block)
- Create: `tests/ui-type-scale.test.mjs`
- Modify: `package.json` (`scripts.test` — append the new test file)

**Interfaces:**
- Consumes: existing style block
- Produces: five CSS variables on `:root` (and the same values available under `html.dark` by inheritance — do not redeclare unless a dark override is measured necessary):

```css
--text-xs: 11px;   /* was 9, 10, 10.5, 11, 11.5 */
--text-sm: 12.5px; /* was 12, 12.5, 13 */
--text-md: 14px;   /* was 13.5, 14, 14.5 */
--text-lg: 16px;   /* was 15, 16, 17 */
--text-xl: 20px;   /* was 18, 19, 20 */
```

**Mapping (locked):**

| Old px | Token |
|--------|--------|
| 9, 10, 10.5, 11, 11.5 | `var(--text-xs)` |
| 12, 12.5, 13 | `var(--text-sm)` |
| 13.5, 14, 14.5 | `var(--text-md)` |
| 15, 16, 17 | `var(--text-lg)` |
| 18, 19, 20 | `var(--text-xl)` |

**Allowlisted raw px (display figures only):**

| Selector | Keep |
|----------|------|
| `.hero-top .val` | `36px` (desktop) |
| `.hero-top .val` inside the existing phone media | `30px` |
| `.gt .val` | `24px` |
| `.btn.icon.btn-x` | `font-size:0` (hides the × glyph; not a type step) |

Print `pt` units (e.g. `.qpaper{font-size:11.5pt}`) stay as `pt` — they are print, not the screen scale.

Also map the shared component sizes onto the tokens while touching them:

```css
.btn{ font-size:var(--text-sm); /* was 13px */ }
.btn.small, .btn.icon{ font-size:var(--text-sm); /* was 12px; both land on --text-sm */ }
.card-h h2{ font-size:var(--text-sm); /* was 13px */ }
```

- [x] **Step 1: Write the failing test**

Create `tests/ui-type-scale.test.mjs`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function styleBlock() {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const start = html.indexOf("<style>");
  const end = html.indexOf("</style>");
  assert.ok(start >= 0 && end > start, "one style block");
  return html.slice(start, end);
}

test("root declares the five type-scale tokens", async () => {
  const css = await styleBlock();
  for (const name of ["--text-xs", "--text-sm", "--text-md", "--text-lg", "--text-xl"]) {
    assert.match(css, new RegExp(name + "\\s*:"), name + " missing");
  }
  assert.match(css, /--text-xs\s*:\s*11px/);
  assert.match(css, /--text-sm\s*:\s*12\.5px/);
  assert.match(css, /--text-md\s*:\s*14px/);
  assert.match(css, /--text-lg\s*:\s*16px/);
  assert.match(css, /--text-xl\s*:\s*20px/);
});

test("screen font-size px only remains on display figures and font-size 0", async () => {
  const css = await styleBlock();
  /* Drop print blocks so pt/print rules do not confuse the screen check. */
  const screen = css.replace(/@media\s+print\s*\{[\s\S]*?\n  \}/g, "");
  const decl = [...screen.matchAll(/font-size\s*:\s*([^;]+);/g)].map((m) => m[1].trim());
  const rawPx = decl.filter((v) => /^\d+(\.\d+)?px$/.test(v));
  const allowed = new Set(["0", "0px", "24px", "30px", "36px"]);
  for (const v of rawPx) {
    assert.ok(allowed.has(v), "unexpected raw font-size " + v + " — use a --text-* token");
  }
  assert.ok(rawPx.includes("36px"), "hero desktop size kept");
  assert.ok(rawPx.includes("30px"), "hero phone size kept");
  assert.ok(rawPx.includes("24px"), "grand-total size kept");
});
```

Append `tests/ui-type-scale.test.mjs` to `package.json` `"test"`.

- [x] **Step 2: Run the test — expect FAIL**

Run: `node --test tests/ui-type-scale.test.mjs`

Expected: FAIL — `--text-*` tokens missing and many raw px sizes remain.

- [x] **Step 3: Add the tokens and replace sizes**

In `:root` of `webapp/index.html`, immediately after `--accent-ink`, add:

```css
    /* Five screen type steps. Display figures (hero / grand total) keep raw px
       on purpose — see docs/ui-ux-and-architecture-plan.md Phase 1. */
    --text-xs:11px;
    --text-sm:12.5px;
    --text-md:14px;
    --text-lg:16px;
    --text-xl:20px;
```

Then replace every other `font-size:<px>` in the `<style>` block per the mapping table. Leave the four allowlisted cases and all `pt` sizes alone. Prefer a careful search-and-replace per size (largest first so `11.5` is not half-eaten by `11`) over a blind regex.

Order of replacement (do exact `font-size:Npx` → `font-size:var(--text-*)`):

1. `14.5px` → `--text-md`
2. `13.5px` → `--text-md`
3. `12.5px` → `--text-sm`
4. `11.5px` → `--text-xs`
5. `10.5px` → `--text-xs`
6. `36px` / `30px` / `24px` / `font-size:0` — skip
7. `20px` → `--text-xl`
8. `19px` → `--text-xl`
9. `18px` → `--text-xl`
10. `17px` → `--text-lg`
11. `16px` → `--text-lg`
12. `15px` → `--text-lg`
13. `14px` → `--text-md`
14. `13px` → `--text-sm`
15. `12px` → `--text-sm`
16. `11px` → `--text-xs`
17. `10px` → `--text-xs`
18. `9px` → `--text-xs`

- [x] **Step 4: Run the type-scale tests — expect PASS**

Run: `node --test tests/ui-type-scale.test.mjs`

Expected: PASS (both tests).

- [x] **Step 5: Run the full suite**

Run: `npm test`

Expected: all pass; count ≥ previous baseline + 2.

- [ ] **Step 6: Commit (optional — only if the user asks)**

```bash
git add webapp/index.html tests/ui-type-scale.test.mjs package.json
git commit -m "$(cat <<'EOF'
Collapse the screen type scale to five CSS tokens.

EOF
)"
```

---

### Task 2: Print inherits; override only what paper needs

**Files:**
- Modify: `webapp/index.html` (`@media print` block, currently ~2623–2665)
- Modify: `tests/ui-type-scale.test.mjs` (add one assertion)

**Interfaces:**
- Consumes: light-theme token values already on `:root` / `styles/shadcn.css`
- Produces: a print block that still forces readable paper from dark mode, but does **not** re-list the full shadcn palette. Keep only:

```css
@media print{
  html.dark{
    color-scheme:light;
    --background:oklch(1 0 0);
    --foreground:oklch(0.148 0.004 228.8);
    --card:oklch(1 0 0);
    --card-foreground:oklch(0.148 0.004 228.8);
    /* Accent text was lifted for dark cards; paper is white, so put the light
       accent-ink back or a figure prints nearly invisible. */
    --accent-ink:oklch(0.5 0.134 242.749);
    /* Flag colours are derived; printing from dark mode otherwise seals green
       on white. */
    --flag-pending-ink:oklch(0.50 0.13 65);
    --flag-pending-face:color-mix(in oklch, var(--amber) 16%, var(--card));
    --flag-pending-ring:color-mix(in oklch, var(--amber) 62%, var(--line));
    --flag-done-face:oklch(0.50 0.11 163);
    --flag-done-ink:oklch(0.99 0.01 163);
  }
  /* …existing hide/layout rules unchanged… */
}
```

Delete from the print dark override (they duplicated the light theme without a print-specific reason): `--primary`, `--primary-foreground`, `--muted`, `--muted-foreground`, `--destructive`, `--border`, `--ring`.

- [x] **Step 1: Extend the test**

Add to `tests/ui-type-scale.test.mjs`:

```js
test("print dark override does not redeclare the full theme", async () => {
  const css = await styleBlock();
  const printAt = css.indexOf("@media print");
  assert.ok(printAt >= 0);
  const printCss = css.slice(printAt);
  const darkBlock = printCss.match(/html\.dark\s*\{([\s\S]*?)\n    \}/);
  assert.ok(darkBlock, "html.dark print override exists");
  const body = darkBlock[1];
  assert.match(body, /--accent-ink:/);
  assert.match(body, /--background:/);
  assert.doesNotMatch(body, /--primary:/);
  assert.doesNotMatch(body, /--muted-foreground:/);
  assert.doesNotMatch(body, /--destructive:/);
  assert.doesNotMatch(body, /--ring:/);
});
```

- [x] **Step 2: Run — expect FAIL**

Run: `node --test tests/ui-type-scale.test.mjs`

Expected: the new test FAIL (print block still declares `--primary`).

- [x] **Step 3: Trim the print dark override**

Edit the `@media print { html.dark { … } }` block to the kept list above. Leave the rest of the print layout rules alone.

- [x] **Step 4: Run type-scale tests — expect PASS**

Run: `node --test tests/ui-type-scale.test.mjs`

Expected: PASS.

- [x] **Step 5: Full suite**

Run: `npm test`

Expected: all pass.

- [ ] **Step 6: Commit (optional — only if the user asks)**

```bash
git add webapp/index.html tests/ui-type-scale.test.mjs
git commit -m "$(cat <<'EOF'
Let print inherit the theme and override only paper-needed tokens.

EOF
)"
```

---

### Task 3: Component vocabulary doc + one-screen proof

**Files:**
- Create: `docs/ui-component-vocabulary.md`
- Modify: `webapp/index.html` (Calculator panel heading / card rules only — the proof migration)
- Modify: `tests/ui-sorting-and-texts.test.mjs` **or** `tests/ui-type-scale.test.mjs` with one selector assert if a class rename happens (prefer no rename)

**Interfaces:**
- Consumes: current class names (do not invent a second button system)
- Produces: a vocabulary page that lists each component, its states, and which type token it uses

Document these exactly (states taken from the live CSS):

**`.btn`** — default, `:hover`, `:active`, `:disabled`, `:focus-visible`; variants `ghost`, `primary`, `small`, `icon`, `icon.btn-x`, `danger`, `blue`. Default type: `--text-sm`.

**`.field`** — column label + control; mention `needs-attention` / `aria-invalid` on the labor warning. Type on labels: `--text-xs` or `--text-sm` as mapped.

**`.card`** — `.card-h`, `.card-b`, `#panel-calculator .card.is-collapsed` / `.card-toggle`. Heading type: `--text-sm`.

**`.tabbtn`** — `[aria-selected="true"]`, `:hover`, `:focus-visible`, `.tab-notice`. Phone size uses `--text-xs`.

**Chips / tones** — `.chip`; status tones from `statusTone` (`on` and siblings as the CSS defines them). Not a second badge system.

**Modals** — `.modal-overlay`, confirm modal, order modal: overlay click / Escape dismiss where already wired; primary and danger actions stay `.btn.primary` / `.btn.danger`.

**One-screen proof:** `#panel-calculator` only. After Task 1 its font sizes should already be tokens; this task checks that and, if any Calculator-scoped rule still hard-codes a size or duplicates a global `.card-h` rule, points it at the shared class/token instead of carrying a local copy. Do **not** restyle Quotation, Customers, or Production in this task.

- [x] **Step 1: Write the vocabulary doc**

Create `docs/ui-component-vocabulary.md` with one short section per component above. Each section: purpose (one sentence), states (bullet list), type token, and "do not" notes (e.g. do not use `--primary` as text colour — use `--accent-ink`).

- [x] **Step 2: Calculator proof pass**

Open the Calculator-related CSS in `webapp/index.html` (`#panel-calculator` rules ~307+ and any `.hero-top` / `.pricing` rules the calculator shares). Confirm every non-allowlisted `font-size` is a `var(--text-*)`. If a Calculator rule re-states something `.card` / `.btn` already provides, delete the duplicate declaration rather than inventing a new class.

- [x] **Step 3: Run tests**

Run: `npm test`

Expected: all pass. No new behaviour, so no required new test unless a selector was renamed (prefer no renames).

- [x] **Step 4: Mark Phase 1 done in the architecture plan**

In `docs/ui-ux-and-architecture-plan.md`:
- Status line → mention Phase 1 done, Phase 2 step 1 not started (until Task 6).
- Phase 1 section → mark items 5–7 done with today's date.
- *Remaining gaps* → drop or strike the Phase 1 bullet.

- [ ] **Step 5: Commit (optional — only if the user asks)**

```bash
git add docs/ui-component-vocabulary.md webapp/index.html docs/ui-ux-and-architecture-plan.md
git commit -m "$(cat <<'EOF'
Document the component vocabulary and close Phase 1.

EOF
)"
```

---

### Task 4: `lib/dom.mjs` helpers (TDD)

**Files:**
- Create: `lib/dom.mjs`
- Create: `tests/dom.test.mjs`
- Modify: `package.json` (`scripts.test` — append `tests/dom.test.mjs`)

**Interfaces:**
- Consumes: nothing (no `import`, no `import.meta`, no `process`, no `require`)
- Produces:

```js
export function roundTo(n, d) { /* identical to webapp/index.html */ }
export function nf(n, d) { /* uses private group() */ }
export function money(n) { return "₱" + nf(n, 2); }
export function pct(n) { return nf(n, 2) + "%"; }
export function minutes(n) { /* identical body */ }
export function stamp() { /* HH:MM from new Date() */ }
export function esc(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
```

`group` stays a non-exported function in the same file. Bodies must be copied from `webapp/index.html` (roundTo / nf / money / minutes / pct / stamp / esc at the line anchors in the architecture plan — re-read before pasting; do not invent).

- [x] **Step 1: Write the failing tests**

Create `tests/dom.test.mjs`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import { esc, money, nf, pct, minutes, stamp, roundTo } from "../lib/dom.mjs";

test("esc encodes the four HTML-sensitive characters", () => {
  assert.equal(esc('a&b<c>d"e'), "a&amp;b&lt;c&gt;d&quot;e");
  assert.equal(esc(null), "null");
  assert.equal(esc(12), "12");
});

test("roundTo and nf format numbers the shop already prints", () => {
  assert.equal(roundTo(1.005, 2), 1.01);
  assert.equal(nf(1234.5, 2), "1,234.50");
  assert.equal(nf(-12, 0), "-12");
  assert.equal(nf("x", 2), "0.00");
});

test("money and pct wrap nf", () => {
  assert.equal(money(12.5), "₱12.50");
  assert.equal(pct(12.5), "12.50%");
});

test("minutes uses min / h / d thresholds", () => {
  assert.equal(minutes(45), "45 min");
  assert.equal(minutes(90), "1 h 30 min");
  assert.equal(minutes(60), "1 h");
  assert.equal(minutes(24 * 60), "1 d");
  assert.equal(minutes(25 * 60), "1 d 1 h");
});

test("stamp returns HH:MM", () => {
  assert.match(stamp(), /^\d{2}:\d{2}$/);
});
```

Append `tests/dom.test.mjs` to `package.json` `"test"`.

- [x] **Step 2: Run — expect FAIL**

Run: `node --test tests/dom.test.mjs`

Expected: FAIL — `Cannot find module '../lib/dom.mjs'` (or similar).

- [x] **Step 3: Implement `lib/dom.mjs`**

Create the file with the seven exports and private `group`. Copy the exact algorithm from `webapp/index.html` (formatting section ~3802–3872, `stamp` ~5085, `esc` ~8184). Keep the file free of imports.

- [x] **Step 4: Run — expect PASS**

Run: `node --test tests/dom.test.mjs`

Expected: PASS.

- [ ] **Step 5: Commit (optional — only if the user asks)**

```bash
git add lib/dom.mjs tests/dom.test.mjs package.json
git commit -m "$(cat <<'EOF'
Add portable DOM formatting helpers with direct unit tests.

EOF
)"
```

---

### Task 5: Inject `lib/dom.mjs` through prebuild; remove inlined copies

**Files:**
- Modify: `scripts/prebuild.mjs`
- Modify: `webapp/index.html` (add marker; delete the seven function bodies + private `group`)
- Modify: `scripts/pglite-dev.mjs` (`needsBuild` includes `lib/dom.mjs`)
- Modify: `tests/source-watch.test.mjs` only if a test hard-codes the needsBuild list with shop-model alone and should show the pattern — the unit tests pass `needsBuild` in; update `pglite-dev.mjs` for sure
- Optional assert: extend `tests/dom.test.mjs` or a tiny prebuild smoke check that `public/kmlabs.js` contains `function esc` after build

**Interfaces:**
- Consumes: `lib/dom.mjs`, marker `/* %%DOM_HELPERS%% */` in the client script
- Produces: helpers as global functions inside the IIFE/script, same names as today so call sites do not change

Injection order in `buildApp()`: after shop-model is injected (or before — they do not reference each other). Recommended: inject DOM helpers **first**, then shop-model, so a future shared name fails loudly at the helpers layer. Strip `export` with the **same** two-replace + assert pattern already used for shop-model.

Marker placement in `webapp/index.html`: put `/* %%DOM_HELPERS%% */` at the top of the formatting section (where `roundTo` currently starts). Delete:

- `group`, `roundTo`, `nf`, `money`, `minutes`, `pct` from the formatting section
- `stamp` from the sync section
- `esc` from the product-math section

Leave `moneyOrDash`, `pctOrDash`, `gramsLoose`, `quoteMinutes`, `hoursShort`, `nnum`, `cents`, `displayedLines`, `tightUnits` in `index.html` — they call the injected globals.

- [x] **Step 1: Write a failing wiring test**

Add to `tests/dom.test.mjs`:

```js
import { readFile } from "node:fs/promises";

test("the client script source reserves a DOM helpers injection marker", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /\/\* %%DOM_HELPERS%% \*\//);
  assert.doesNotMatch(html, /^  function esc\(/m);
  assert.doesNotMatch(html, /^  function money\(/m);
  assert.doesNotMatch(html, /^  function stamp\(/m);
});
```

- [x] **Step 2: Run — expect FAIL**

Run: `node --test tests/dom.test.mjs`

Expected: FAIL on the marker / still-present functions.

- [x] **Step 3: Extend `prebuild.mjs`**

Factor or duplicate the strip logic. Concrete shape:

```js
function stripExports(source, label) {
  const injected = source
    .replace(/^export\s+/gm, "")
    .replace(/(^|[;}\s])export\s+(?=function|const|let|var|class)/g, "$1")
    .trim();
  if (/(^|[^A-Za-z0-9_$])export\s+(function|const|let|var|class)\b/.test(injected)) {
    console.error(`prebuild: ${label} still contains an 'export' the client cannot parse`);
    process.exit(1);
  }
  return injected;
}

// inside buildApp, after reading js:
const dom = stripExports(await readFile("lib/dom.mjs", "utf8"), "dom.mjs");
if (!js.includes("/* %%DOM_HELPERS%% */")) {
  console.error("prebuild: shop script is missing /* %%DOM_HELPERS%% */");
  process.exit(1);
}
let clientJs = js.replace("/* %%DOM_HELPERS%% */", dom);
const model = stripExports(await readFile("lib/shop-model.mjs", "utf8"), "shop-model.mjs");
if (!clientJs.includes("/* %%SHOP_MODEL%% */")) {
  console.error("prebuild: shop script is missing /* %%SHOP_MODEL%% */");
  process.exit(1);
}
clientJs = clientJs.replace("/* %%SHOP_MODEL%% */", model);
```

Keep writing `public/kmlabs.js` from `clientJs` as today.

- [x] **Step 4: Edit `webapp/index.html`**

1. At the formatting section banner, replace the `roundTo`…`pct` function block (including `group`) with:

```js
  /* ---------------- formatting ---------------- */
  /* %%DOM_HELPERS%% */
```

2. Delete `function stamp() { … }` (call sites keep calling `stamp()`).
3. Delete `function esc(s) { … }`.

Do not leave stubs.

- [x] **Step 5: Watcher rebuild list**

In `scripts/pglite-dev.mjs`, change `needsBuild` to:

```js
needsBuild: [
  /^lib\/shop-model\.mjs$/,
  /^lib\/dom\.mjs$/,
  /^webapp\/index\.html$/,
  /^styles\/shadcn\.css$/,
  /^assets\/images\//,
],
```

- [x] **Step 6: Build and verify**

Run:

```bash
node scripts/prebuild.mjs
node --test tests/dom.test.mjs
npm test
```

Expected: `prebuild: ok`; all tests pass. Spot-check: `public/kmlabs.js` contains `function esc` and does not contain `export function esc`.

- [ ] **Step 7: Commit (optional — only if the user asks)**

```bash
git add lib/dom.mjs webapp/index.html scripts/prebuild.mjs scripts/pglite-dev.mjs tests/dom.test.mjs package.json
git commit -m "$(cat <<'EOF'
Inject portable DOM helpers into the client and drop the inlined copies.

EOF
)"
```

---

### Task 6: Close the resume for this slice

**Files:**
- Modify: `docs/ui-ux-and-architecture-plan.md`
- Modify: `docs/superpowers/plans/2026-12-02-phase1-and-dom-helpers.md` (checkboxes — as tasks complete)

**Interfaces:**
- Produces: an accurate *Where we are* so the next session starts at Phase 2 step 2 (serve `shop-model` as a real module) pending decision 3

- [x] **Step 1: Update the architecture plan**

- Status: **Phase 0 done, Phase 1 done, Phase 2 step 1 done; decision 3 still open**
- Remaining gaps: remove Phase 1; note `esc` lives in `lib/dom.mjs`; next code step is Phase 2 step 2
- Phase 2 table step 1 → Done with today's date
- One-line summary → next is stop stripping `export` for `shop-model` (decision 3)
- Test baseline → whatever `npm test` reports after Task 5

- [x] **Step 2: Full verify**

Run: `npm test`

Expected: all pass.

- [ ] **Step 3: Commit (optional — only if the user asks)**

```bash
git add docs/ui-ux-and-architecture-plan.md docs/superpowers/plans/2026-12-02-phase1-and-dom-helpers.md
git commit -m "$(cat <<'EOF'
Record Phase 1 and the DOM helper extraction as done.

EOF
)"
```

---

## Self-review

1. **Spec coverage:** Phase 1 items 5 (type scale), 6 (print tokens), 7 (vocabulary + one screen) → Tasks 1–3. Phase 2 step 1 (`dom.js` helpers) → Tasks 4–5. Resume hygiene → Task 6.
2. **Placeholders:** None. Mappings, allowlists, function lists, and commands are concrete.
3. **Type consistency:** Module path is `lib/dom.mjs` everywhere; marker is `/* %%DOM_HELPERS%% */`; exports match the call names already used in `webapp/index.html`.
4. **Out of scope kept out:** No esbuild, no `type="module"`, no domain extraction, no quotation renderer, no rate-slot file split.

---

Plan complete and saved to `docs/superpowers/plans/2026-12-02-phase1-and-dom-helpers.md`. Two execution options:

1. **Subagent-Driven (recommended)** — fresh subagent per task, review between tasks
2. **Inline Execution** — run the tasks in this session with executing-plans checkpoints

Which approach?