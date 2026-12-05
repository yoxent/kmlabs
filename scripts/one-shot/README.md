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
| `capture-guard-flake.cjs` | 2026-12-05 safety rails | The run it caught (`flake-log.txt`) failed on `guard-log.mjs` sitting on disk while the roster did not name it — a registration gap, not timing. Registration is stated once in `tests/guard-registration.mjs`, and all eight guard test files run under `guard:test` |
| `guard-hardening-probe.cjs` | 2026-12-05 safety rails | Its cases moved into the suites: the migrate gate and IPv6 loopback in `tests/guard-live-db.test.mjs`, redirects in `tests/guard-file-rewrite.test.mjs`; kept because the case strings cannot go on a command line (the hook blocks the very text it tests) |
| `guard-tokenizer-probe.cjs` | 2026-12-05 safety rails | The cases it probed are `tests/guard-file-rewrite.test.mjs`'s — `an extensionless file is still a path`, and the filter chains that must stay allowed |
| `staged-secrets-check.cjs` | 2026-12-05 safety rails | No npm script runs it and the commit path still has no secret scan; kept as the rule set, and as the reason it reads `git show :path` rather than the worktree copy |
| `visual-live-vs-local.mjs` | 2026-12-05 colorway chips + allocation line | Read-only comparison of unlocked shop chrome, live against `pg:dev`; nothing imports it and it writes only `test-data/_visual-compare.json`, which is gitignored |
| `flake-log.txt` | output of `capture-guard-flake.cjs` | Not a script: that failing run's stderr, kept because the summary truncates the assertion and the list it compared |

Deleting these loses the only record of how the extraction was performed — the
result is in git, the method is not.
