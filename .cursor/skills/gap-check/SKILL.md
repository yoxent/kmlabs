---
name: gap-check
description: >-
  Cheap post-change gap pass for KMLabs (hard-C peels, blob bridge, DnD, merge).
  Prefer focused tests; CDP only for interaction seams. Use when the user runs
  /gap-check or asks for a gap pass after mid/big shop changes.
disable-model-invocation: true
---

# Gap check

Verify-first: **report findings; do not edit** until the user says go.

## 1. Free (tests)

Scope = this session’s mid/big change (peel, bridge, DnD, merge/write).

- Extend/run focused `tests/view-*.test.mjs` + `tests/hard-c-*.test.mjs`.
- Assert paint parity tests can see: copy strings vs vanilla, injected helpers,
  “React must not own blob DnD classes”.
- New `PREBUILD_MODULES` entry → `npm run pg:sync` once (`scripts/` is not
  watched into `.pglite-dev`).

## 2. Live only if tests cannot see it

One short CDP on `pg:dev` (`:3999`, code `test`): DnD highlights, portal
hit-testing, unlock→section race. No explore-agent dump; no screenshot unless
visual-only. Never against the live shop.

## 3. Triage

| Bucket | Meaning |
|--------|---------|
| **Fix now** | Wrong user-visible data, or peel-introduced interaction break |
| **Note only** | Pre-existing CSS/a11y, unused snapshot fields, thinner tests |

## 4. Output

Short list: fix-now / note-only / non-issues. Recommend what to fix; wait for go.
