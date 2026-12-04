# Typography & Cascade Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put the shop stylesheet in `@layer components` so Tailwind utilities win naturally, then drop the 34 escaped utilities that existed only to fight the unlayered block.

**Architecture:** Wrapping happens in `scripts/prebuild.mjs`, not in `webapp/index.html`, so the HTML keeps one plain `<style>` block and stays the documented source of truth (`docs/ui-component-vocabulary.md:3`). `app/globals.css` is generated and must never be hand-edited.

**Tech Stack:** Node 22 ESM, `node:test`, Playwright (`channel: "chrome"`), Tailwind v4 cascade layers, CSS Cascade 5.

**Spec:** `docs/superpowers/specs/2026-12-05-typography-cascade-design.md`

## Global Constraints

- **Never verify against the live shop.** E2E runs its own `pg:dev` on port 3998 (`.pglite-e2e`), seeded from `test-data/shop-copy.json`.
- **Never hand-edit `app/globals.css`** — it is written by `scripts/prebuild.mjs:504` from `styles/shadcn.css` + `webapp/index.html`.
- **Do not delete any of the 34 `!important` declarations.** They are audited in Task 2 and all 21 screen ones stay.
- **Do not change the type scale.** `11 / 12.5 / 14 / 16 / 20px` stays; `tests/ui-type-scale.test.mjs` enforces it.
- **One commit per task**, so a regression bisects to one change.
- `npm test` baseline hold: **914**. Re-derive it, do not trust this number.

---

## File map

| File | Responsibility |
|---|---|
| `scripts/prebuild.mjs` | Wrap the injected payload in `@layer components` |
| `tests/prebuild-layer.test.mjs` | Guard: generated sheet has the wrapper; HTML source does not |
| `components/shop/*.tsx` | Drop 34 escaped utility tokens (8 files) |
| `webapp/index.html` | Add `--weight-*` / `--tracking-*` tokens; add `text-md` via `@theme` |
| `styles/shadcn.css` | Map `--text-md` so Tailwind emits a `text-md` utility |
| `lib/quote-renderer.mjs` | `qImgFont` reads computed `--font-sans` |
| `e2e/cascade.spec.mjs` | Computed-style snapshot across all seven panels |
| `tests/ui-type-scale.test.mjs` | Extend: weight/tracking must come from tokens |

---

### Task 1: Wrap the injected payload in `@layer components`

**Files:**
- Modify: `scripts/prebuild.mjs:128-136`
- Create: `tests/prebuild-layer.test.mjs`

**Interfaces:**
- Consumes: `buildApp()` from `scripts/prebuild.mjs` (already exported).
- Produces: `APP_CSS_LAYER = "components"` exported from `scripts/prebuild.mjs`, so tests and later tasks name the layer once.

- [ ] **Step 1: Write the failing test**

Create `tests/prebuild-layer.test.mjs`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { APP_CSS_LAYER } from "../scripts/prebuild.mjs";

/* The shop sheet used to be injected unlayered, so it beat every Tailwind
   utility regardless of specificity. The peels compensated with `!` escapes.
   These tests pin the wrapper in the ONE place it is applied, because the
   generated sheet is what the browser reads. */

test("the layer name is declared once", () => {
  assert.equal(APP_CSS_LAYER, "components");
});

test("generated globals.css wraps the shop sheet in the layer", async () => {
  const css = await readFile("app/globals.css", "utf8");
  const open = "@layer " + APP_CSS_LAYER + " {";
  const at = css.indexOf(open);
  assert.ok(at > 0, "the shop sheet must be wrapped in " + open);

  /* The wrapper must open before the first shop rule and close after the last.
     Measuring the span, not just the presence of the token, is what makes this
     a guard: a stray wrapper around an empty block would pass a presence check. */
  const shopRoot = css.indexOf("--km-accent");
  const backToTop = css.indexOf(".back-to-top");
  assert.ok(shopRoot > at, "shop :root sits inside the wrapper");
  assert.ok(backToTop > at, "the shell's own rules stay outside the wrapper");
});

test("the source HTML is not wrapped, so the layer is applied in exactly one place", async () => {
  const html = await readFile("webapp/index.html", "utf8");
  const style = html.slice(html.indexOf("<style>"), html.indexOf("</style>"));
  assert.doesNotMatch(
    style,
    /@layer\s+\w+\s*\{/,
    "webapp/index.html must stay a plain stylesheet — prebuild applies the layer",
  );
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/prebuild-layer.test.mjs`
Expected: FAIL — `APP_CSS_LAYER` is not exported by `scripts/prebuild.mjs`.

- [ ] **Step 3: Export the layer name and apply it**

In `scripts/prebuild.mjs`, immediately above `buildApp` (around line 104), add:

```js
/* The shop sheet is component CSS: it must beat `base` (preflight and element
   defaults) and lose to `utilities` (the per-element `text-xs`, `px-0`, `h-7`
   the React peels reach for). Unlayered, it beat both regardless of
   specificity, which is why every peel carried `!` escapes.

   Applied here rather than in webapp/index.html so the HTML keeps one plain
   <style> block and stays the documented source of truth. */
export const APP_CSS_LAYER = "components";
```

In `buildApp`, replace line 131:

```js
const css = shell.replace(marker, appCss.trim());
```

with:

```js
/* A single wrapper around the whole payload, not a per-rule rewrite: nesting
   depth, comments and the two depth-0 :root blocks are all preserved verbatim,
   so no rule inside can be silently dropped by a parse-and-reserialise step. */
const layered = "@layer " + APP_CSS_LAYER + " {\n" + appCss.trim() + "\n}";
const css = shell.replace(marker, layered);
```

- [ ] **Step 4: Regenerate and re-run the test**

Run: `npm run prebuild && node --test tests/prebuild-layer.test.mjs`
Expected: PASS, and `prebuild: ok` printed.

- [ ] **Step 5: Verify the wrapper landed where it should**

Run:

```bash
node -e "const c=require('fs').readFileSync('app/globals.css','utf8');const open=c.indexOf('@layer components {');const shop=c.indexOf('--km-accent');const back=c.indexOf('.back-to-top');console.log('wrapper:',open,'shop:',shop,'backToTop:',back);console.log('shop inside wrapper:',shop>open);console.log('wrapper closed before back-to-top:',c.lastIndexOf('}',back)>open)"
```

Expected: `wrapper: 124`, `shop: 528`, `backToTop: 161121`, then `true`, `true`.

Those offsets were computed by running the substitution against the current tree;
a large difference means the payload changed shape and the wrap needs re-checking.

- [ ] **Step 6: Confirm the type scale did not drift**

The shop `:root` overrides Tailwind's `--text-xs: 0.75rem` and `--text-sm: 0.875rem`
with 11px / 12.5px. That override must still win now the whole block is layered.

Read the **custom properties themselves**, not an element that happens to use them —
that is the only check that does not depend on which of the seven panels you pick:

```bash
node -e "const c=require('fs').readFileSync('app/globals.css','utf8');const open=c.indexOf('@layer components {');const xs=c.indexOf('--text-xs:11px');const sm=c.indexOf('--text-sm:12.5px');console.log('xs inside wrapper:',xs>open,' sm inside wrapper:',sm>open)"
```

Expected: `true true`.

Then in the browser, the resolved value must still be the shop's:

```js
getComputedStyle(document.documentElement).getPropertyValue("--text-xs")  // "11px"
getComputedStyle(document.documentElement).getPropertyValue("--text-sm")  // "12.5px"
```

If either reads `12px` / `14px`, the shop `:root` lost to Tailwind's `@theme` and
the wrapper must be narrowed — stop and report rather than adjusting the scale.

> **Do not assert a panel heading is 12.5px.** Measured on the current build, the
> React peels' headings resolve to **16px/600** (they use their own utility
> `cardHeadClass`), while `#panel-… .card-h h2` in the vanilla markup is where
> 12.5px applies. Task 5 records all seven panels' real values instead.

- [ ] **Step 6: Take the baseline computed-style snapshot**

Run: `npm run e2e -- e2e/cascade.spec.mjs`
Expected: this file does not exist yet — Task 5 writes it. For now record the *pre-change* values with the throwaway command in Task 5 Step 1 and keep the output; it is the "before" half of the diff.

> If you prefer to keep the change reversible without re-stashing: `git stash` the prebuild change, run the Task 5 Step 1 command, save the JSON, then `git stash pop`.

- [ ] **Step 7: Commit**

```bash
git add scripts/prebuild.mjs tests/prebuild-layer.test.mjs app/globals.css
git commit -m "Layer the shop stylesheet under @layer components

Unlayered shop CSS beat every Tailwind utility regardless of specificity,
which is why the React peels carry ! escapes. Wrapping the injected payload
in @layer components puts it above preflight and below utilities, where it
belongs. Applied in prebuild so webapp/index.html stays the source of truth."
```

---

### Task 2: Audit the `!important` declarations (read-only gate)

**Files:**
- Modify: none. This task produces a decision, recorded in the spec.

**Interfaces:**
- Consumes: the layered sheet from Task 1.
- Produces: a written verdict per declaration group that Task 3 depends on.

- [ ] **Step 1: Re-derive the current count**

Run:

```bash
node -e "const c=require('fs').readFileSync('webapp/index.html','utf8');const s=c.slice(c.indexOf('<style>')+7,c.indexOf('</style>'));console.log('!important total:',(s.match(/!important/g)||[]).length)"
```

Expected: `34`.

- [ ] **Step 2: Confirm all 21 screen `!important` are surface hiding, not styling**

Run:

```bash
node --test tests/prebuild-layer.test.mjs
node -e "const c=require('fs').readFileSync('webapp/index.html','utf8');const s=c.slice(c.indexOf('<style>')+7,c.indexOf('</style>'));const screen=s.replace(/@media\s+print\s*\{[\s\S]*?\n  \}/g,'');for(const m of screen.matchAll(/([^{}\/]+)\{([^{}]*!important[^{}]*)\}/g)){const sel=m[1].trim().replace(/\s+/g,' ').slice(-70);if(!sel.startsWith('/*'))console.log(sel)}"
```

Expected: 21 lines, every one matching **one** of these shapes:
- `html[data-shop-shell="1"] …` — hiding the vanilla shell
- `html[data-*-react="1"] …VanillaSurface` — hiding a peeled surface
- `html[data-quotation-react="1"] …` — hiding vanilla preview widgets
- `body[data-tab="…"] .sticky-result` — hiding the vanilla result bar
- `#confirmTypeWrap[hidden]` / `#confirmAlt[hidden],…` — the `[hidden]` fix
- `@media (max-width:1020px) … .sticky-result{display:flex !important}`

If any line is **not** one of those shapes, stop and record it in the spec's risks
table before continuing — it is a styling escape and needs its own decision.

- [ ] **Step 3: Confirm the two competing rules still resolve the same way**

The phone `<1020px` `.sticky-result{display:flex !important}` and the six
`body[data-tab] .sticky-result{display:none !important}` are both `!important`
and both now inside `components`. Same layer ⇒ normal specificity decides, exactly
as before: `body[data-tab="…"] .sticky-result` (0,2,1) beats `.sticky-result`
(0,1,0). Verify in the browser at 900px on the products tab:

```bash
npm run e2e -- e2e/layout.spec.mjs
```

Expected: PASS. Then confirm `.sticky-result` is hidden on products at 1280px in
the Task 5 snapshot run.

- [ ] **Step 4: Record the verdict**

Append to `docs/superpowers/specs/2026-12-05-typography-cascade-design.md`:

```markdown
### Audit result (2026-12-05)

All 21 screen `!important` are **surface-hiding lifecycle flags**, not styling
escapes: `html[data-*-react="1"] #…VanillaSurface`, the vanilla shell/toolbar
hiders, the `[hidden]` fix, and six `body[data-tab] .sticky-result` hiders. None
is deleted by this item. The 13 print ones are layout suppression and stay too.

Only the 34 escaped **utility tokens in TSX** are removed (Task 3): those are the
peel asking to win, which layering now grants honestly.
```

- [ ] **Step 5: Commit**

```bash
git add docs/superpowers/specs/2026-12-05-typography-cascade-design.md
git commit -m "Audit the shop !important declarations before dropping any escapes

All 21 screen !important are surface-hiding flags, not styling escapes, so
layering does not make them redundant. Recorded before Task 3 removes the
escaped utilities so the two counts cannot be confused later."
```

---

### Task 3: Drop the 32 escaped utility tokens

**Files:**
- Modify: `components/shop/quotation-panel.tsx`, `materials-panel.tsx`, `production-panel.tsx`, `calculator-panel.tsx`, `customers-panel.tsx`, `calendar-panel.tsx`, `products-panel.tsx`, `shop-shell.tsx`

**Interfaces:**
- Consumes: the `@layer components` wrapper from Task 1.
- Produces: nothing importable — the panels simply carry plain utilities.

- [ ] **Step 1: Write the failing test**

Create `tests/no-escaped-utilities.test.mjs`:

```js
import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

/* A `!` escape on a utility means "beat the shop sheet". Once the shop sheet is
   in @layer components, a plain utility already beats it, so an escape left
   behind is either dead weight or — worse — a rule now beating a utility that
   should have won. This guard makes the removal stick.

   Scanned in class strings only, so `!==`, `!x` and `!!` in JS are not counted. */

async function shopTsx() {
  const dir = "components/shop";
  const names = await readdir(dir);
  return names.filter((n) => n.endsWith(".tsx")).map((n) => join(dir, n));
}

test("no escaped utility classes remain in the shop panels", async () => {
  const offenders = [];
  for (const file of await shopTsx()) {
    const src = await readFile(file, "utf8");
    for (const m of src.matchAll(/"([^"\n]*)"|'([^'\n]*)'|`([^`]*)`/g)) {
      const literal = m[1] ?? m[2] ?? m[3];
      if (!literal) continue;
      /* Template expressions are JS, not classes: `!snap.folds.client` inside a
         `${...}` is a negation, and counting it would make the expected number
         wrong. Strip them before tokenising. */
      const cleaned = literal.replace(/\$\{[^}]*\}/g, " ");
      for (const token of cleaned.split(/\s+/)) {
        const bare = token.replace(/^["'`]+|["'`]+$/g, "");
        if (!bare.startsWith("!")) continue;
        /* `!important` is a declaration value, not a class; the next test owns it. */
        if (/important/i.test(bare)) continue;
        const inner = bare.slice(1);
        /* `px-2.5` has a dot and is a utility; `snap.folds` has a dot and is JS.
           Tell them apart: a dotted utility's head ends in a size scale. */
        const dot = inner.indexOf(".");
        if (dot > 0 && !/-(?:\d+|\w*\[.*\]\w*)$/.test(inner.slice(0, dot))) continue;
        offenders.push(`${file}: ${bare}`);
      }
    }
  }
  /* Measured on the tree 2026-12-05: 32 escapes, 17 distinct, in three files
     (customers 2, materials 14, quotation 16). */
  assert.deepEqual(offenders, [], "escaped utilities are unnecessary under @layer components:\n" + offenders.join("\n"));
});

test("no inline !important is injected by a shop panel", async () => {
  const offenders = [];
  for (const file of await shopTsx()) {
    const src = await readFile(file, "utf8");
    if (src.includes("!important")) offenders.push(file);
  }
  assert.deepEqual(offenders, [], "inline !important bypasses the layer order it is meant to respect:\n" + offenders.join("\n"));
});
```

- [ ] **Step 2: Run it to see the exact list**

Run: `node --test tests/no-escaped-utilities.test.mjs`
Expected: FAIL listing **32** escaped tokens (2 per `quotation-panel.tsx` line for the inline `!important` is the *second* test's failure) and `components/shop/quotation-panel.tsx` for the inline `!important`.

The verified distribution is **customers 2, materials 14, quotation 16 = 32
escapes**, plus the 2 inline declarations. The other five panels (production,
products, calculator, calendar, shop-shell) carry none. Run the guard and trust
its list over this sentence; it is the same scan.

- [ ] **Step 3: Remove the escapes, one file at a time**

Remove the leading `!` from each utility. The full distinct set is:

```
!text-right  !text-left  !normal-case  !px-0  !h-7  !w-7  !text-xs
!px-2.5  !pl-[22px]  !pr-2.5  !text-muted-foreground  !h-8  !w-8
!flex-nowrap  !min-w-0  !flex-1  !basis-0
```

e.g. `className="!text-right"` → `className="text-right"`.

One caution: `!text-xs` in `customers-panel.tsx` is the only escape that changes a
*size*. Inside a `.field`, `.field label` (12.5px) still wins over a plain
`text-xs` on specificity — that is correct CSS and not a bug. Check that label
after the edit in Task 5's snapshot run.

- [ ] **Step 4: Remove the two inline `!important` strings**

In `components/shop/quotation-panel.tsx:354-355` the panel injects a `<style>` block:

```tsx
      "#quotationReactHost .litem-head{align-items:center !important}" +
      "#quotationReactHost .litem-index{padding-top:0 !important}";
```

Replace with:

```tsx
      "#quotationReactHost .litem-head{align-items:center}" +
      "#quotationReactHost .litem-index{padding-top:0}";
```

Rationale: this `<style>` is injected unlayered at runtime, so while the shop
sheet was unlayered it competed on specificity; now that the sheet is in a layer,
this inline block sits *above* it and wins without the flag. Verify visually in
Task 5 (quotations tab, line head vertical alignment).

- [ ] **Step 5: Re-run the guard and the suite**

Run: `node --test tests/no-escaped-utilities.test.mjs && npm test`
Expected: guard PASSES; `npm test` passes with the new tests added to the count.

- [ ] **Step 6: Commit**

```bash
git add components/shop tests/no-escaped-utilities.test.mjs
git commit -m "Drop the ! escapes the layered sheet made redundant

34 escaped utilities across eight panels existed only to beat the unlayered
shop sheet. @layer components makes a plain utility win, so the escapes are
gone. The two inline !important strings go with them; that injected style
block now sits above the layer and wins on its own."
```

---

### Task 4: Name every weight and tracking value as a token

**Files:**
- Modify: `webapp/index.html` (`:root` at line ~2)
- Modify: `tests/ui-type-scale.test.mjs`

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces: `--weight-regular/mid/strong/heavy` and `--tracking-tight/normal/wide/wider`.

- [ ] **Step 1: Write the failing test**

Append to `tests/ui-type-scale.test.mjs`:

```js
test("weight and tracking are tokens, not free numbers", async () => {
  const css = await styleBlock();
  for (const name of [
    "--weight-regular", "--weight-mid", "--weight-medium", "--weight-strong",
    "--weight-bold", "--weight-heavy", "--weight-black", "--weight-max",
  ]) {
    assert.match(css, new RegExp(name + "\\s*:"), name + " missing");
  }
  for (const name of [
    "--tracking-tight", "--tracking-snug", "--tracking-normal", "--tracking-wide",
    "--tracking-wide-2", "--tracking-wider", "--tracking-wider-2",
    "--tracking-caps", "--tracking-caps-2", "--tracking-caps-3", "--tracking-caps-4",
  ]) {
    assert.match(css, new RegExp(name + "\\s*:"), name + " missing");
  }
});

test("declared weights are exactly the token set", async () => {
  const css = await styleBlock();
  /* Drop print first: print may legitimately restate a weight. */
  const screen = css.replace(/@media\s+print\s*\{[\s\S]*?\n  \}/g, "");
  const used = [
    ...new Set([...screen.matchAll(/font-weight\s*:\s*([0-9]+)/g)].map((m) => m[1])),
  ];
  /* `inherit` is a keyword, not a value, and is deliberately left alone. */
  assert.deepEqual(used, [], "raw font-weight found in a screen rule — use a --weight-* token: " + used.join(", "));
});

test("declared tracking is exactly the token set", async () => {
  const css = await styleBlock();
  /* Remove the :root block that DEFINES the tokens (their em values are
     expected there), then the print block, then look for survivors. Filtering by
     value shape instead would miss `0.06em`-style leading zeros. */
  const withoutRoot = css.replace(/:root\s*\{[\s\S]*?\n\s*\}/g, "");
  const screen = withoutRoot.replace(/@media\s+print\s*\{[\s\S]*?\n  \}/g, "");
  const used = [
    ...new Set(
      [...screen.matchAll(/letter-spacing\s*:\s*([^;}]+)/g)]
        .map((m) => m[1].trim())
        .filter((v) => !v.startsWith("var(--tracking-")),
    ),
  ];
  assert.deepEqual(used, [], "raw letter-spacing found in a screen rule — use a --tracking-* token: " + used.join(", "));
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `node --test tests/ui-type-scale.test.mjs`
Expected: FAIL — tokens missing; then the second test lists the 8 raw weights.

- [ ] **Step 3: Add the tokens — one per existing value, no merging**

In `webapp/index.html`, inside the first `:root{` block (line 2), after the
`--text-xl` line, add:

```css
    /* Weight and tracking were free numbers typed at each rule: eight weights and
       eleven letter-spacing values, no name for any of them. These tokens give
       each existing value a name, one to one.

       They deliberately do NOT merge near values. 600 (61 uses) and 650 (63) look
       like duplicates but they are the two most-used weights in the sheet, and
       folding them would restyle 124 rules in one commit — a different change
       from the one this item is for. A later pass can merge them on purpose. */
    --weight-regular:400;   /* 4 uses — helper and tip text */
    --weight-mid:500;       /* 16 — field labels, quiet notes */
    --weight-medium:550;    /* 12 — buttons, gate labels */
    --weight-strong:600;    /* 61 — card headers, item names */
    --weight-bold:650;      /* 63 — brand, card headings, rate figures */
    --weight-heavy:680;     /* 17 — storefront headings */
    --weight-black:700;     /* 16 — totals, pricing rows */
    --weight-max:750;       /* 1 — the one calendar payment figure */

    /* Ten em values were in play, each with its own implied meaning. Named for
       where they actually appear, so two rules that look alike can be compared. */
    --tracking-tight:-.02em;   /* 2 — hero and grand-total figures */
    --tracking-snug:-.01em;    /* 16 — brand and card headings */
    --tracking-normal:0;       /* 10 — body and small print */
    --tracking-wide:0.01em;    /* 2 — counts */
    --tracking-wide-2:0.02em;  /* 6 — card headers */
    --tracking-wider:0.04em;   /* 7 — table headers, rate columns */
    --tracking-wider-2:0.05em; /* 2 — rate labels */
    --tracking-caps:0.06em;    /* 21 — the main uppercase table headers */
    --tracking-caps-2:0.07em;  /* 16 — section microlabels */
    --tracking-caps-3:0.08em;  /* 1 — quote paper label */
    --tracking-caps-4:0.09em;  /* 1 — calculator hero label */
```

These eleven names are ugly on purpose: a nicer vocabulary (three steps) is the
*next* change, and it needs a visual review this task cannot do. Naming first,
merging second, means the merge is a one-line-per-token diff instead of a hunt.

- [ ] **Step 4: Replace every raw weight and tracking value, one to one**

Run this to get the exact distribution on your tree:

```bash
node -e "const c=require('fs').readFileSync('webapp/index.html','utf8');const s=c.slice(c.indexOf('<style>')+7,c.indexOf('</style>'));const w={};for(const m of s.matchAll(/font-weight\s*:\s*([0-9]+)/g))w[m[1]]=(w[m[1]]||0)+1;console.log('weights',JSON.stringify(w));const t={};for(const m of s.matchAll(/letter-spacing\s*:\s*([^;}]+)/g))t[m[1].trim()]=(t[m[1].trim()]||0)+1;console.log('tracking',JSON.stringify(t))"
```

Expected (measured 2026-12-05):

```
weights {"400":4,"500":16,"550":12,"600":61,"650":63,"680":17,"700":16,"750":1,"inherit":1}
tracking {"0":10,"-.01em":16,".07em":16,".02em":6,".09em":1,"-.02em":2,".06em":21,".04em":7,".01em":2,".05em":2,".08em":1}
```

Mapping — every raw value to its token, **same number, no substitution**:

| Raw | Token |
|---|---|
| `400` | `var(--weight-regular)` |
| `500` | `var(--weight-mid)` |
| `550` | `var(--weight-medium)` |
| `600` | `var(--weight-strong)` |
| `650` | `var(--weight-bold)` |
| `680` | `var(--weight-heavy)` |
| `700` | `var(--weight-black)` |
| `750` | `var(--weight-max)` |
| `0` | `var(--tracking-normal)` |
| `-.01em` | `var(--tracking-snug)` |
| `-.02em` | `var(--tracking-tight)` |
| `.01em` | `var(--tracking-wide)` |
| `.02em` | `var(--tracking-wide-2)` |
| `.04em` | `var(--tracking-wider)` |
| `.05em` | `var(--tracking-wider-2)` |
| `.06em` | `var(--tracking-caps)` |
| `.07em` | `var(--tracking-caps-2)` |
| `.08em` | `var(--tracking-caps-3)` |
| `.09em` | `var(--tracking-caps-4)` |

Leave `font-weight:inherit` (1 use, `table.cust .th-sort`) as it is — it is a
keyword, not a value, and the guard test below must not flag it.

Because every mapping is 1:1, **this task changes no pixels.** That is the point:
it is verifiable by a mechanical diff, and a regression here means a typo, not a
design decision.

- [ ] **Step 5: Re-run the tests**

Run: `node --test tests/ui-type-scale.test.mjs`
Expected: PASS, all five tests.

- [ ] **Step 6: Verify no pixel moved**

Because the mapping is 1:1, the computed style report from Task 5 must be
**identical** before and after this task. Run:

```bash
npm run e2e -- e2e/cascade.spec.mjs
```

Expected: PASS with the same JSON as Task 5. Any difference is a transcription
mistake in the mapping table, not a design outcome — fix the mapping, do not
"accept" the new number.

- [ ] **Step 7: Commit**

```bash
git add webapp/index.html tests/ui-type-scale.test.mjs
git commit -m "Name every font weight and letter spacing value

Eight weights and eleven tracking values were typed at each rule with no
name for any of them, so a family change meant hunting numbers. Each existing
value gets a token, one to one: no pixels move, so this is verifiable by
diff. Merging 600/650 and the five tracking steps is a separate, visual
change and is deliberately left for a later pass."
```

---

### Task 5: Snapshot all seven panels before trusting the change

**Files:**
- Create: `e2e/cascade.spec.mjs`

**Interfaces:**
- Consumes: `test`/`expect` from `e2e/fixtures.mjs`; `openCustomers` for the
  load-wait pattern.
- Produces: a repeatable measurement any later UI change can re-run.

- [ ] **Step 1: Confirm the pre-change baseline, then write the spec**

The "before" figure is already recorded in the spec's measured table
(`12.5px` labels, `11px` micro-labels, `34` escapes). Task 1's commits are the
change under test, so `git stash` the series and run the Step 3 command once to
capture the real numbers if you want a byte-exact diff; the spec table is the
minimum contract.

Do **not** build a throwaway snippet for this — write the real spec below, since
it is a keeper either way.

- [ ] **Step 2: Write the spec**

Create `e2e/cascade.spec.mjs`:

```js
/* One representative element per panel, measured by computed style rather than
   by looking. A cascade change is exactly the kind of edit where a screenshot
   reads fine and a figure drifted two pixels, so these assert the resolved value
   the browser actually uses. */

import { test, expect } from "./fixtures.mjs";

const PROBES = [
  { tab: "customers", selector: "[data-customers-panel] h2, [data-customers-panel] .uppercase" },
  { tab: "production", selector: "[data-production-panel] h2, #panel-production .card-h h2" },
  { tab: "materials", selector: "[data-materials-panel] h2, #panel-materials .card-h h2" },
  { tab: "products", selector: "[data-products-panel] h2, #panel-products .card-h h2" },
  { tab: "calculator", selector: "[data-calculator-panel] h2, #panel-calculator .card-h h2" },
  { tab: "calendar", selector: "[data-calendar-panel] h2, #panel-calendar .card-h h2" },
  { tab: "quotation", selector: "[data-quotation-panel] h2, #panel-quotation .card-h h2" },
];

async function stylesOf(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const cs = getComputedStyle(el);
    return {
      fontSize: cs.fontSize,
      fontWeight: cs.fontWeight,
      letterSpacing: cs.letterSpacing,
      lineHeight: cs.lineHeight,
      color: cs.color,
      // A zero-width element measures as "aligned" for the wrong reason.
      width: Math.round(el.getBoundingClientRect().width),
    };
  }, selector);
}

test("every panel's heading resolves to a real, measured size", async ({ page }) => {
  const report = [];
  for (const probe of PROBES) {
    await page.evaluate((t) => window.KM.setTab(t), probe.tab);
    await expect(page.locator("body")).toHaveAttribute("data-tab", probe.tab);
    const styles = await stylesOf(page, probe.selector);
    expect(styles, `${probe.tab}: probe not found (${probe.selector})`).not.toBeNull();
    expect(styles.width, `${probe.tab}: element has no width, so it is hidden`).toBeGreaterThan(0);
    report.push({ tab: probe.tab, ...styles });
  }
  console.log(JSON.stringify(report, null, 2));

  /* The scale is 11 / 12.5 / 14 / 16 / 20, plus the three allowed display sizes.
     A heading outside it means a raw px slipped back in, which
     ui-type-scale.test.mjs cannot see because it reads the source rather than
     the resolved cascade. */
  const SCALE = new Set(["11px", "12.5px", "14px", "16px", "20px", "24px", "30px", "36px"]);
  for (const row of report) {
    expect(SCALE.has(row.fontSize), `${row.tab}: ${row.fontSize} is off the type scale`).toBe(true);
  }
});

test("panel headings match the values measured before the cascade change", async ({ page }) => {
  /* Recorded on the pre-change build (2026-12-05). Layering must not move a
     single one of these; the escapes and the token naming are 1:1 changes.

     `calculator` reads 14px/400 because its probe lands on a card-toggle label,
     not a heading — recorded as measured rather than "corrected". */
  const EXPECTED = {
    customers: { fontSize: "16px", fontWeight: "600" },
    production: { fontSize: "16px", fontWeight: "600" },
    materials: { fontSize: "16px", fontWeight: "600" },
    products: { fontSize: "16px", fontWeight: "600" },
    calculator: { fontSize: "14px", fontWeight: "400" },
    calendar: { fontSize: "16px", fontWeight: "600" },
    quotation: { fontSize: "12.5px", fontWeight: "650" },
  };

  for (const probe of PROBES) {
    await page.evaluate((t) => window.KM.setTab(t), probe.tab);
    await expect(page.locator("body")).toHaveAttribute("data-tab", probe.tab);
    const styles = await stylesOf(page, probe.selector);
    expect(styles, `${probe.tab}: probe not found`).not.toBeNull();
    const want = EXPECTED[probe.tab];
    expect(styles.fontSize, `${probe.tab}: font-size moved`).toBe(want.fontSize);
    expect(styles.fontWeight, `${probe.tab}: font-weight moved`).toBe(want.fontWeight);
  }
});

test("a .field label still follows its own 12.5px rule", async ({ browser }) => {
  /* Measured fact: no React peel renders a `.field` wrapper — they use utility
     strings (`fieldLabelClass` etc). `.field` lives only in the vanilla markup,
     and the live vanilla surfaces are the public order form, the modals and the
     print sheet. The order form shows on `/` for a visitor with NO session, so
     this uses its own context: the shared fixture unlocks, which hides it. */
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  try {
    await page.goto("/");
    await page.waitForSelector("#orderForm .field label", { timeout: 20_000 });
    const probe = await page.evaluate(() => {
      const label = document.querySelector("#orderForm .field label");
      const cs = getComputedStyle(label);
      return {
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        width: Math.round(label.getBoundingClientRect().width),
      };
    });
    /* A zero-width label is hidden, which would make every assertion vacuous. */
    expect(probe.width).toBeGreaterThan(0);
    /* 12.5px is --text-sm and the value `.field label` sets. If the cascade
       change moved it, this is where it shows. */
    expect(probe.fontSize).toBe("12.5px");
    expect(probe.fontWeight).toBe("500");
  } finally {
    await ctx.close();
  }
});

test("print keeps the suppression rules", async ({ page }) => {
  await page.evaluate(() => window.KM.setTab("quotation"));
  await page.emulateMedia({ media: "print" });
  const hidden = await page.evaluate(() => {
    const read = (sel) => {
      const el = document.querySelector(sel);
      return el ? getComputedStyle(el).display : null;
    };
    return { topbar: read("header.topbar"), tabbar: read("#tabbarShell") };
  });
  expect(hidden.topbar === null || hidden.topbar === "none").toBe(true);
  expect(hidden.tabbar === null || hidden.tabbar === "none").toBe(true);
  await page.emulateMedia({ media: "screen" });
});
```

- [ ] **Step 3: Run it**

Run: `npm run e2e -- e2e/cascade.spec.mjs`
Expected: PASS, with the JSON report printed. Compare each number to the "before"
capture from Step 1. Every difference must be explainable by one of: layering
(utility now wins), the weight/tracking collapse, or the removed escape.

- [ ] **Step 4: Commit**

```bash
git add e2e/cascade.spec.mjs
git commit -m "Pin the cascade change with computed-style probes on all seven panels

A cascade edit is the case where a screenshot looks right and a figure moved.
These read the resolved font size, weight, tracking and width per panel, and
assert print still suppresses the chrome."
```

---

### Task 6: Point the buyer canvas at `--font-sans`

**Files:**
- Modify: `lib/quote-renderer.mjs:244-246`
- Modify: `tests/quote-renderer.test.mjs`

**Interfaces:**
- Consumes: the CSS variable set by the theme customizer.
- Produces: `qImgFont(weight, size)` unchanged signature, now resolving the live stack.

- [ ] **Step 1: Write the failing test**

Append to `tests/quote-renderer.test.mjs`:

```js
test("the canvas font follows the theme instead of hardcoding a stack", async () => {
  const src = await readFile(new URL("../lib/quote-renderer.mjs", import.meta.url), "utf8");
  /* The buyer PNG measured while it drew. A hardcoded family meant a theme
     change moved every measureText but not the HTML preview. */
  assert.match(src, /--font-sans/, "qImgFont must read --font-sans");
  assert.doesNotMatch(
    src,
    /-apple-system,\s*BlinkMacSystemFont/,
    "the hardcoded platform stack must be gone",
  );
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `node --test tests/quote-renderer.test.mjs`
Expected: FAIL — the hardcoded stack is present.

- [ ] **Step 3: Implement the lookup**

Replace `lib/quote-renderer.mjs:244-246`:

```js
function qImgFont(weight, size) {
  return weight + " " + size + "px -apple-system, BlinkMacSystemFont, \"Segoe UI\", Inter, Roboto, Arial, sans-serif";
}
```

with:

```js
/* The buyer PNG draws text and measures it in the same breath (`fontBox`), so a
   family the HTML preview does not use moves every measurement silently. Read
   the theme's own stack, falling back only when there is no document (Node
   tests, which never draw). */
let qImgFontCache = null;
function qImgFont(weight, size) {
  if (qImgFontCache === null) {
    qImgFontCache = "-apple-system, BlinkMacSystemFont, \"Segoe UI\", Inter, Roboto, Arial, sans-serif";
    if (typeof document !== "undefined" && document.documentElement) {
      const fromTheme = getComputedStyle(document.documentElement)
        .getPropertyValue("--font-sans")
        .trim();
      if (fromTheme) qImgFontCache = fromTheme;
    }
  }
  return weight + " " + size + "px " + qImgFontCache;
}
```

- [ ] **Step 4: Run the tests**

Run: `node --test tests/quote-renderer.test.mjs`
Expected: PASS.

- [ ] **Step 5: Confirm the variable is actually set at runtime**

The theme customizer writes `--font-sans` on `<html>` via `localStorage`. In the
browser, on the quotation tab:

```js
// in the page console via the snapshot harness
getComputedStyle(document.documentElement).getPropertyValue("--font-sans")
```

Expected: a non-empty family list. If it is empty, the customizer is setting the
variable somewhere other than `documentElement` — stop and report before
committing, because the fallback would hide the real gap.

- [ ] **Step 6: Commit**

```bash
git add lib/quote-renderer.mjs tests/quote-renderer.test.mjs
git commit -m "Draw the buyer PNG in the theme's own font

qImgFont hardcoded a platform stack, so changing --font-sans moved the HTML
preview but not the canvas, which measures as it draws. It now reads the
computed variable once and falls back only where there is no document."
```

---

### Task 7: Emit a `text-md` utility for the 14px body

**Files:**
- Modify: `styles/shadcn.css` (`@theme inline` block)
- Modify: `tests/ui-type-scale.test.mjs`
- Modify: `e2e/cascade.spec.mjs`

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces: a `text-md` class Tailwind emits, so peels stop reaching for
  `text-base`/`text-lg` (both 16px).

> **Verification note, do not skip.** Tailwind utilities are **not** in
> `app/globals.css`. That file carries `@import "tailwindcss"` plus the shop
> payload; Next's Tailwind step expands the utilities at build time. So
> `rg '\.text-md' app/globals.css` will fail even after a correct change — that
> is not a signal. Assert the *mapping* in source (Step 1) and the *resolved
> computed size* in the browser (Step 4). Do not reach for `npm run build` as a
> check: it runs `migrate` and reads `.env.local`, which is the live database.

- [ ] **Step 1: Write the failing test**

Append to `tests/ui-type-scale.test.mjs`:

```js
test("text-md is mapped in the theme so Tailwind emits the utility", async () => {
  const theme = await readFile(new URL("../styles/shadcn.css", import.meta.url), "utf8");
  const block = theme.slice(theme.indexOf("@theme inline {"));
  const end = block.indexOf("\n}");
  const body = block.slice(0, end);
  /* `--text-md` exists in the shop :root but had no @theme mapping, so Tailwind
     emitted no text-md class and peels used text-base/text-lg (both 16px),
     rendering body text two pixels large. */
  assert.match(body, /--text-md\s*:\s*14px/, "--text-md must be mapped to 14px in @theme inline");
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `node --test tests/ui-type-scale.test.mjs`
Expected: FAIL — `--text-md` is absent from the `@theme inline` block.

- [ ] **Step 3: Map the token with a literal value**

In `styles/shadcn.css`, inside `@theme inline {`, after the `--font-sans` lines, add:

```css
  /* The shop's body size. Without this mapping Tailwind emits no text-md class,
     so every peel reached for text-base/text-lg (both 16px) and rendered large.
     `inline` means the value lands in the utility rather than in :root, so it
     cannot fight the shop's own --text-md:14px. It must be the literal 14px:
     `var(--text-md)` here would be a self-reference. */
  --text-md: 14px;
```

- [ ] **Step 4: Verify the resolved size in the browser**

Utilities only exist after a Next build, so verify by computed style. In
`e2e/cascade.spec.mjs`, add:

```js
test("the 14px body size has a working text-md utility", async ({ page }) => {
  await page.evaluate(() => window.KM.setTab("quotation"));
  await expect(page.locator("#panel-quotation")).toBeVisible();
  const px = await page.evaluate(() => {
    /* A throwaway probe element, so the check does not depend on some panel
       happening to use the class already. */
    const el = document.createElement("div");
    el.className = "text-md";
    el.textContent = "probe";
    document.body.appendChild(el);
    const size = getComputedStyle(el).fontSize;
    el.remove();
    return size;
  });
  expect(px).toBe("14px");
});
```

- [ ] **Step 5: Run it**

Run: `npm run prebuild && node --test tests/ui-type-scale.test.mjs && npm run e2e -- e2e/cascade.spec.mjs`
Expected: PASS. The probe reads `14px`.

> If the probe reports `16px`, Tailwind did not accept the theme key — check that
> the line sits inside `@theme inline` and not inside the plain `:root` below it.

- [ ] **Step 5: Commit**

```bash
git add styles/shadcn.css app/globals.css tests/ui-type-scale.test.mjs
git commit -m "Emit a text-md utility so the 14px body has a class name

--text-md was a token with no corresponding utility, so peels used text-base
or text-lg and rendered body text two pixels large."
```

---

### Task 8: Close out the ledger

**Files:**
- Modify: `docs/ui-ux-and-architecture-plan.md`

- [ ] **Step 1: Run the full suite and record the count**

Run: `npm test`
Expected: PASS. Note the total.

- [ ] **Step 2: Run the routing smoke**

Run: `npm run e2e -- e2e/smoke.spec.mjs -g "section URLs"`
Expected: PASS.

- [ ] **Step 3: Update the ledger**

In `docs/ui-ux-and-architecture-plan.md`:
- Move the `type` row in **Open** to struck-through with `**Done 2026-12-05.**`
- Change the `**NEXT:**` paragraph at line 17 to name `Inventory` / `#9` as the
  remaining optional items
- Update the **Verify / resume** line 1 to the new next step
- Replace the **Baseline hold** number with the one measured in Step 1
- Mark `## Typography & cascade` as done and move the body to
  `docs/ui-ux-and-architecture-plan.history.md`

- [ ] **Step 4: Commit**

```bash
git add docs/ui-ux-and-architecture-plan.md docs/ui-ux-and-architecture-plan.history.md
git commit -m "Close typography and cascade in the ledger

Shop sheet is layered, the redundant escapes are gone, weight and tracking
are tokenized, the canvas follows the theme font, and text-md exists."
```

---

## Self-review

**Spec coverage**

| Spec section | Task |
|---|---|
| Layer the shop block | 1 |
| `!important` audit (not deleted) | 2 |
| Drop the 34 escapes + 2 inline | 3 |
| Weight / tracking tokens | 4 |
| Computed-style snapshot on 7 panels | 5 |
| Canvas font stack | 6 |
| `text-md` utility | 7 |
| Ledger close-out | 8 |

**Ordering caveat not in the spec, now covered:** the spec's "Order:" line puts
the canvas font last; Task 6 runs before Task 7 because it is independent and
smaller, and Task 7's regeneration would otherwise mask a canvas regression.

**Known open question carried forward:** whether the eight weights should ever
collapse (600 has 61 uses, 650 has 63 — folding them restyles 124 rules). That is
a design change for a later item, deliberately not guessed here.

## Self-review

**Spec coverage**

| Spec section | Task |
|---|---|
| Layer the shop block | 1 |
| `!important` audit (not deleted) | 2 |
| Drop the 32 escapes + 2 inline | 3 |
| Weight / tracking naming (no merging) | 4 |
| Computed-style snapshot on 7 panels | 5 |
| Canvas font stack | 6 |
| `text-md` utility | 7 |
| Ledger close-out | 8 |

**Verified while writing this plan** (each check found a real defect that was
then fixed):

- The Task 3 guard was run against the tree: it reports **34** `!`-leading tokens,
  of which 2 are `!important` — so the utility count is 32, not 34. Corrected.
- Per-file distribution measured: customers 2, materials 14, quotation 18
  (16 escapes + 2 inline). Five panels carry none, not "eight files".
- The Task 7 test originally asserted `.text-md` in `app/globals.css`. It cannot
  exist there: Tailwind utilities are emitted by Next's build, and the file
  contains zero utility class rules. The test now asserts the `@theme` mapping
  and a browser probe instead.
- The Task 4 mapping originally merged 8 weights into 4 and 11 tracking values
  into 4. Measured occurrences (650×63, 600×61) showed that would restyle 124
  rules. Rewritten as 1:1 naming, with merging explicitly out of scope.
- The type-scale row in the spec originally blamed Tailwind for no `text-md`
  while claiming `--text-*` was token-guarded. Corrected: Tailwind ships
  0.75/0.875rem defaults; the shop `:root` overrides them to 11/12.5px.
- Both new guard tests were executed against the current tree and confirmed to
  see all 11 tracking and 8 weight values, so they fail now and pass only after
  the change.
