# Phase 2 step 4 tranche — schedule + rate-slot state domain

> **For agentic workers:** Implement task-by-task. Commit only if the user asks.

**Goal:** Land the domain extraction pattern with `lib/domain/schedule.mjs` and `lib/domain/rate-slots.mjs`, wire the client, grow section e2e (already done).

**Architecture:** Pure mutators in `lib/domain/*`; client calls them then `commit()` + render. Prebuild copies domain entry or individual files like other public modules — prefer a single `lib/domain/schedule.mjs` import path; rate-slots similarly. If prebuild only supports flat `lib/*.mjs` today, place `lib/domain-schedule.mjs` and `lib/domain-rate-slots.mjs` OR extend prebuild for `lib/domain/*.mjs`.

**Recommendation locked:** use flat names `lib/domain-schedule.mjs` and `lib/domain-rate-slots.mjs` to match existing prebuild without expanding the copier mid-tranche.

**Spec:** `docs/superpowers/specs/2026-12-02-domain-extraction-design.md`

## Global Constraints

- Never live shop; `npm test` + section e2e smoke.
- No Stage C; no Orbyn rebase; no full view/ tab split.
- Hold verify floor.
