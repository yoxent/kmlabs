# React / engineering / AI-agent guidelines

**Status:** living standard for how work is done in this repo. Not a product
decision record.
**Scope:** component architecture, styling, verification, and the safety limits an
agent must not cross.
**Owner check:** `AGENTS.md` still owns the rules it states (data merging, access,
migrations, CSS layering). If this file and `AGENTS.md` disagree, `AGENTS.md` wins
and this file is wrong — fix it in the same commit.

---

## 0. What owns what

Four different things get confused for each other. Keep them separate; do not
create a fifth owner for any of them.

| Kind of answer | Lives in | Not in |
|---|---|---|
| Accepted product/costing decision | Notion hub ([3D Printing Costing & Product Catalog](https://app.notion.com/p/41cb3d478d4f815ea6cadaa6f0f7e9b9)) | git, any ADR folder |
| Why a specific change was built this way | `docs/superpowers/specs/<date>-<topic>-design.md` (dated design record) | a standing `docs/architecture/decisions/` tree |
| How the repo expects work to be done | `docs/` living docs: this file, `ui-component-vocabulary.md`, `deferred-edit-conflicts.md`, `ui-ux-and-architecture-plan.md` | Notion |
| What the code must do now | the code and its tests | prose that describes it |

There is no `docs/architecture/decisions/` tree here and none should be added.
An "ADR" in this repo is either a Notion-published decision (accepted, product) or
a dated design record under `docs/superpowers/specs/` (rationale for one change).
Creating a parallel decision log in git splits the source of truth: the Notion hub
would say "not accepted yet" while an ADR says "accepted". That is the failure this
section exists to prevent.

A dated spec is a record, not a rule. When a spec's behaviour changes, the spec is
not rewritten to hide the history; the code and `AGENTS.md`/living docs move, and
the new dated spec explains the change.

---

## 1. Principles

- **Read the owner before you change the behaviour.** Notion for product intent,
  `AGENTS.md` for rules, the relevant living doc or dated spec for the seam, the
  code for what actually happens. A plan built from the request text alone is early.
- **Classify before editing.** Chore, bug, or feature/peel/merge/costing change.
  The first two can move fast; the third gets a plan and stronger verification.
- **Smallest correct change.** No unrequested refactor, page, dependency, or
  abstraction. Every extra file is something the next person has to keep true.
- **Verify by running, not by reading.** A clean `typecheck` says nothing about a
  merge, a cost figure, or a rendered panel. See §7.
- **Delete nothing you did not create** without asking. Guards enforce the worst
  cases; they do not make judgement unnecessary.

---

## 2. Classify the change

| Class | Examples | Required before editing |
|---|---|---|
| Chore | copy, class tweak, script arg | read the touched file |
| Bug | wrong figure, broken save, guard misfire | reproduce path named; the failing seam identified |
| Feature / peel | new panel, extracted view-model, merge rule, costing change | plan (dated spec or plan file) + the relevant Notion decision if product-facing |

Changes to merging, cost snapshots, save paths, or quote status are the highest-risk
class in this repo. They are not "just a tweak" because the diff is small.

---

## 3. Component architecture: the peel pattern

This is the project-wide pattern for every hard-C section. It is not a suggestion
and there is no second architecture. Copy it; do not invent `src/features/` or a
per-section hooks layer.

Three layers, in dependency order:

1. **View-model — `lib/view-*.mjs`** (e.g. `view-products.mjs`,
   `view-orders.mjs`, `view-quotation.mjs`). A pure builder:
   `someView(state, ui, opts) -> snapshot`.
   - No DOM, no `document`, no React, no `fetch`.
   - Input: shop `state`, presentation fields (`custSearch`, `custSort`, …), and
     pure helpers from `presentation-state.mjs` / `shop-model.mjs` / `domain-*.mjs`.
   - Output: serialisable plain objects and arrays. **Descriptors, not HTML** —
     `empty: { kind: "hidden-match", hiddenMatch: 1 }`, never an `innerHTML` string.
   - Display strings (money, dates, tone class keys) may be precomputed here.
     Price and cost *math* stays in `shop-model.mjs`.
2. **React painter — `components/shop/*.tsx`**. Dumb UI.
   - Snapshot in: a local `use…Snapshot` hook calls `getView`/`subscribeView`;
     actions go back through `getKmlabsShop()`.
   - Paints the snapshot only. No business rules, no costing imports, no `commit`,
     no merge, no direct read of `window` shop state for business fields.
   - Clicks call the section's bridge actions through `getKmlabsShop()` (for
     example `shop.customers.setSearch`, `shop.customers.load`, `shop.customers.delete`);
     they do not perform the effect. The blob or a bridge action handler does.
   - Subscribes to the view channel (`getView(sectionId)` /
     `subscribeView(sectionId, listener)`); it does not poll.
3. **Blob — the vanilla shop client** (`webapp/index.html` script, now mostly
   `lib/*.mjs`). Owns effects: load/save/delete, search/sort state, modal openers,
   leave guards, drag-and-drop, canvas/preview, cross-tab fan-out, polling. It calls
   `notifyShopView(sectionId)` after rebuilding a snapshot.

Domain logic is split out of the blob into flat `lib/domain-*.mjs` modules:
`domain-products`, `domain-quote-lines`, `domain-rate-slots`, `domain-schedule`,
`domain-status`, `domain-colorways`, `domain-line-fields`,
`domain-production-prints`. These own inject-state mutators. Costing stays in
`shop-model.mjs`. Persistence is `commit(mutate?)` from `createSync(deps)` in
`lib/sync.mjs` — one commit point, not a write per field.

Other rules that bite:

- Product-array mutators mutate in place; do not rebind the parameter.
- Catalog lookup is `findCatalogProduct`. Prebuild auto-imports every export from
  the client modules by exact name, so a new helper can collide with an existing
  binding (the order form already had a same-named helper). Check before naming.
- A new servable module goes in `PREBUILD_MODULES` in `scripts/prebuild.mjs` —
  see §8.
- React peels must locally override the global shop `th, td` padding/font, which
  zeroes horizontal cell padding.
- Quotation must reuse the vanilla row classes (`.payment-row`, `.special-row`,
  `.litem-nums`, `.buyer-row`, `.status-row`) instead of `w-full` flex that stacks
  fields. The quote toolbar is a direct `.quote-layout` child
  (`#quotationToolbarHost`).
- Remove/delete controls use the shadcn `Button variant="destructive"`.

**When not to peel:** a section whose interaction is mostly overlays, canvas, or
drag-and-drop can keep those parts blob-owned (Customers demand/cost modals,
Materials colour modal, Quotation preview/canvas/leave guard, Calendar DnD, the
Calculator rate header). Peel the surface; leave the effects where they are.

---

## 4. State and effects

- **Four state kinds, one owner each.** *Domain* state is products, materials,
  quotes, customers, production and shop settings. *Presentation* state is the
  active tab, open panel, modal visibility, local sort/filter and focus.
  *Persisted* state is the subset of domain state written to `app_state` (or, for
  theme only, `localStorage`). *Derived* state is totals, cost per gram,
  outstanding balance, remaining production minutes and calendar summaries.
  Derive the fourth from the first; store it only when a snapshot is the point.
- Server state has one shape: the `app_state` JSONB row, reached through
  `/api/session`-gated routes and `lib/state.ts`. There is no client cache to
  invent. A pull replaces state only when revision moved.
- **A behind page must not destroy data.** Saves are full-state writes protected by
  `baseRevision` (moved revision → `409` → re-fetch, merge, retry once) and by the
  `merge*` functions in `lib/shop-model.mjs`. Read `AGENTS.md` for the per-record
  list and `docs/deferred-edit-conflicts.md` for the known gap; do not restate or
  "simplify" those rules from memory.
- **Quote cost snapshots are the deliberate exception to deriving.**
  `costSnapshot`/`costHistory` record what the buyer agreed to and must not be
  re-derived from current rates or product data, which is why `quoteLineCost`
  prefers a capture over live rates. Recost only when the quote explicitly picks
  a saved rate set.
- Local UI state (open panel, search box) is plain React state or the presentation
  fields in `presentation-state.mjs`. It is not `app_state`, not a cookie, not a
  server round trip.
- Device-local UI preferences (theme) go in `localStorage`, never `app_state`.
- Polling must not fight typing: skip the pull while unsaved work exists on this
  device (`pullIsSafe`), and do not rebuild an input the user is focused in
  (amount/date fields are the known case).
- A late response for a list must not overwrite a newer interaction. Derive the
  rendered order/filter from current presentation state on each build; do not patch
  a stale snapshot into place.

---

## 5. Forms and field access

No form library is installed (no React Hook Form, no Zod). Do not add one to solve
a local problem; validation lives with the model and the route.

- **Labels are real labels.** No placeholder-as-label on text fields (contact,
  address, access gate, and similar). Deliberate empty + muted money placeholders
  are the exception and are intentional.
- Connect the label to the control (`htmlFor` / `id`) and describe errors with
  `aria-describedby`; put `aria-invalid="true"` on the invalid input, not only a
  colour class. The `needs-attention` / `attn` pair in `ui-component-vocabulary.md`
  is the visual half of the same contract.
- Validation that decides money, status, or persistence belongs in
  `shop-model.mjs` / `domain-*.mjs` and in the API route, not in a component. A
  React-only check is decoration.
- Modal flows use in-app modals (`openConfirm`, the existing overlay pattern), not
  `alert` / `confirm` / `prompt`.
- Unsaved-changes guards are per flow and already exist (quotation `beforeunload`,
  in-app warnings elsewhere). Do not add a second one that fires twice.

---

## 6. Styling and the cascade

The shop sheet is a real component stylesheet, injected at the `%%APP_CSS%%`
marker in `styles/shadcn.css` and written to `app/globals.css` inside
`@layer components` by `scripts/prebuild.mjs`.
`webapp/index.html` keeps its own plain `<style>` block.

Tailwind v4 declares `theme, base, components, utilities`. Consequences, in order:

- **Layer order decides, not specificity.** Shop rules beat preflight and lose to
  utilities.
- **Do not add `!` to beat the shop sheet.** A plain utility already wins; an
  escape re-creates the problem the cascade work removed.
- To make a shop rule beat a utility, put it in `@layer utilities` in
  `styles/shadcn.css` (see the `.litem .field label` / `.prod-extras .field label`
  11px overrides).
- Theme tokens (`:root`, `.dark`) live in `@layer base` so the shop's print override
  can still win. Unlayered tokens silently broke printing from dark mode.
- Scope shared CSS to classes and structure, never a single element id. React peels
  mount with `#…React` ids and must not depend on id-scoped rules.
- No constructed Tailwind class names (`text-${size}`, `grid-cols-${n}`). Tailwind
  cannot see them at build time. Use an explicit map of complete class strings.
- `--text-base` and `--text-lg` are **both 16px**. The shop's body size is
  `text-md` (14px), mapped in `@theme inline` and pre-emitted with
  `@source inline("text-md")` so it exists before any component uses it.
  **Use `text-md` for shop body copy; do not reach for `text-base`/`text-lg` to get
  small text.** This is deliberate and pinned: `tests/ui-type-scale.test.mjs` and
  `e2e/cascade.spec.mjs` assert the resolved size and the print/dark matrix. (An
  earlier draft of these guidelines said the opposite — that `text-md` should not
  be forced. That was wrong and would have reverted a real fix.)
- `--text-xs` is 11px. Dense panel labels are intentionally 11px; do not "correct"
  them to 12.5px.
- Text colour: `--ink`, `--ink-2`, `--km-muted`, `--accent-ink`. Never `--primary`
  as ordinary body/label colour.
- Extend the vocabulary in `docs/ui-component-vocabulary.md`; do not add a parallel
  button/badge system.

---

## 7. Testing, e2e, and verification

The commands are fixed. Vitest, React Testing Library, MSW, axe, Storybook, and
ESLint are **not installed** and are not part of this repo. Adding one is a
dependency decision, not a refactor — it needs explicit agreement, and its script
must exist before any doc names it.

| Command | Runs | Use when |
|---|---|---|
| `npm test` | the gate: `scripts/verify.mjs` — prebuild → typecheck → `test:unit` → reconcile | any logic change |
| `npm run test:unit` | `node --test` over the explicit file list in `scripts["test:unit"]` | one suite, without the gate's other steps |
| `npm run guard:test` | the eight `tests/guard-*.test.mjs` files | editing anything under `.cursor/hooks/` or a guard |
| `npm run e2e` | Playwright in Chrome, own `pg:dev` on :3998 in `.pglite-e2e` | rendered layout, computed style, paths, a real interaction |
| `npm run e2e:ui` | the same headed, for one failing test | debugging a spec |
| `npm run typecheck` | `tsc --noEmit` | TypeScript half; routes and libs |
| `npm run verify` | prebuild → typecheck → tests → reconcile | "is this tree safe to commit" |
| `npm run measure` | one layout number, no browser deps | a single alignment question |
| `npm run inspect -- reconcile` | Customers cards add up on the copy | data-shape fear after a merge change |

Rules that are easy to get wrong:

- **A new test file must be added to `scripts["test:unit"]`** (and to `guard:test` if it is
  a `guard-*.test.mjs`). `tests/test-script-guard.test.mjs` fails the suite
  otherwise — the list is the only thing deciding what runs.
- **No test file extension other than `.test.mjs`** under `tests/`; the same guard
  scans for `.test.mjs` only.
- Unit tests import `lib/` directly. e2e drives the built client through
  Playwright; it never reads `.env.local`.
- **Never the live shop.** e2e starts its own copy; destructive work runs on
  `pg:dev` `:3999` with codes `test` / `admintest`. See §8.
- **Assert resolved values, not screenshots.** A computed style or a number is
  evidence; a picture is not, and a screenshot diff needs a baseline nobody
  maintains.
- **Has this check ever been seen to fail?** Break the thing deliberately and watch
  it go red before trusting it. A test that has never failed has not been shown to
  work.
- **Typecheck alone is not enough** for a merge, cost, or UI claim. Reading the
  implementing code is not watching it run.

---

## 8. Safety envelope

Five things can lose real data or silently break every page. Each is guarded, and
each guard has an escape that is not "try it and see".

**1. The live database.** `.env.local` points at the real shop.
`npm run dev` writes real orders. `app_state` is one JSONB row with no history, so
a bad write cannot be undone. Destructive work (merge rules, save paths,
migrations) runs on a copy: `npm run db:copy` then `npm run pg:dev` (PGlite on
:3999, code `test`; `admintest` for `eddyb`). PGlite starts at revision 0 with no
orders — **if you see real orders, it found `.env.local`.** Stop and fix the
environment before touching anything.

**2. Migrations.** `npm run migrate` is the only dev command that writes the live
database. A shell guard refuses it unless `KMLABS_LIVE=1` is in the command, so
that flag is an acknowledgement, not a formality. Prefer it over
`node scripts/migrate.mjs` (bare Node skips `.env.local` and reports nothing to
do). With `POSTGRES_URL` the schema is only as current as the last migrate; without
it, PGlite applies every migration at startup. Two traps: a migration is invisible
on `pg:dev` until the seed itself contains it (apply with
`scripts/migrate-seed.mjs`, then restart — `test-data/` is gitignored, so the
`.before` copy is the only undo), and a **bulk repair is a migration, not a state
write**: a quote is editable through the API at any status since 2026-12-13 (the
merge keeps the write's record), but every state write is a full-state write, so
repairing many records through one payload is how a stale page undoes half of it.
SQL is the route for a repair that touches rows nobody meant to edit.

**3. CSS layer order.** Covered in §6. The short form: shop CSS is
`@layer components`; a utility beats it; never `!`; put a must-win override in
`@layer utilities` in `styles/shadcn.css`; theme tokens stay in `@layer base`.

**4. `PREBUILD_MODULES`.** `scripts/prebuild.mjs` exports one list of servable
modules; `PREBUILD_INPUTS` is derived from it, and both watchers import it. A new
client module goes there and nowhere else. A second hand-kept watch list silently
404s every page — `tests/prebuild-sources.test.mjs` fails if a module is built but
not watched, or imported but not built. After adding to the list while `pg:dev` is
already running, `npm run pg:sync` once.

**5. Windows file writes.** In PowerShell, `>` and `Out-File` write UTF-16; the BOM
breaks the next `JSON.parse`. Write with `Set-Content -Encoding utf8`, the editor
tools, or Node's `fs.writeFileSync(path, data, "utf8")`. Never restore a tracked
file with `Copy-Item` — it flips LF to CRLF and has already duplicated a `</div>`
in a page.

Guards: `.cursor/hooks/` holds four shell guards (live DB, file rewrite,
destructive git, junction delete), wired through `cursor-guards.mjs` for Cursor and
`freebuff-guards.mjs` for agents that do not read that registry. `npm run
guard:test` covers them. A guard is a backstop, not permission: it denies a command
string, not a bad idea.

---

## 9. Working as an agent

- **Read before writing.** `AGENTS.md`, then the living doc or dated spec that owns
  the seam, then the implementing code, then the test that pins it. If the request
  conflicts with an established rule, say so and name the conflict before editing.
- **One batch per round trip.** Read the 5–15 relevant files at once, make the
  known edits at once, run the checks in one command with exit statuses visible.
  Do not narrate each tool call.
- **Search before inventing.** If a helper, class, or script may already exist,
  find it. Duplicated logic is the main source of the merge and cost bugs this repo
  has actually had.
- **Shell-first for a claim about a command.** Paste the command and the output, not
  a description of the output.
- **Do not widen scope.** If you notice an unrelated improvement, report it; do not
  ship it in the same change.
- **Leave the tree clean.** Prebuild output, generated `public/` modules, and
  `.superpowers/` scratch are not commits. Update `AGENTS.md` or the living doc in
  the same commit as the behaviour it describes, not at the end.

### Completion report

End with: what changed, which checks ran (command and result), and what was **not**
checked. "Not checked" is a valid, required line — a merge claim without a run is
unverified, and a UI change nobody looked at is not "looks right".

---

## 10. Adoption

This file replaces the Notion copy of these guidelines as the working text. The
Notion page should carry the policy summary and a link here rather than a second
full copy — two full copies drift, and the last drift produced the `text-md`
instruction that §6 now contradicts.
