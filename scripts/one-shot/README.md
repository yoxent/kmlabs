# One-shot scripts (spent)

These ran once to produce a refactor and are kept only as a record of how it was
done. **They are not part of the build, the test suite, or any npm script.** Do not
add them to `PREBUILD_MODULES` or `package.json`.

They read `webapp/index.html` from the repo root, so run them from there if you
ever need to re-derive the work on an older tree.

| Script | Spent on | Now inert because |
|---|---|---|
| `extract-quote-renderer.mjs` | 2026-12-04 #8 quote renderer | `lib/quote-renderer.mjs` exists (37697 B) and is in `PREBUILD_MODULES` |
| `wire-quote-renderer.mjs` | 2026-12-04 #8 | `getQuoteRenderer()` is wired at `webapp/index.html:12857`; it self-checks and prints `already wired` |
| `check-extract.mjs` | 2026-12-04 #8 | Extraction is covered by `tests/quote-renderer.test.mjs` |
| `trace-braces.mjs` | 2026-12-04 #8 | Debug aid for slicing `drawQuoteCanvas`; it is now a 3-line wrapper at `webapp/index.html:12907` |
| `guard-redirect-probe.cjs` | 2026-12-05 safety rails | The redirect-target bug is fixed and covered by `tests/guard-file-rewrite.test.mjs`; kept because the case strings cannot go on a command line (the hook blocks the very text it tests) |

Deleting these loses the only record of how the extraction was performed — the
result is in git, the method is not.
