# UI/UX and architecture plan

Date: 2026-11-29
Status: **assessment complete, Phase 0 done, no refactor started**

> This file exists so a later session can pick this work up after drifting — a
> live-server fix, a feature request, a week away. Read *Where we are* and
> *Decisions needed* first; everything below them is detail you can reread only
> when the relevant phase starts.
>
> One decision is taken (More menu). The rest are open, and no refactor has
> started. The Notion pages carry proposals too; a proposal in either place is
> not an accepted decision until someone says so.

---

## Where we are

Assessed on 2026-11-29 against `main` at `7b4ed56`. Since then Phase 0 landed,
two rounds of shop-requested changes were made, and the dev loop was automated;
the first round and the dev loop are committed as `db680e6`, `7bda04e` and
`a590d11`. The second round (the preset guard, the labor default and warning,
the Products count chip, and the deleted-product cost) is **uncommitted** in the
working tree. The refactor (Phases 1–2) has **not** started.

What that produced:

- a design and architecture review (findings below, all measured)
- a recommended direction: **incremental**, not a rewrite
- a nine-step extraction plan
- **Phase 0 implemented and verified** — see below

### Changed since the assessment

These are not in the original findings because they came later. They matter to a
future session mostly as *where the code moved*.

**Shop-requested UI changes (2026-11-29).** Colour palettes are listed
alphabetically by name everywhere they appear (Materials panel, the quotation
colour dialog, the public order form's picker, and the server-built catalog), and
each swatch now shows its name beside the dot instead of relying on hover. The
saved-quote list reads newest-first. The Products tab gained a shop-wide **Texts**
library (`state.texts`), offered as a dropdown on every part flagged Print text,
with *Custom text* for anything not listed — the line holds a copy of the words,
never a pointer, so editing a preset cannot rewrite a saved order.

**A second round of shop-requested changes (2026-11-29).** Four things, each in
`webapp/index.html`:

1. **Removing a preset text asks first.** The `×` on a Texts row used to call
   `removeTextPreset` straight from the click. It now goes through the shared
   `openConfirm` dialog — the same one the Materials `Remove` button uses — and
   the removal runs only from its commit callback. It is the *only* new guard:
   emptying a preset row's box still removes the row without asking, because
   that is deliberate (see the rename handler) rather than a stray click. The
   dialog re-reads the preset with `findTextPresetById` before asking, so a row
   already removed on another device draws no question. Held by a test in
   `tests/ui-sorting-and-texts.test.mjs` that fails if the call returns to the
   click path.
2. **A new product starts with labor, not ₱0.** `DEFAULT_NEW_PRODUCT_LABOR` is
   ₱20; a product that says ₱0 labor prices as if the work were free and quietly
   inflates the margin. Duplicating a product with no labor fills the same value
   instead of copying the blank. The field itself carries the warning (`.field`
   gets `needs-attention` and the input `aria-invalid`), and it follows typing
   in place so the caret is not lost.
3. **The Products tab carries a count chip**, the way Customers does. Both read
   the same `tabNoticeCount` / `tabNoticeLabel` pair, so the rail button, the
   More button, and its menu row cannot disagree. The Products count is
   `zeroLaborProductCount`, and its label says "no labor cost" rather than
   "needs attention" — the second was Customers' wording leaking into a
   different question.
4. **A deleted product is costed from the words it was quoted with.** A saved
   line keeps its production text ("Case PLA 100g · 60min"). When the product is
   gone, `quoteLineCost` used to return ₱0, which moved the whole price into
   profit. It now reads the grams and minutes back out of that text
   (`parseMaterialText`) and costs material at each segment's own spool rate plus
   machine time at the shop rate. That figure is a **floor**: labor and the
   per-piece extras are left out, because the text never recorded them. It is
   counted apart from both recorded and live figures (`recovered` in
   `quoteProfitSummary`), and the Customers card says so in its own note.
   Measured against the model: at ₱0.60/g and a ₱12.30/h printer, a line quoted
   `Case PLA 100g · 60min` costs 100 × 0.60 + 1 h × 12.30 = **₱72.30** per piece
   (₱144.60 at qty 2), and the summary reports `recovered: 1` while a custom item
   in the same book reports `uncosted: 1`. Spec:
   `docs/superpowers/specs/2026-11-28-quote-cost-snapshot-design.md`.

**Two bugs fixed during that work, both worth remembering:**

1. `.swatch` styling for the named palette leaked into the Add-color dialog's
   preset circles, which pushed them apart. Now scoped to `.color-panel`, with a
   test (`tests/ui-sorting-and-texts.test.mjs`) that fails if the scope is lost.
2. The in-memory database used to **reset itself** on any server-side recompile.
   `lib/db.ts` cached PGlite in a module variable, so `next dev` re-evaluating
   `lib/` threw it away and re-ran the seed — a running shop silently returned to
   `test-data/shop-copy.json`. Now cached on `globalThis`. Verified by writing a
   probe, forcing a recompile, and confirming the probe survived.

**Tooling.** `npm run pg:sync` copies the working tree into `.pglite-dev` and
regenerates the CSS/JS/markup inside the copy, without touching `.env.local` or
the data. `scripts/prebuild.mjs` now exports `buildApp()` so the dev script can
regenerate the copy from the HTML it just copied — copying alone is not enough,
because the tree's own generated files can be older than its `webapp/index.html`.

**A running `pg:dev` now refreshes the copy by itself.** `scripts/source-watch.mjs`
watches the working tree and mirrors each change into `.pglite-dev`, rebuilding
the generated files when `webapp/index.html`, `lib/shop-model.mjs`,
`styles/shadcn.css` or `assets/images/` change. It skips `.env.local`, `.env`,
`node_modules`, `.next`, `.git`, `.pglite-dev` and `test-data` — rewriting the
copy's environment file is the one way the directory could stop pointing at
PGlite, so it is refused regardless of what a caller passes in. It copies but
never deletes: removing a module under a live server breaks the page, so
deletions are left to `pg:sync` or `--fresh`.

This replaced a manual step that had already gone wrong once. During Phase 0 the
page kept serving markup without the new `data-label` attributes and nothing said
so, because an edit to the real tree does not reach a server running out of a
copy. Restarting could not stand in for the sync either — a restart re-seeds the
in-memory database and discards whatever was being tested. Automating it was the
only option that kept both the server and its data intact.

**Test count is 446**, of which 18 are the UI file and 8 are the watcher
(`tests/source-watch.test.mjs`). Counted 2026-11-29 as declarations, and confirmed
against the runner: `npm test` reports 446/446. The chain is worth recording
because it has been wrong twice — 412 was quoted in the assessment, the real
figure before the Texts work was 427, and the round after it is 446 (11 new model
tests for the recovered-cost rule, 7 new UI tests, 1 new UI test for the preset
guard). **A number in this file is a measurement with a date on it, not a
constant**: re-derive it rather than trusting it.

### The three findings that justify doing anything

1. **Dark mode fails WCAG on the suggested selling price.** Measured 2.62:1
   against a required 4.5:1. `.prod-meta .price` (`webapp/index.html:536`) used
   `--accent-ink`, which aliased `--primary` — an *action* colour being reused as
   *text*. Light theme passed at 5.85:1. **FIXED in Phase 0**; `--accent-ink` is
   now a literal oklch pair (light 5.90:1, dark 8.77:1).
2. **Two of seven sections were unreachable on a phone.** At a 390px viewport the
   tab bar was 360px wide with 443px of content; Production sat at x=337 and
   Calendar at x=401. The scrollbar is hidden, so nothing hinted that it scrolls.
   **FIXED in Phase 0** — four tabs on the rail, the rest behind a More menu. The
   stale "Six labels fit a common phone" comment is gone.
3. **Every UI change is untested by construction.** All 446 tests are
   `node:test` with no DOM. The only UI-adjacent tests read `webapp/index.html` as
   a string and assert on selectors (`tests/ui-sorting-and-texts.test.mjs`, 18 of
   them). A visual redesign or a structural move still cannot be verified except
   by hand. Two of those 18 are worth knowing about as a pattern rather than a
   count: they assert *where a call sits* (the removal must be inside
   `onConfirm`, not before it) and *that a warning tracks typing*. Selector
   presence would not have caught either.

### The finding that makes the plan cheap

`lib/shop-model.mjs` is **already a portable ES module**: zero `import`, zero
`import.meta`, zero `process`, zero `require`, and it imports cleanly in Node
(153 exports). It is only textually inlined by `scripts/prebuild.mjs` because of
a regex that strips `export` keywords. Costing, pricing, production scheduling
and the merge rules are already centralized and covered by tests.

That inverts the assumption in the Notion *Architecture Principles* page: the UI
does **not** own business rules, and a `CostingService` is not needed. What is
thick is the presentation layer.

---

## Decisions needed before any code

These are product calls, not technical ones. Nothing starts until they are made.

| # | Question | Options | Notes |
|---|---|---|---|
| 1 | Mobile navigation on ≤640px | **(a)** scrolling bar with a visible affordance. **(b)** four primary tabs + a labelled More menu. | **DECIDED 2026-11-29: (b), the More menu.** Implemented in Phase 0. |
| 2 | Does Phase 0 ship alone, before any refactor? | yes / no | Recommendation: **yes**. Four small CSS/markup edits with visible proof; gives the refactor a verified baseline. |
| 3 | Native ES modules unbundled, or add esbuild? | **(a)** unbundled (~15–25 requests, no dependency). **(b)** esbuild (~20 lines, 1 dev dep, dead-code elimination). | Recommendation: **(a)** first. Reversible; add a bundler only if payload becomes real. |
| 4 | Is the domain extraction (step 4) in scope at all? | yes / defer | It is the largest single win and the only step that changes call sites broadly. Steps 1–3 are worth doing even if this is deferred. |

---

## Findings

All numbers below were measured, not estimated. Each has a reproduction note.

### Measured defects

Line numbers are as measured at assessment time (`7b4ed56`) and have since
drifted. Defects 1 and 2 are now fixed; see Phase 0.

| Finding | Evidence | Where (at assessment) |
|---|---|---|
| Dark-mode price text 2.62:1 | computed `color`/`backgroundColor` off a live element, converted to WCAG | `webapp/index.html:525` |
| Production + Calendar off-screen at 390px | `clientWidth` 360 vs `scrollWidth` 443; `getBoundingClientRect().right > innerWidth` | `:619-625`, `:2222` |
| ~~Card headings are 300 / 321 / 579 chars~~ | **WITHDRAWN — false positive.** That was `textContent`. The `.sect-tip-box` is already `aria-hidden="true"`, so the accessible names are 40 / 43 / 29. | `:2487-2493` pattern |
| ~~Three `<h1>` elements~~ | **WITHDRAWN.** They are in `#store`, `#gate` and `#appRoot`, which are mutually exclusive screens. Only one is ever rendered. | markup |
| Customers loses date + all status columns on ≤520px | `display:none` rules | `:2254-2255` |
| 20 distinct font sizes, 85 declarations ≤11.5px | regex over the style block | style block |

**The lesson is worth more than the finding was.** Both withdrawn rows came from
measuring the DOM the wrong way: `textContent` counts nodes the accessibility
tree never sees, and element counts ignore which subtree is actually mounted.
Before reporting an accessibility defect, read the **accessible name**
(`Accessibility.getFullAXTree`, or walk children skipping `aria-hidden`) — not the
text. This is the same class of error as trusting a screenshot: measuring
something adjacent to the claim.

### Structural measurements

Taken 2026-11-29. Line numbers drift; the ratios age slower.

| Measure | Value |
|---|---|
| `webapp/index.html` | 17,184 lines — 2,483 CSS / 951 markup / 13,733 script (re-measured 2026-11-29) |
| Functions in the client closure | 588 (re-measured; was 581) |
| Call edges / crossing section boundaries | 1,476 / 823 (56%) — **not** re-derived, see note |
| Direct mutual call pairs | **1** (`flushPush ↔ handleSyncFailure`) |
| `addEventListener` / `innerHTML` writes | 196 / 49 (re-measured; was 192 / 47) |
| `getElementById` / id attributes in markup | 170 / 252 (re-measured; was 167 / 247) |
| Functions reading `state` / mutating it | 64 / 34 |
| Functions touching no DOM, no `state`, no `SYNC` | 324 |
| Highest fan-in | `esc` 73, `save` 39, `findRecord` 30, `toast` 30, `money` 25 — **not** re-derived, see note |
| Largest functions (approx., to next top-level decl) | `wireQuote` 685, `drawQuoteCanvas` 449, `findMaterial` 368, `bootApp` 331 — re-measured, unchanged |
| Functions over 100 lines | 16 (re-measured; was 14) |
| Served payload | JS 767 KB / 191 KB gz · CSS 150 KB / 34 KB gz · markup 59 KB / 12 KB gz (re-measured) |

**The two "not re-derived" rows are the interesting ones.** The cheap re-derivations
elsewhere in this file count what a regex sees; the fan-in figure was measured
per function body with duplicates collapsed, so a naive `\besc\s*\(` over the whole
script returns 402 — a different quantity, not a newer one. Re-deriving a number
with a different method is how this file has twice ended up with a baseline nobody
could reproduce. Either use the original method or mark the figure stale; do not
quietly replace it. The cost/size rows above were re-derived with the same trivial
counts the table already used, so they are comparable, and every one of them grew.

Current line anchors, re-verified 2026-11-29 after the Texts round (re-derive, do
not trust): `.prod-meta .price` `:536`, the phone breakpoint `:1123`,
`var TABS` `:3519`, `syncFlushOnUnload` `:4995`, `tabbarShell` `:2658`.
`DEFAULT_NEW_PRODUCT_LABOR` is at `:3777` if you go looking for the labor default.

**Why "1 mutual pair" matters:** there is almost no cycle to untangle. Extraction
is mechanically straightforward. The difficulty is entirely in the free variables
(`state`, `qEls`, `ui`), not in the shape of the graph.

### Function classification (by what each one actually touches)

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
- Its hex token palette (`#F7F9FC`, `#2563EB`…) would **regress** dark mode. The
  current oklch system derives every state with `color-mix`, which is why
  everything except one token works in dark.
- Its `webapp/scripts/{products,materials,quotation,…}.js` split would create six
  shallow forwarders. That is the shape to avoid.
- Its "extract CSS first" ordering misses that the visible problems are token
  *values* and navigation *structure*, not file organisation.

---

## Plan

Nine steps, ordered by dependency. Each is independently shippable and
reversible. Steps 1–3 are a day or two and carry almost no regression risk; if
the work stops after step 3, the codebase is already meaningfully better.

### Phase 0 — Defects (no architecture change)

Do first, regardless of what follows. Small, independently verifiable.

**Status: DONE 2026-11-29.** Verified on `:3999` with DOM assertions; 412 tests
passed at the time (446 now), guard 10/10.

1. ~~Give text its own accent token.~~ **Done.** `--accent-ink` no longer aliases
   `--primary`. Light `oklch(0.5 0.134 242.749)` (#0069a8, 5.90:1), dark
   `oklch(0.78 0.1 242.749)` (#7dbff2, 8.77:1 — was 2.31:1). Also reset in the
   print block so an accent figure does not print nearly invisible from dark mode.
2. ~~Mobile navigation exposing all seven sections.~~ **Done — More menu.**
   `#tabbarShell` became the pill, `#tabbar` the scrolling rail. Above 640px
   nothing changes: all seven tabs, More hidden (verified `display:none`).
   At 390px the rail holds Quotation / Customers / Production / Calendar
   (294px in a 294px client, no overflow) and More holds Products, Materials,
   Calculator. The More button names the open section when it is a folded one,
   and carries the Customers attention count into the menu row.
3. ~~Move help text out of `<h2>`.~~ **CANCELLED — false positive.** The
   `.sect-tip-box` is already `aria-hidden="true"`, so the accessible names are
   40 / 43 / 29 characters, not the 300 / 321 / 579 `textContent` reported. The
   three `<h1>`s are in `#store`, `#gate` and `#appRoot`, which are mutually
   exclusive screens. Nothing to fix; the original finding measured the wrong
   thing. **Lesson: measure the accessible name, not `textContent`.**
4. ~~Restore date and status on the Customers table at ≤520px.~~ **Done.**
   The table is now a card per order on a phone rather than a table with its
   columns deleted. Dates, items, total and any **non-default** status are
   labelled lines inside the card; a status equal to the first value in its list
   (the "Pending" every new order sits at) is left out so payment and delivery
   are not buried under four identical labels. Verified: 14 of 17 rows show a
   meaningful status; the table is 360px wide in a 390px viewport, no overflow.

Also fixed while verifying: arrow-key navigation did nothing when the open
section was folded behind More. It now starts from the near end of the rail
instead of returning early.

Verification for each: a numeric DOM assertion on `:3999`, not a screenshot. See
`.cursor/rules/browser-evidence.mdc`.

**`npm run pg:sync` is no longer a step you have to remember.** A running
`pg:dev` now watches the working tree and copies each change into `.pglite-dev`
by itself, rebuilding the generated files when `webapp/index.html`,
`lib/shop-model.mjs`, `styles/shadcn.css` or `assets/images/` change
(`scripts/source-watch.mjs`, 8 tests in `tests/source-watch.test.mjs`).

This was added because the staleness cost a confusing round during Phase 0 — the
page kept serving markup that no longer had the `data-label` attributes, and
nothing said so. A restart could not stand in for the manual sync either, since a
restart re-seeds the in-memory database and throws away the test data. Automating
it was the only option that left both the running server and its data intact.

`pg:sync` remains for the three cases the watcher does not cover: no server
running, a **deleted** file (the watcher copies but never removes, because
deleting a module under a live server breaks the page), and a filesystem without
recursive `watch`.

### Phase 1 — Design contract

5. One type scale, five steps. Collapse 11 / 11.5 / 12 / 12.5 / 13 into two.
6. One semantic colour set; delete the shadcn token re-declaration inside
   `@media print` (`:2266-2284`) so print inherits and overrides only what it
   needs. Three places currently declare the theme.
7. Component vocabulary: document `.btn`, `.field`, `.card`, `.tabbtn`, badges,
   modals with their states. Migrate one screen per commit.

### Phase 2 — Extraction

Order is by dependency. Do not reorder 1–3.

| # | Step | Risk | Why here |
|---|---|---|---|
| 1 | `dom.js` — `esc`, `money`, `nf`, `pct`, `minutes`, `stamp`, `roundTo` | Very low | Highest fan-in (`esc` 73), zero deps. Proves the workflow. |
| 2 | Delete the `export`-stripping from `prebuild.mjs`; serve `shop-model.mjs` as a real module | Low | Removes the hack. Model already imports cleanly. |
| 3 | `presentation-state.js` — `ui`, sort/filter helpers, `productViewSignature` | Low | Read-only, no DOM. Makes the anti-flicker rule visible and testable. |
| 4 | `domain/` — the 34 mutating + 64 reading functions over **injected** state | Medium | The real architectural win. Needs step 5 first. |
| 5 | Single commit point — replace 39 direct `save()` calls with one mutation-then-commit helper | Medium | Makes domain functions testable. The only step changing call sites broadly. |
| 6 | `sync/` — the existing section at `:4385`, largely unchanged | Low | Already cohesive; just becomes a file. |
| 7 | `view/` per tab — 201 DOM functions, one tab per commit | Medium | The bulk, but mechanical once 1–4 exist. |
| 8 | One quotation renderer — canvas draws from the HTML preview's layout description | **High** | Correctness work, not organisation. Needs parity tests. Do last. |
| 9 | Bundle, if needed | Low | Optional. Only if module count becomes a real cost. |

**`esc` is the keystone.** It is called 73 times from the "product math" section
by accident. Until it has a home, no view module can be independent. That is why
step 1 is step 1.

### Not doing

Recorded so a future session does not relitigate them:

- a framework migration (React/Vue) — the domain layer is already sound; the risk
  is the untested UI, and a framework migration is the most expensive way to
  acquire tests
- per-tab script files as a first move (creates shallow forwarders)
- replacing oklch with flat hex
- splitting the 259 formatting helpers into their own module (imports without
  understanding)
- typing the whole client closure
- CRDTs or OT for edit conflicts (`docs/deferred-edit-conflicts.md` already
  rejects these with reasons)

---

## Preconditions and traps

**Never test against the live shop.** `npm run pg:dev` on `:3999`, code `test`.
A fresh instance is revision 0 with no orders; if it shows real orders it found
`.env.local` and you are editing production.

**Baseline to hold:** 446 tests passing (`npm test`), `npm run guard:test` for
anything touching the hook. Both were run before this commit: 446/446 and 10/10.

**A flake that was here and is now fixed.** `tests/cost-snapshot-write-paths.test.mjs`
→ "an incoming save that carries a cost keeps its own" used to fail roughly one run
in five (measured: 2 in 10). It captured two snapshots back to back and compared
them with `deepEqual`, and `captureLineCost` stamps `at` from the wall clock, so
the two differed by a millisecond whenever the clock ticked between the calls.
The fixture now pins the stored capture to a fixed past timestamp
(`storedAt("2026-11-01T00:00:00.000Z")`), which also makes the rule it tests —
"strictly newer wins" — true by construction instead of by luck. Verified: 0
failures in 15 consecutive runs. Worth recording because of the shape of the bug,
not the fix: the assertion was comparing a clock reading while claiming to compare
a figure. Any future fixture that stamps itself at call time has the same defect.

**The tree is clean as of this commit.** The uncommitted work that existed when
this plan was first written has been committed, so there is no inherited diff to
sort out before starting step 1.

**Editing while `pg:dev` runs needs nothing.** The watcher mirrors changes into
the copy. If a page ever seems not to have picked up an edit, check the
`↻` lines in the `pg:dev` output before suspecting the app — and remember that a
**deleted** file needs `npm run pg:sync`.

**Behaviour that must not shift:**

- `save()` → 350ms debounce → `sendState`
- the durable `kmlabs.sync.dirty` flag across reloads
- `bootNeedsPush` for migrated records
- `rehomeTestQuoteNumbers`
- `esc()` semantics across all 47 `innerHTML` sites
- the `merge*` helpers in `lib/state.ts` and the order of operations in
  `writeState`
- completed-order preservation via `deletedQuoteIds`
- cost snapshots: `captureLineCost` / `quoteLineCost`, written once then defended

**Specific traps:**

- Unifying `pieceShare` with `productionPieceShare` is safe — identical bodies.
- Unifying `scaledMeasure` with `scaledAssemblyTime` is **not** a rename: one
  keys off `measurementBasis`, the other off `assemblyBasisOf`. A careless merge
  silently changes assembly scheduling.
- `drawQuoteCanvas` and `renderQuotePreview` must migrate together, or the
  documented promise "the preview is exactly what the image contains" breaks
  silently.
- `lib/state.ts` `mergeShowInOrderForm` and `mergeSharedAssembly` depend on the
  record `version` high-water mark. Do not "tidy" the version handling.
- `seedState()` writes `version: 3` while `migrateShopState` returns 4, so a fresh
  install bumps its own version and sets `bootNeedsPush` on first load. Harmless
  today; do not build on it.

**Known dead code:** `syncFlushOnUnload` (`:4958`) posts without `baseRevision`,
so the route defaults it to 0 and `writeState` always answers `409`. The flush
never lands. No data is lost because `save()` set the durable dirty flag — but
that path gives false confidence. Fix or delete it, do not rely on it.

---

## Resuming after drift

1. Read *Decisions needed*. Decision 1 (More menu) is taken; 2, 3 and 4 are open.
2. Run `npm test` — confirm 446 pass. If not, fix that first; the plan assumes
   this baseline.
3. `git log --oneline -15` and `git status`. Compare against the phase table to
   see which step, if any, is done. **Phase 0 is done and committed**, as are the
   first Texts round and the dev-loop automation; the second Texts round may still
   be uncommitted (see *Where we are*). After that the next step is Phase 1
   (design contract) or Phase 2 step 1 (`dom.js`), depending on whether the
   refactor is approved.
4. Re-measure rather than trust this file's numbers if a lot has changed. The
   cheap re-derivations — and the one trap, which is that a *different* method of
   counting is not a newer number:
   - line counts per block: find `<style>`, `<body>`, `<script>` offsets
   - function count: count `^  function (\w+)` at the script's two-space indent
   - fan-in: **the original method, per function body with duplicates collapsed.**
     A bare `\b(\w+)\s*\(` over the whole script gives 402 for `esc` against the
     73 in the table; that is call sites in markup strings, not callers, and
     substituting it silently makes the table wrong. Either reproduce the original
     measurement or leave the row marked stale.
   - dark contrast: read computed `color` / `backgroundColor`, convert to WCAG —
     and read the **accessible name**, not `textContent`, or hidden nodes will
     look like a bug that is not there
5. Start at the first unfinished phase.

**The one-line summary if you read nothing else:** the visible defects are fixed;
next remove the `export`-stripping so the already-clean domain module can be
imported normally, then move `esc` out of the middle of product math. Everything
else is optional.
