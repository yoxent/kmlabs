---
name: gap-check
description: >-
  Cheap gap pass for KMLabs, runnable at any stage: after a decision, after a
  spec or plan is written (before any code), or after a mid/big change (hard-C
  peels, blob bridge, DnD, merge). Catches the wrong step while it is still a
  sentence instead of a diff. Prefer focused tests; CDP only for interaction
  seams. Use when the user runs /gap-check or asks for a gap pass.
disable-model-invocation: true
---

# Gap check

Verify-first: **report findings; do not edit** until the user says go.

Run it **whenever**, not only at the end. The earlier it runs, the cheaper the
fix: a wrong line in a plan costs one edit; the same line after the build costs
a revert, a re-test and a re-review. Pick the mode that matches where the work
is, or run more than one.

| Stage | Mode |
|-------|------|
| A decision was just made or an owner answered | **A. Decision** |
| A spec or plan was written or revised, no code yet | **B. Plan** |
| Code changed (peel, bridge, DnD, merge/write) | **C. Code** |

Read-only probes are allowed in every mode (a throwaway script under
`.superpowers/`, deleted after; never a write to `test-data/` or any database).
Anything else waits for the go.

## A. Decision

Before a decision is written into a spec, check what it touches:

- **Contradicts** an earlier decision, `AGENTS.md`, or a spec/plan line that
  still says the old thing (search the old wording; update-in-place misses
  restated copies).
- **Reaches seams the decision did not name**: other entry points to the same
  fact (e.g. a status dropdown that does what a checkbox does), other tabs,
  roles, test quotes, completed/locked records, the 409 retry, the public order
  form.
- **Leaves a case undefined**: say what happens, or ask the owner (one batched
  question with a recommendation, not one interrupt each).

## B. Plan

Before any code, read the plan as the person who has to execute it:

- **Facts, not recall.** Every "verified" / "measured" claim: re-run the command
  and prove it can hit a known case first (a grep that returns nothing proves
  nothing; PowerShell quoting fakes "no matches"). Settle "to confirm in the
  build" items now with a read-only probe if one can answer them.
- **Names and files.** Each new export checked for exact-name collisions
  (`PREBUILD_MODULES` auto-imports by name; no re-export form; duplicates across
  modules); each new servable module has its `PREBUILD_MODULES`, `.gitignore`
  and `test:unit` entries; both state whitelists named (`normalizeState` and
  the server write path); a new test file is listed in `scripts["test:unit"]`.
- **Duplicates and redundancy.** Does a helper, class, script, or spec already
  do this? Is a step done twice, or a store kept in two places?
- **Order and dependencies.** A task that needs something a later task builds;
  a test written against a name that does not exist yet.
- **Breaking risks.** Anything that changes a stored key, a print/record key, a
  merge rule, a cost capture, a route, or a snapshot an older open tab still
  serves.
- **Spec vs plan.** The two must say the same thing; stale text left in either is
  a gap.
- **Unanswered owner questions** still hidden as "recommendation".

## C. Code

### 1. Free (tests)

Scope = this session's mid/big change (peel, bridge, DnD, merge/write).

- Extend/run focused `tests/view-*.test.mjs` + `tests/hard-c-*.test.mjs`.
- Assert paint parity tests can see: copy strings vs vanilla, injected helpers,
  "React must not own blob DnD classes".
- New `PREBUILD_MODULES` entry → `npm run pg:sync` once (`scripts/` is not
  watched into `.pglite-dev`).
- A check that has never been seen red has not been shown to work: break the
  thing, watch it fail.

### 2. Live only if tests cannot see it

One short CDP on `pg:dev` (`:3999`, code `test`): DnD highlights, portal
hit-testing, unlock→section race. No explore-agent dump; no screenshot unless
visual-only. Never against the live shop.

## Triage (all modes)

| Bucket | Meaning |
|--------|---------|
| **Fix now** | Wrong user-visible data, a wrong or contradictory line in a spec/plan, or a peel-introduced interaction break |
| **Ask owner** | A product choice the docs leave open; batch into one question with a recommendation |
| **Note only** | Pre-existing CSS/a11y, unused snapshot fields, thinner tests |

## Output

Short list: fix-now / ask-owner / note-only / non-issues, each with the file and
line or the command that showed it. Recommend what to fix; wait for go.
