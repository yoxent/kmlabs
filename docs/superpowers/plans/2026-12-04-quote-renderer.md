# Quote renderer (#8) Implementation Plan

**Goal:** Extract dual buyer-image paint (HTML + canvas) into
`createQuoteRenderer(deps)`; blob keeps thin wrappers and I/O.

**Spec:** `docs/superpowers/specs/2026-12-04-quote-renderer-design.md`

## Constraints

- Never verify against the live shop (`pg:dev` `:3999`, code `test`).
- Do not commit unless asked.
- Export **only** `createQuoteRenderer` from `lib/quote-renderer.mjs`.
- Migrate `renderQuotePreview` + `drawQuoteCanvas` **together**.

## File map

| File | Responsibility |
|------|----------------|
| `lib/quote-renderer.mjs` | Factory + paint/layout |
| `tests/quote-renderer.test.mjs` | Columns, HTML, show flags |
| `scripts/prebuild.mjs` | `PREBUILD_MODULES` + public write |
| `webapp/index.html` | Wire factory; remove inlined bodies |
| `tests/client-modules.test.mjs` | Public module + sole export |
| ledger | Mark #8 done; NEXT |

## Tasks

1. Spec (done with this plan’s sibling design doc)
2. Module + Node fixture tests (TDD)
3. Prebuild + client-modules guards
4. Blob wire + delete duplicates
5. `npm test` + live smoke; update ledger
