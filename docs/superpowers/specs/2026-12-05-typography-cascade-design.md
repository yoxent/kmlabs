# Typography & cascade

Date: 2026-12-05  
Status: proposed  
Ledger: `docs/ui-ux-and-architecture-plan.md` (open item `type`)  
Plan: `docs/superpowers/plans/2026-12-05-typography-cascade.md`

## Problem

The shop's stylesheet is injected **unlayered** into the Tailwind v4 sheet via the
`/* %%APP_CSS%% */` marker in `styles/shadcn.css:7`. Unlayered rules beat every
layered rule regardless of specificity, so wherever the shop sheet targets an
element a React peel also styles, the shop sheet wins and the peel is left with
`!` (important) escapes or nothing.

The symptom is 34 `!`-leading tokens in `components/shop` (32 escaped utilities
across three panels, plus 2 inline `!important` strings). The cause is the
cascade, not the peels. Weight and tracking are also untokenized (8 weights, 11
letter-spacing values), and the buyer PNG opts out of `--font-sans` by hardcoding
a system stack.

**Correction to the ledger.** `docs/ui-ux-and-architecture-plan.md` says "44 `!`
occurrences". That is a raw character count that includes `!==` and `!=`. The real
escaped-utility count is **32 + 2 inline = 34**, and it is concentrated in three
files, not all seven panels.

## Measured state (2026-12-05, not recalled)

| Fact | Value | How |
|---|---|---|
| Shop CSS payload | 162,718 chars, 1,150 top-level rules | `webapp/index.html` `<style>` slice |
| Injected at | `styles/shadcn.css:7`, unlayered, **before** `@theme inline` (162,841) and `@layer base` (167,387) | generated `app/globals.css` offsets |
| `!important` in shop CSS | **34**, of which **13** in `@media print` (8 selectors) | brace-matched scan |
| Escaped utility tokens | **32 occurrences / 17 distinct** in 3 files (customers 2, materials 14, quotation 16), plus 2 inline `!important` = 34 `!`-leading tokens total | string-literal token scan, run against the tree |
| Inline `!important` in TSX | 2, both `quotation-panel.tsx:354-355` | `rg important components/shop` |
| Weight values | 400, 500, 550, 600, 650, 680, 700, 750 | scan |
| Letter-spacing values | `0` + `.01 .02 .04 .05 .06 .07 .08 .09em`, `-.01em`, `-.02em` | scan |
| Raw screen `font-size` px | only `36 / 30 / 24` (allowed by `tests/ui-type-scale.test.mjs`) | print-stripped scan |
| Custom-property collision with shell | **7 props, all identical values** — `--radius-sm/md/lg/xl/2xl/3xl/4xl` declared in both shop `:root` and shell `@theme`; 39 shop-only props (`--ink`, `--line`, `--text-*`, shadows …) | parsed both blocks, diffed values |
| `:root` blocks in shop CSS | 2, both at nesting depth 0 (line 2, line 1556) | depth-tracked scan |
| **Where the 11px / 12.5px scale actually comes from** | Tailwind's own defaults are `--text-xs: 0.75rem` (12px) / `--text-sm: 0.875rem` (14px). The shop `:root` values **override** them. Unlayered `:root` beats layered `@theme`, and stays beating it after the wrap. | diffed `node_modules/tailwindcss/theme.css:347-355` against the shop `:root` |
| Tailwind utilities in `app/globals.css` | **none** — the file carries `@import "tailwindcss"`; Next expands utilities at build time | `rg '\.text-'` finds zero class rules |
| `@media print` blocks in shop CSS | 1; the other print styles live in CSS-in-JS | scan |
| Duplicate `@keyframes` names vs shell | none | name diff |
| `text-md` utility | **not emitted** — `--text-md:14px` exists in the shop `:root` but has no `@theme` mapping, and the shop `:root` is not a Tailwind theme source | token present in `:root`, no `--text-md` in any `@theme` block |
| Canvas font | `lib/quote-renderer.mjs:245` hardcodes `-apple-system … Inter, Roboto, Arial` | read |
| `--font-sans` at runtime | written on `<html>` by `lib/appearance.mjs` from the theme customizer, so the canvas can read it | `tests/appearance.test.mjs:69` asserts the property |

The ledger's "44 `!`" is a raw character count that includes `!==`/`!=`. The real
total is **34** — 32 escaped utilities plus 2 inline `!important` declarations —
and it coincides with the shop sheet's 34 `!important` count only by accident; the
two sets are unrelated.

## Decision

Four ordered changes, in this order, each independently verifiable:

1. **Layer the shop block** in `@layer components`.
2. **Audit** the 34 `!important` declarations — read-only, nothing deleted.
3. **Drop the freed `!` escapes** in `components/shop` (32 utility escapes + 2 inline).
4. **Name every weight and tracking value** as a token, one to one.
5. **Snapshot all seven panels** by computed style before trusting the result.
6. **Point the canvas at `--font-sans`.**
7. **Map `text-md`** so the 14px body has a class name.

Order is load-bearing: drops in step 3 are only safe once step 1 makes utilities
win. Tokenizing before layering would add tokens whose utility could still lose.

**Tokenizing is naming, not merging.** Each raw weight and tracking value gets a
token with its own number, so that step moves no pixels and a regression there is
provably a typo. Collapsing the eight weights into four steps (600 and 650 alone
account for 124 rules) is a visual design change and belongs in a separate item
with its own review.

### Why `@layer components` and not `@layer base`

Tailwind v4 declares `@layer theme, base, components, utilities` (index.css:1).
The shop sheet is component CSS: it should beat `base` (preflight / element
defaults) and lose to `utilities` (the per-element `text-xs`, `px-0`, `h-7` a
peel reaches for). `components` is exactly that slot. Putting it in `base` would
make it lose to shadcn component CSS; leaving it unlayered is today's bug.

### The `!important` inversion is the real trap

Per CSS Cascade 5, **important declarations inside a layer beat important
declarations outside every layer** — the priority order for `!important` is the
*reverse* of normal declarations. So after step 1:

- **13 print `!important`** keep working, and get *stronger*, not weaker. They no
  longer need to be inside `@media print` to win, but they must stay there for
  print-only *application*, which is a different thing from cascade priority.
  No print rule should be deleted in this item.
- **21 screen `!important`** also get stronger. They must be audited individually,
  because a rule that was only winning by `!important` at the same specificity as
  an unlayered sibling may now silently beat a utility it should have lost to.

This means step 3 is **not** a mechanical delete of 34 sites. It is: drop the 32
escaped *utility* tokens (those are the peel asking to win, which is now correct),
then remove the 2 inline `!important` strings, which now win without the flag
because they are injected above the layer.

### Scope boundary: the shop sheet is shared

`webapp/index.html`'s `<style>` block serves **both** the vanilla shop surface
(still live behind `data-*-react` flags for some tabs, plus `#qPreview`, modals,
print) and the React peels. Layering it is a **global visual change**: any place
the sheet silently beat a shadcn/Tailwind class shifts at once. The measurement
below is therefore mandatory, not advisory.

Two specific known consequences to verify, not assume:

- **`.field label` at 12.5px/500 does not affect the React peels at all.** Measured
  2026-12-05: no peel renders a `.field` wrapper — they use `fieldClass` /
  `fieldLabelClass` utility strings (`calculator-panel.tsx:71`,
  `quotation-panel.tsx:222`). `.field` occurs only in the **vanilla** markup
  (23+ sites, e.g. `webapp/index.html:2752`). So this risk is confined to vanilla
  surfaces that are still reachable: the order form, modals, `#qPreview`, print.
  Verify there, not in a React panel. The dense overrides `.prod-extras .field
  label` and `.litem .field label` both set `--text-xs` deliberately and must keep
  winning.
- **Most vanilla surfaces are hidden, which narrows the blast radius.** Every
  panel ships a `#…VanillaSurface` that is `display:none` once its React peel
  mounts (`webapp/index.html:660-666`). What remains live and styled by the sheet
  is the order form, the confirm/order/colour modals, `#qPreview`, and print — so
  that is where the computed-style diff actually has to look.
- **`th, td` padding** is zeroed globally by the shop sheet. Peels already
  locally re-override it. Layering makes those local overrides unnecessary but
  harmless; do not delete them in this item (they are not `!` escapes).
- **The type scale itself does not move.** Tailwind ships `--text-xs: 0.75rem`
  (12px) and `--text-sm: 0.875rem` (14px); the shop `:root` overrides both to
  11px / 12.5px, and it keeps winning after the wrap because a layered `:root`
  still outranks a layered `@theme`. Assert the **custom properties** on
  `documentElement`, not a panel heading: measured on the pre-change build, the
  React peels' headings resolve to 16px/600 from their own `cardHeadClass`, and
  only the vanilla `.card-h h2` carries 12.5px.

## In

- `@layer components` wrapper around the whole injected payload, emitted by
  `scripts/prebuild.mjs` (so `webapp/index.html` keeps its single `<style>` block
  and stays the source of truth).
- A **read-only audit** of the 34 `!important` declarations, recorded before any
  escape is removed.
- Dropping the 32 escaped utility tokens and the 2 inline `!important` strings.
- `--weight-*` and `--tracking-*` tokens (one per existing value) with a guard test.
- A `text-md` utility (via a literal `@theme` mapping), so the shop's 14px body
  has a class name.
- `qImgFont` resolving the computed `--font-sans`.
- A computed-style snapshot harness (Playwright) covering all seven panels, run
  before and after, so the diff is measured.

## Out

- Deleting any of the 34 `!important` declarations (audited, not deleted).
- **Merging** the eight weights or eleven tracking values into a smaller set.
  Naming and merging are separate changes; merging 600/650 touches 124 rules and
  is a design decision, not a refactor.
- Reworking `.field label` sizes or `th, td` padding behaviour.
- Changing the type *scale* (11 / 12.5 / 14 / 16 / 20 stays).
- Canvas theming to CSS variables beyond the family (colours stay fixed hex).
- Inventory; bundling; the `#9` bundle.
- Touching the theme customizer's device-local font preference.

## Risks

| Risk | Mitigation |
|---|---|
| Layering shifts many panels at once | Snapshot computed styles for all 7 panels before/after; diff must be explainable rule-by-rule |
| Print output regresses | Compare print `!important` selectors and a PDF render before/after |
| `@keyframes` inside a layer behave differently in Safari | Keyframe names are unique; verify the two names still animate in the snapshot run |
| Wrapping breaks the `:root` custom-property definitions | Shop `:root` at depth 0 inside the wrapper still sets properties on `html`; verify computed `--ink` etc. are unchanged. **Note:** the 7 shared `--radius-*` props are already duplicated with identical values, so layering changes nothing there — but confirm on a card corner |
| The type scale drifts to Tailwind's larger defaults | Task 1 Step 6 asserts the shop `--text-xs:11px` / `--text-sm:12.5px` are inside the wrapper and a heading resolves to `12.5px` |
| Dropping an escape that was load-bearing | One commit per file; computed check after each |
| `text-md` rejected by Tailwind | The `@theme` value must be the literal `14px`; `var(--text-md)` there is a self-reference. Verified by a throwaway probe element reading `14px` |

## Verify

- `npm test` — baseline hold **914**; new guard tests add to it (re-derive, don't trust the number).
- `npm run e2e -- e2e/cascade.spec.mjs` — the new snapshot harness.
- `npm run e2e -- e2e/smoke.spec.mjs -g "section URLs"` — routing unaffected.
- Manual: print preview of a quote before/after; computed `font-size` on a `.field label` inside and outside a `.field`.

**Do not** use `npm run build` as a verification step: it runs `migrate`, which
reads `.env.local` and writes the live database.

### Audit result (2026-12-05)

Measured on commit after Task 1 (`@layer components` wrap): **34** `!important`
in the shop `<style>` slice (**21** screen, **13** inside the single `@media print`
block). `node --test tests/prebuild-layer.test.mjs` — 3/3 pass.

All **21** screen `!important` are **surface-hiding lifecycle flags**, not styling
escapes. Step 2's selector scan emitted 21 lines (last 70 chars); full selectors in
`webapp/index.html` match exactly:

- `html[data-shop-shell="1"]` — `#tabbarShell`, `header.topbar`
- `html[data-*-react="1"]` — `#customersVanillaSurface` … `#quotationVanillaSurface`
  (seven peeled tabs)
- `html[data-quotation-react="1"]` — vanilla preview settings, `.note`, vanilla toolbar
- `body[data-tab="…"] .sticky-result` — six tab hiders (products, materials,
  quotation, customers, production, calendar)
- `#confirmTypeWrap[hidden]` and `#confirmAlt[hidden],#confirmCancel[hidden],#confirmOk[hidden]`
- `@media (max-width:1020px)` — `.sticky-result{display:flex !important}`

No line fell outside those shapes. The phone flex rule and the six tab `display:none`
rules are both `!important` and both live in `@layer components`; same layer ⇒
specificity decides: `body[data-tab="…"] .sticky-result` (0,2,1) still beats
`.sticky-result` (0,1,0), as before layering.

The **13** print `!important` are layout suppression inside `@media print` and stay.

Only the **32** escaped utility tokens in TSX (Task 3) are removed, plus the 2
inline `!important` strings in `quotation-panel.tsx` — the peel asking to win,
which layering now grants honestly.

`npm run e2e -- e2e/layout.spec.mjs` (PGlite :3998, seed `test-data/shop-copy.json`):
**2 passed, 2 failed**. The failures are Customers summary card alignment (`the four
cards share one text origin`, `the digit is centred on its circle`).

**Those two failures predate the layering change.** Proven by control run: the
layering wrapper was removed from `app/globals.css` in place (leaving every other
byte identical), the same two tests failed with the same two assertions, and the
wrapper was restored. So they are an existing Customers-panel issue, not a cascade
regression, and this item does not own them. Products sticky visibility at 1280px is
covered by Task 5's snapshot run.
