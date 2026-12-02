# UI/UX and architecture plan

Date: 2026-11-29. Re-measured: 2026-12-02 at `f3e9b4c`; step 3 landed
`f5b4ec3` (sizes/anchors below re-checked there).
Status: **Phase 0–1 and Phase 2 steps 1–3 + 5 done; step 4 done; decision 3 = unbundled; decision 5 stage A done; next step 6 → 7, C after step 7**

> This file exists so a later session can pick this work up after drifting — a
> live-server fix, a feature request, a week away. Read *Where we are* and
> *Decisions needed* first; everything below them is detail you can reread only
> when the relevant phase starts.
>
> Decisions 1–5 are taken (3 = native ES modules, no esbuild; 4 = domain after
> step 5; 5 = section URLs **A → C**). Phase 2 steps 1–3 and **5** are done.
> Step 4 is **done**: `lib/domain-schedule.mjs`, `lib/domain-rate-slots.mjs`,
> `lib/domain-production-prints.mjs`, `lib/domain-quote-lines.mjs`,
> `lib/domain-colorways.mjs`, `lib/domain-products.mjs`,
> `lib/domain-status.mjs`, and `lib/domain-line-fields.mjs` (served from
> `public/`). Next: step 6 (`sync/`) → 7 (views + rate-slot UI) → C. Spec:
> `docs/superpowers/specs/2026-12-02-domain-extraction-design.md`.

---

## Where we are

The visible defects from the assessment are fixed. The shop then kept shipping
features inside the same single file. On 2026-12-02 the monolith was measured
again, against `f3e9b4c`, to see whether the nine steps still described it.
They do. The order does not change. What changed is the baseline, one false
"large function," and a client slice the original steps did not name: rate slots.

### Remaining gaps

These are the open items. The history under them is only context.

1. ~~**Phase 1.**~~ **Done 2026-12-02.** Type tokens, print theme inheritance,
   vocabulary doc (`docs/ui-component-vocabulary.md`), Calculator proof pass.
2. ~~**Phase 2 step 2.**~~ **Done 2026-12-02.** `scripts/prebuild.mjs` copies
   `lib/shop-model.mjs` and `lib/dom.mjs` to `public/`, regenerates named
   `import` lines at `/* %%MODULE_IMPORTS%% */`, and serves the client as
   `type="module"`. **Decision 3 is closed: unbundled.**
3. ~~**Phase 2 step 3.**~~ **Done 2026-12-02.** `lib/presentation-state.mjs`
   owns `createUi`, sort/filter helpers, `productViewSignature`, and the
   order/pay/delivery status label lists; prebuild copies it to `public/`
   (shop-model import content-hashed) and imports it into `kmlabs.js`. Plan:
   `docs/superpowers/plans/2026-12-02-phase2-step3-presentation-state.md`.
4. ~~**Decision 4 / Phase 2 step 5.**~~ Decision 4 closed; **step 5 done
   2026-12-02.** Step 4 **done 2026-12-02**: schedule, rate-slots, production
   prints, quote-line identity, colourways (`lib/domain-colorways.mjs`),
   products (`lib/domain-products.mjs`), status (`lib/domain-status.mjs`), and
   quote line fields (`lib/domain-line-fields.mjs` — qty, the three discount
   fields, print text per part, line note) all landed. Nothing is left in the
   client that only mutates `state`.
5. **Rate-slot dialogs / bars still in the client.** Dirty/open/restore state
   is in `lib/domain-rate-slots.mjs`. Rename/delete/view dialogs and
   `syncRateBar` stay in `webapp/index.html` until step 7 finishes the file
   move (one rate-slots UI file, not split across tabs).
6. ~~**UI verification hand-only.**~~ **Improved 2026-12-02.** Playwright
   boots every shop section path and walks `setTab` across all seven.
   Quotation/customers interaction smokes remain; broader flows still sparse.
7. ~~**Section URLs stage A.**~~ **Done 2026-12-02.** `setTab` ↔ `history`; Next
   serves `/{section}` (`/products`, `/customers`, `/quotation`, …) with the same
   shop markup. `/` redirects to `/products`. **C** (real App Router per view) still
   waits on Phase 2 step 7.
8. ~~**`syncFlushOnUnload` missing `baseRevision`.**~~ **Fixed 2026-12-02.**
   Unload flush posts the same `baseRevision` claim as `sendState`. Durable dirty
   flag remains the safety net.

### Current picture

Morning re-measure 2026-12-02 at `f3e9b4c` (structural table below). Same-day
landings after that: Phase 1 + `dom` (`856c966`), step 2 unbundled modules
(`3d19e15`), Stage A section URLs (`f2935a7`), step 3 presentation-state
(`f5b4ec3`). Sizes below are **at `f5b4ec3`** unless noted. After step 4
tranches (through line fields): `npm test` **731** on verify (was **726**
with the guard, **713** after status; **705** after products; **698** before
products; **687** before colourways). Then **737** after the completed-order
lock (sent + paid + delivered is read-only again, statuses and milestone dates
included) and the Customers date tie-break fix — that is the baseline to hold.

| | 2026-11-29 | After step 3 (`f5b4ec3`) |
|---|---|---|
| `webapp/index.html` | 17,184 lines | **19,089** (CSS 2,680 / markup 1,039 / script 15,362) |
| Two-space `function` declarations | 588 | **632**, plus 13 `async function` |
| `lib/shop-model.mjs` exports | 153 | **195** (4,425 lines) |
| `lib/presentation-state.mjs` | — | **14** exports (140 lines); imports `shop-model` |
| Served JS (entry + public modules) | 767 KB / 191 KB gz (inlined era) | **`kmlabs.js` 689 KB / ~171 KB gz**; with `shop-model` + `dom` + `section-path` + `presentation-state` **~884 KB / ~227 KB gz** |
| Tests | 446 | **660** |

`lib/shop-model.mjs` is still a portable ES module: no `import`, no `import.meta`,
no `process`, no `require`. **`presentation-state.mjs` does import
`shop-model`** (prebuild rewrites the public copy to `./shop-model.mjs?v=`).
**`scripts/prebuild.mjs`** copies `shop-model`, `dom`, `section-path`, and
`presentation-state` into `public/` and wires `public/kmlabs.js` with static
named imports (hashed `?v=` URLs in `app/generated/markup.ts`). The shop
rules — rate slots, markup on cost, the electricity split — live in
`shop-model`. Presentation sort/filter and the product anti-flicker signature
live in `presentation-state`. The client is the shell around both.

The second shop round (preset guard, labor default, Products count, deleted
product cost) is committed as `c92140c`. After it, the shop work through
`f3e9b4c` is rate slots, markup on cost, the manufacturing cost breakdown,
the electricity split, status milestone dates, per colour-set production
dates, and the Customers monthly totals by DP paid (month control is a
dropdown, not ‹ › — `17eba1a`).

### What the first assessment produced

Assessed on 2026-11-29 against `7b4ed56`. Phase 0 landed the same day. The
first Texts round and the dev-loop watcher are `db680e6`, `7bda04e`, and
`a590d11`.

- a design and architecture review (findings below, all measured)
- a recommended direction: **incremental**, not a rewrite
- a nine-step extraction plan
- **Phase 0 implemented and verified**

**Shop-requested UI that landed with Phase 0.** Colour palettes are listed
alphabetically by name everywhere they appear, and each swatch shows its name
beside the dot. The saved-quote list reads newest-first. The Products tab has
a shop-wide **Texts** library (`state.texts`): a dropdown on every part flagged
Print text, with *Custom text* for anything not listed. The line holds a copy
of the words, never a pointer.

**The second round, committed as `c92140c`.** All four in `webapp/index.html`:

1. **Removing a preset text asks first.** The `×` goes through `openConfirm`.
   Emptying a preset row's box still removes the row without asking. The dialog
   re-reads the preset with `findTextPresetById` before asking. A test in
   `tests/ui-sorting-and-texts.test.mjs` fails if the removal returns to the
   click path.
2. **A new product starts with labor.** `DEFAULT_NEW_PRODUCT_LABOR` is ₱20
   (line 4018 at `f5b4ec3`). Duplicating a product with no labor fills the
   same value. The field carries `needs-attention` / `aria-invalid` and
   follows typing in place.
3. **The Products tab carries a count chip**, from the same
   `tabNoticeCount` / `tabNoticeLabel` pair as Customers. The count is
   `zeroLaborProductCount`, and the label says "no labor cost".
4. **A deleted product is costed from the words it was quoted with.**
   `quoteLineCost` reads grams and minutes out of the production text
   (`parseMaterialText`) and costs material plus machine time only. That figure
   is a floor (`recovered` in `quoteProfitSummary`). At ₱0.60/g and a ₱12.30/h
   printer, `Case PLA 100g · 60min` costs **₱72.30** per piece. Spec:
   `docs/superpowers/specs/2026-11-28-quote-cost-snapshot-design.md`.

**Two bugs fixed with that work.** `.swatch` styling leaked into the Add-color
dialog; it is scoped to `.color-panel`. The in-memory database used to reset on
recompile because `lib/db.ts` cached PGlite in a module variable; it is cached
on `globalThis`.

**Tooling.** A running `pg:dev` mirrors the working tree into `.pglite-dev`
(`scripts/source-watch.mjs`). It skips `.env.local` and never deletes. `npm run
pg:sync` remains for a cold start, a deleted file, and a filesystem without
recursive `watch`. Copying alone is not enough: `buildApp()` regenerates the
CSS, JS, and markup, because the tree's generated files can be older than
`webapp/index.html`.

**A number in this file is a measurement with a date on it.** The test count
has been wrong twice already — 412 in the assessment, 427 before the Texts
work, 446 after that round, 631 on 2026-12-02. Re-derive it.

### The three findings that justify doing anything

1. **Dark mode fails WCAG on the suggested selling price.** Measured 2.62:1
   against a required 4.5:1. `.prod-meta .price` used `--accent-ink`, which
   aliased `--primary`. **FIXED in Phase 0.** `--accent-ink` is a literal oklch
   pair (light 5.90:1, dark 8.77:1). The rule is still at line 544.
2. **Two of seven sections were unreachable on a phone.** At 390px the tab bar
   was 360px wide with 443px of content, and the scrollbar is hidden.
   **FIXED in Phase 0** — four tabs on the rail, the rest behind a More menu.
   The fold is `TAB_FOLD_QUERY` at line 6582. The shell is `#tabbarShell` at
   line 2853 (`f5b4ec3`).
3. **Every UI change is untested by construction.** Still true after step 3.
   All **660** tests are `node:test` with no DOM. UI-adjacent tests assert on
   source text (`tests/ui-sorting-and-texts.test.mjs` and others);
   `tests/presentation-state.test.mjs` covers the anti-flicker signature
   without a browser. A visual redesign or a structural move still cannot be
   verified except by hand.

### The finding that makes the plan cheap

`lib/shop-model.mjs` is **already a portable ES module**, now with 195 exports.
Phase 2 step 2 serves it from `public/shop-model.mjs` with `export` intact.
Costing, pricing, rate slots, production scheduling, and the merge rules are
already centralized and covered by tests. Step 3 added
`lib/presentation-state.mjs` for `ui` defaults, sort/filter helpers, and
`productViewSignature` — also served from `public/`, unit-tested without a
DOM.

That inverts the assumption in the Notion *Architecture Principles* page: the
UI does **not** own those rules, and a `CostingService` is not needed. What is
thick is the presentation layer. The 2026-12-02 growth supports that reading:
the new rules went into the model module; step 3 peeled the first
presentation slice out of the client; the rest of the client growth is still
views, drafts, and dialogs.

---

## Decisions needed before any code

Decisions 1–5 are closed. Decision 3 chose unbundled modules, so step 9
stays optional. Decision 4 = domain extraction **yes after step 5**. Decision 5
sets the section-URL track (A → C). Phase 1 and Phase 2 steps 1–3 and **5**
are done; next extraction step is **4**.

| # | Question | Options | Notes |
|---|---|---|---|
| 1 | Mobile navigation on ≤640px | **(a)** scrolling bar with a visible affordance. **(b)** four primary tabs + a labelled More menu. | **DECIDED 2026-11-29: (b).** Implemented in Phase 0. |
| 2 | Does Phase 0 ship alone, before any refactor? | yes / no | **SETTLED: yes.** It shipped on 2026-11-29. The shop features after it did not wait for the refactor. |
| 3 | Native ES modules unbundled, or add esbuild? | **(a)** unbundled (no dependency). **(b)** esbuild (one dev dep, dead-code elimination). | **DECIDED 2026-12-02: (a).** Serve `shop-model.mjs` / `dom.mjs` as static modules; no bundler until request count hurts. **Step 2 (2026-12-02)** implemented that split; `kmlabs.js` is the app shell plus imports. |
| 4 | Is the domain extraction (step 4) in scope at all? | yes / defer | **DECIDED 2026-12-02: yes after step 5.** Shop rules already live in `shop-model.mjs`. Step 4 peels client functions that read/mutate injected `state`. It needs the single commit point (step 5) first so domain functions do not each call `save()` (~43 sites). |
| 5 | Section URLs + admin look/shell (OrbynAdmin as reference) | **(A)** History sync `setTab` ↔ path, then **(C)** real App Router after views split. **(B)** hash routes. Straight **(C)** now. | **DECIDED 2026-12-02: A → C.** Skip B. Do not rebase onto OrbynAdmin. Detail below. |

---

## Findings

All numbers below were measured. Each later pass says which method it used.
Line numbers drift; morning anchors were at `f3e9b4c`, refreshed at `f5b4ec3`.

### Measured defects

Defects 1 and 2 are fixed; see Phase 0. The font-size row is a live measurement,
not an open phase: **Phase 1 closed the design contract on 2026-12-02** (five-step
type tokens, print theme inheritance, vocabulary doc, Calculator proof).

| Finding | Evidence | Where |
|---|---|---|
| Dark-mode price text 2.62:1 | computed `color`/`backgroundColor`, converted to WCAG. **Fixed.** Token now at line 26 (light) and line 1539 (dark). | was `webapp/index.html:525` |
| Production + Calendar off-screen at 390px | `clientWidth` 360 vs `scrollWidth` 443. **Fixed.** | was `:619-625` |
| ~~Card headings are 300 / 321 / 579 chars~~ | **WITHDRAWN — false positive.** That was `textContent`. The `.sect-tip-box` is `aria-hidden="true"`. | `:2487-2493` pattern at the time |
| ~~Three `<h1>` elements~~ | **WITHDRAWN.** They are in `#store`, `#gate` and `#appRoot`, mutually exclusive screens. | markup |
| Customers loses date + all status columns on ≤520px | `display:none` rules. **Fixed** — a card per order on a phone. | was `:2254-2255` |
| 20 distinct font sizes, 96 declarations ≤11.5px | `font-size: Npx` in the `<style>` block, 2026-12-02. 274 declarations, 20 distinct values. Was 85 declarations ≤11.5px. | style block |

The twenty sizes are 9, 10, 10.5, 11, 11.5, 12, 12.5, 13, 13.5, 14, 14.5, 15,
16, 17, 18, 19, 20, 24, 30, 36.

**Measure the accessible name, not `textContent`.** Both withdrawn rows came
from measuring the DOM the wrong way. Before reporting an accessibility defect,
read the accessible name (`Accessibility.getFullAXTree`, or walk children
skipping `aria-hidden`).

### Structural measurements

The 2026-11-29 column is the previous table. The 2026-12-02 column is the
morning re-measure at `f3e9b4c` (before Phase 1 / steps 1–3 / Stage A that
same day). For the live floor after step 3, use *Current picture* at
`f5b4ec3`. Methods: the prebuild slice for line totals, a regex for the event
and id counts, and two-space `function` declarations for the function count.

| Measure | 2026-11-29 | 2026-12-02 |
|---|---|---|
| `webapp/index.html` | 17,184 — 2,483 CSS / 951 markup / 13,733 script | **19,202 — 2,658 / 1,038 / 15,490** |
| Functions at two-space indent | 588 | **647** (`^  function`). **13** more are `async function` |
| Call edges / crossing a section | 1,476 / 823 (56%) | See the recount below. The old pair is **not** replaced. |
| Direct mutual call pairs | 1 (`flushPush ↔ handleSyncFailure`) | **2.** The same pair, plus `closeProductPick ↔ setProductPickOpen` (lines 11514 and 11491). The second pair is the product picker opening one list and closing the other. |
| `addEventListener` / `innerHTML` writes | 196 / 49 | **217 / 54** |
| `getElementById` / id attributes in markup | 170 / 252 | **186 / 276** |
| Functions reading `state` / mutating it | 64 / 34 | **Not re-derived.** A coarser pass found 123 bodies mentioning `state` and 55 assigning through it. Different method; the 64 / 34 stand until someone repeats the original one. |
| Functions touching no DOM, no `state`, no `SYNC` | 324 | **Not re-derived.** The coarser pass found 382 bodies with none of a DOM call, `state`, or `SYNC`. |
| Highest fan-in | `esc` 73, `save` 39, `findRecord` 30, `toast` 30, `money` 25 | **`esc` 87, `save` 43, `toast` 37, `findRecord` 32, `money` 28.** Method below. |
| Largest functions, to the next two-space declaration | `wireQuote` 685, `drawQuoteCanvas` 449, `findMaterial` 368, `bootApp` 331 | **`wireQuote` 726, `drawQuoteCanvas` 457, `bootApp` 337, `renderProducts` 227, `orderWire` 216, `wireProduction` 212.** `findMaterial` is **6 lines**. The 368 was the distance to the next named function, and that span is the click handler after it. |
| Functions over 100 lines | 16 | **19**, counted to the next two-space declaration |
| Served payload | JS 767 KB / 191 KB gz · CSS 150 / 34 · markup 59 / 12 | **JS 877 KB / 223 KB gz · CSS 161 / 36 · markup 59 / 12.** Rounded from 898,057 / 228,859, 164,519 / 36,957, and 60,132 / 12,517 bytes. Computed in memory the way `prebuild` writes them. Nothing was written. |

**Fan-in method, 2026-12-02.** Each body runs from a two-space `function` to
the next one. A callee counts once per body. Comments and strings were
stripped. For `esc` the strip changed nothing (87 either way). For `save` the
unstripped count is 45 and the stripped count is 43. A bare `\besc\s*\(` over
the script is 436, which counts mentions inside markup strings. That number is
not fan-in.

The 87 `esc` callers are spread. The largest groups are quotation preview
(14), production (13), the calendar (9), chip dragging (7), and the rate-slot
dialogs (7). Product math has 1. The old sentence that the 73 calls sat in
product math does not describe the file. **`esc` now lives in `lib/dom.mjs`**
(Phase 2 step 1, 2026-12-02); fan-in is why it moved first.

**Call-graph recount, 2026-12-02. A new measurement, not a replacement.**
Unique caller→callee pairs after the string strip: **1,821**. Pairs whose
section banners differ: **1,031** (57%). The 2026-11-29 figure was 1,476 / 823
(56%), taken per function body with duplicates collapsed, and its section cut
was not reproduced. The ratio is the part that agrees. Use either row on its
own; do not subtract them.

**Why two mutual pairs still means the graph is easy to split.** Both pairs are
local: sync failure handling, and the product picker. Extraction is still a
problem of free variables (`state`, `qEls`, `ui`), not of cycles.

Anchors checked 2026-12-02 at `f3e9b4c`, then refreshed at `f5b4ec3`:
`.prod-meta .price` line 551, `TAB_FOLD_QUERY` line 6582, `#tabbarShell`
line 2853, `var TABS` line 3796, `DEFAULT_NEW_PRODUCT_LABOR` line 4018,
`syncFlushOnUnload` line 5358, `var ui = createUi()` line 8132, `wireQuote`
line 12937, `drawQuoteCanvas` line 12363, `bootApp` line 18749. (`esc` is in
`lib/dom.mjs`, not the HTML script.)

### Function classification (by what each one actually touches)

Taken 2026-11-29. **Not re-derived on 2026-12-02** — the later pass used a
coarser token check, and a different method is not a newer edition of this
table.

| Responsibility | Count | Char share |
|---|---|---|
| View — manipulates DOM | 124 | 36.8% |
| Pure logic (formatting, helpers) | 259 | 19.0% |
| View — builds markup string | 57 | 15.4% |
| Domain — reads/mutates `state` | 63 | 9.4% |
| View — markup + DOM | 20 | 12.5% |
| Infra — storage / sync / network | 40 | 5.4% |
| Presentation state (`ui`, sort, filters) | 9 | 0.8% |

### What the documentation gets wrong

Record corrections to the Notion pages when convenient:

- *Architecture Principles* assumes the UI implements costing. It does not.
  `compute()` is `return deriveRates(inp)`. No `CostingService` is needed.
  Rate slots and markup landed the same way: the rules are in `shop-model.mjs`.
- Its hex token palette (`#F7F9FC`, `#2563EB`…) would **regress** dark mode. The
  current oklch system derives every state with `color-mix`.
- Its `webapp/scripts/{products,materials,quotation,…}.js` split would create
  shallow forwarders. That is the shape to avoid. Rate slots in particular
  must not be split across the Products, Materials, and Calculator files.
- Its "extract CSS first" ordering misses that the visible problems are token
  *values* and navigation *structure*, not file organisation. Navigation is
  fixed. The token-scale **design contract** closed in **Phase 1 on 2026-12-02**
  (type tokens, print trim, vocabulary, Calculator proof); Phase 2 step 1
  (`lib/dom.mjs`) landed the same day.

---

## Plan

Nine steps, ordered by dependency. Each is independently shippable and
reversible. Steps 1–3 of Phase 2 are a day or two and carry almost no
regression risk; if the work stops after step 3, the codebase is already
meaningfully better. The 2026-12-02 re-measure did not change this order.

### Phase 0 — Defects (no architecture change)

**Status: DONE 2026-11-29.** Verified on `:3999` with DOM assertions. 412 tests
passed at the time. The suite is 631 now, and that later count is not a
re-verification of Phase 0.

1. ~~Give text its own accent token.~~ **Done.** `--accent-ink` no longer aliases
   `--primary`. Light `oklch(0.5 0.134 242.749)` (#0069a8, 5.90:1), dark
   `oklch(0.78 0.1 242.749)` (#7dbff2, 8.77:1). Also reset in the print block.
2. ~~Mobile navigation exposing all seven sections.~~ **Done — More menu.**
   `#tabbarShell` is the pill, `#tabbar` the scrolling rail. Above 640px all
   seven tabs show and More is hidden. At 390px the rail holds Quotation /
   Customers / Production / Calendar and More holds Products, Materials,
   Calculator.
3. ~~Move help text out of `<h2>`.~~ **CANCELLED — false positive.** Measure
   the accessible name, not `textContent`.
4. ~~Restore date and status on the Customers table at ≤520px.~~ **Done.**
   The table is a card per order on a phone. A status equal to the first value
   in its list is left out so payment and delivery are not buried under four
   identical Pending labels.

Also fixed while verifying: arrow-key navigation starts from the near end of
the rail when the open section is folded behind More.

### Phase 1 — Design contract

**Done 2026-12-02** (Tasks 1–3 in the phase-1 worktree).

5. ~~One type scale, five steps.~~ **Done.** `:root` carries `--text-xs` …
   `--text-xl`; declarations map to `var(--text-*)`. Display figures (hero /
   grand total) keep raw px by comment in the style block.
6. ~~One semantic colour set.~~ **Done.** Print inherits accent tokens instead
   of redeclaring the light theme block.
7. ~~Component vocabulary.~~ **Done.** `docs/ui-component-vocabulary.md`; one-screen
   proof on `#panel-calculator` (heading/card rules only).

### Phase 2 — Extraction

Order is by dependency. Do not reorder 1–3.

| # | Step | Risk | Why here |
|---|---|---|---|
| 1 | ~~`dom.js`~~ **`lib/dom.mjs` — done 2026-12-02.** `esc`, `money`, `nf`, `pct`, `minutes`, `stamp`, `roundTo` | Very low | Highest fan-in (`esc` 87), zero deps. Proves the workflow. |
| 2 | ~~Delete the `export`-stripping from `prebuild.mjs`; serve `shop-model.mjs` as a real module~~ **Done 2026-12-02.** Copies to `public/`; client is `type="module"` | Low | Removes the hack. The model already imports cleanly, and it now holds the rate-slot and markup rules (195 exports). |
| 3 | ~~`presentation-state.js`~~ **`lib/presentation-state.mjs` — done 2026-12-02.** `createUi`, sort/filter helpers, `productViewSignature`; order/pay/delivery status lists | Low | Read-only, no DOM. Makes the anti-flicker rule visible and testable. |
| 4 | `domain-*` — inject-state mutators (**done 2026-12-02**). `domain-schedule` + `domain-rate-slots` + `domain-production-prints` + `domain-quote-lines` + `domain-colorways` + `domain-products` + `domain-status` + `domain-line-fields` landed 2026-12-02; no client-only `state` mutator is left | Medium | Pattern: pure mutate → client `commit` + render. Spec/plan under `docs/superpowers/`. |
| 5 | ~~Single commit point~~ **`commit(mutate?)` — done 2026-12-02.** Replaced sync `save()`; same debounce / dirty / push path | Medium | Makes domain functions testable. Spec/plan: `docs/superpowers/specs/2026-12-02-single-commit-point-design.md`, `docs/superpowers/plans/2026-12-02-phase2-step5-single-commit-point.md`. |
| 6 | `sync/` — the section at line 4986, largely unchanged | Low | Already cohesive; just becomes a file. |
| 7 | `view/` per tab — one tab per commit, and **rate slots as their own file** | Medium | The bulk, but mechanical once 1–5 exist. |
| 8 | One quotation renderer — canvas draws from the HTML preview's layout description | **High** | `wireQuote` is 726 lines and `drawQuoteCanvas` is 457. Correctness work, not organisation. Needs parity tests. Do last. |
| 9 | Bundle, if needed | Low | Optional. Served JS is 223 KB gzipped. Only if the module count becomes a real cost. |

**Rate slots, inside step 7.** They are not a tab. They are the layer the
Quotation, Products, and Calculator tabs share: which slot is open, whether
the draft is dirty, and the rename / delete / view dialogs. The two banners
are line 5681 and line 17405 at `f5b4ec3`. The calculations they call (`rateSetInputs`,
`rateSetFingerprint`, `upsertRateSet`, and the rest) already live in
`shop-model.mjs` and should be imported, not moved again. The client functions
call `save` (6 of them in the first banner), so the file comes after step 5.
Do not split those functions across the three tab files.

**`esc` was the keystone.** It lives in `lib/dom.mjs` (step 1). Step 2 serves
`shop-model.mjs` and `dom.mjs` from `public/` without export stripping —
decision 3 closed as unbundled. Step 3 serves `presentation-state.mjs` the
same way. Decision 4 closed; step 5 done (`commit`). **Step 4 is done**
(schedule + rate-slots + production-prints + quote-lines + colourways +
products + status + line fields landed). Next is step 6.

### Not doing

Recorded so a future session does not relitigate them:

- a framework migration (React/Vue) — the domain layer is already sound; the risk
  is the untested UI, and a framework migration is the most expensive way to
  acquire tests
- per-tab script files as a first move (creates shallow forwarders, and would
  slice rate slots across three tabs)
- replacing oklch with flat hex
- splitting the formatting helpers into their own module beyond the `dom.js`
  list in step 1
- typing the whole client closure
- CRDTs or OT for edit conflicts (`docs/deferred-edit-conflicts.md` already
  rejects these with reasons)
- rebasing the shop onto [OrbynAdmin](https://github.com/masondevx/orbynadmin)
  (demo shell, mock data, no API) — look/shell reference only
- hash routes (**B**) when path URLs are the goal
- jumping straight to real App Router pages (**C**) while the UI is still one
  generated blob on `app/page.tsx` — see *Section URLs and shell*

### Section URLs and shell (A → C)

**Decided 2026-12-02.** Wanted eventually: bookmarkable section paths
(`/quotation`, `/customers`, …) and a denser admin look/shell. OrbynAdmin is a
**visual and nav-shape reference** (sidebar density, tables, path style) — not
a template to migrate onto. Its pages are client mock state; login and stock
actions do not persist.

**Why not C first.** The shop is one Next page that injects `webapp/index.html`
markup and one client script (`setTab` / `body[data-tab]`). Cross-tab state
(rate slots, dirty drafts, one `app_state` write path) spans sections. Real
App Router pages only pay off after views can mount without the whole
monolith — that is Phase 2 step 7 territory. Straight C forces routing and
extraction together and usually costs more than A then C.

**Track (do not reorder past Phase 2 dependencies):**

| Stage | What | When | Notes |
|---|---|---|---|
| **Look (optional)** | Borrow Orbyn density/tokens inside the current tab shell | Anytime; does not block step 5 | Keep Phase 1 vocabulary; no Orbyn rebase |
| **A — History sync** | `setTab` ↔ `history` path; load path selects the tab; Next `app/[section]/page.tsx` still serves the same shop markup | **Done 2026-12-02** | Live paths (`/products`, `/customers`, …). Soft routing; **C** waits on step 7 |
| **C — App Router** | Real per-section routes (Orbyn-style slugs) | With or after step 7 (`view/` split); inventory can join here | Needs a clear home for shared client state. A’s path map should match C’s eventual slugs so A is not throwaway naming |

**Skip B** (`#quotation` hashes). **A → C total work is less (or similar with less risk) than straight C**; A is cheap glue, not a second product.

**Does not replace Phase 2.** Step 4 is done; next is **6 → 7**; **C** only
after view split. **A landed 2026-12-02**. Orbyn Look remains optional chrome.

---

## Preconditions and traps

**Never test against the live shop.** `npm run pg:dev` on `:3999`, code `test`.
A fresh instance is revision 0 with no orders; if it shows real orders it found
`.env.local` and you are editing production.

**Baseline to hold:** **737** after the completed-order lock and the Customers
date tie-break fix (was **731** after line fields + the watcher guard; **726**
after line fields; **713** after status; **705** after products;
**698** after colourways; **687** after quote-line identity). Earlier: 678
after production-prints; 670 after schedule + rate-slots; 662 after step 5;
660 after step 3. Three `inspect-script` cases need `npm run db:copy` when
`test-data/shop-copy.json` is absent. `npm run guard:test` for anything
touching the hook — **10/10** re-run 2026-12-02 on this pass.

**A flake that was here and is now fixed.** `tests/cost-snapshot-write-paths.test.mjs`
→ "an incoming save that carries a cost keeps its own" used to fail roughly one
run in five. It compared two snapshots taken back to back, and `captureLineCost`
stamps `at` from the wall clock. The fixture pins the stored capture with
`storedAt("2026-11-01T00:00:00.000Z")`. Any future fixture that stamps itself
at call time has the same defect.

**Adding a servable module used to break `npm run pg:dev` silently.** Prebuild
read `lib/*.mjs` and wrote each into `public/`. Two watchers — `scripts/dev.mjs`
and `scripts/pglite-dev.mjs` — kept their own copies of that list, and neither
was updated when `domain-status.mjs` landed. The copy server then served a
`kmlabs.js` importing `/domain-status.mjs` and `/domain-line-fields.mjs` from a
`public/` that never received them: **every page died on a module 404**, with
the gate never opening and no error in the app itself. Unit tests did not catch
it because they import `lib/` directly; `npm run verify` did not catch it
because prebuild was asked to rebuild `public/`, which it did correctly. Only
the copy was stale.

The list now lives once, as `PREBUILD_MODULES` in `scripts/prebuild.mjs`, and
`PREBUILD_INPUTS` is derived from it. Both watchers import it.
`tests/prebuild-sources.test.mjs` fails if the client imports a module prebuild
does not serve, which is the precise shape of the break; it was checked against
the real bug by removing both modules and watching it name them.

**A watcher list is a second copy of the build inputs.** If a module needs
watching, it needs serving, and both come from the same place. Do not reintroduce
a local `PREBUILD_INPUTS` in a script.

**Editing while `pg:dev` runs needs nothing.** The watcher mirrors changes into
the copy. If a page seems not to have picked up an edit, check the `↻` lines
in the `pg:dev` output. A **deleted** file needs `npm run pg:sync`.

**Behaviour that must not shift:**

- `commit()` → 350ms debounce → `sendState` (same path formerly named `save()`)
- the durable `kmlabs.sync.dirty` flag across reloads
- `bootNeedsPush` for migrated records
- `rehomeTestQuoteNumbers`
- `esc()` semantics across the `innerHTML` writes (55 assignment sites at
  `f5b4ec3`)
- the `merge*` helpers in `lib/state.ts` and the order of operations in `writeState`
- completed-order preservation via `deletedQuoteIds`
- a completed order is **read-only**, and that includes its statuses and milestone
  dates: `mergeQuoteRecords` re-imposes the stored record rather than trusting a
  payload that still reads as completed, and the editor's status controls refuse.
  An earlier unlock let those four dates be corrected in place; it was reverted
  once the three old orders were filled in. Correcting a date is not a reason to
  reopen it — use a migration or a `--apply` script, not a temporary code change.
- cost snapshots: `captureLineCost` / `quoteLineCost`, written once then defended
- a quote costs at the rate slot it names; the live tabs do not price a saved quote
- `targetMarkupPct` is markup on cost
- status milestone dates: a stamp the write omits survives
- production dates are per colour-set, not one date for the quote
- the Customers monthly preview buckets by `statusDates.payment["DP paid"]`;
  month choice is `#custMonthPick` (dropdown with `No DP date` as an option)

**Specific traps:**

- Unifying `pieceShare` with `productionPieceShare` is safe — identical bodies.
- Unifying `scaledMeasure` with `scaledAssemblyTime` is **not** a rename: one
  keys off `measurementBasis`, the other off `assemblyBasisOf`.
- `drawQuoteCanvas` and `renderQuotePreview` must migrate together, or the
  documented promise "the preview is exactly what the image contains" breaks.
- `lib/state.ts` `mergeShowInOrderForm` and `mergeSharedAssembly` depend on the
  record `version` high-water mark. Do not tidy the version handling.
- `seedState()` writes `version: 3` while `migrateShopState` returns 4, so a fresh
  install bumps its own version and sets `bootNeedsPush` on first load. Harmless
  today; do not build on it.
- Rate-slot dirty state compares the working copy with the **stored** slot
  (`rateIsDirty`). A refactor that compares it with the last keystroke will
  clear the dirty flag in the middle of an edit.

**Was dead confidence, now fixed:** `syncFlushOnUnload` (was line 5358 at
`f5b4ec3`) used to post without `baseRevision`, so a moved book yielded `409`
and the durable dirty flag did the real work. As of 2026-12-02 it posts the same
`baseRevision` claim as `sendState`. Keep the dirty flag; do not remove the
revision claim again.

---

## Resuming after drift

1. Read *Decisions needed*. Decisions 1–5 are taken (**3 = unbundled**,
   **4 = domain after step 5**, **5 = section URLs A → C**). Steps 1–3 and 5
   done; step 4 **done** (schedule, rate-slots, production-prints,
   quote-lines, colourways, products, status, line fields).
2. Run `npm test`. Re-derive the pass count after each tranche. Also
   `npm run e2e -- e2e/smoke.spec.mjs -g "section URLs"` after routing/boot
   changes.
3. `git log --oneline -15` and `git status`. Next: **6** (`sync/`), **7**
   (views + rate-slot UI file), then **C**. Section-URL **A** is live; **C**
   waits on step 7.
4. Re-measure rather than trust this file's numbers. Methods that match the
   2026-12-02 column:
   - line counts: the `<style>`, `<body>`, and `<script>` slices `prebuild` uses
   - function count: `^  function name(` at two-space indent. Count
     `^  async function` separately.
   - fan-in: one count per function body, body ending at the next two-space
     function, strings stripped. A bare `\besc\s*\(` over the script counted
     436 on this pass and is the wrong quantity.
   - largest function: lines until the next two-space `function`, `const`,
     `let`, or `var`. Distance to the next named function is how `findMaterial`
     was recorded as 368 lines when its body is 6.
   - dark contrast: computed `color` / `backgroundColor`, then WCAG. Read the
     accessible name, not `textContent`.
5. Start at the first unfinished phase.

**The one-line summary if you read nothing else:** Steps 1–3 and 5 done;
step 4 **done** (`domain-schedule`, `domain-rate-slots`,
`domain-production-prints`, `domain-quote-lines`, `domain-colorways`,
`domain-products`, `domain-status`, `domain-line-fields`).
Section e2e covers all seven paths. Rate-slot **UI** and App Router **C**
still wait on step 7. OrbynAdmin = look reference only.
**Next:** step 6 (`sync/`) → 7 → C.
