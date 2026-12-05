# Safety rails: deterministic guards over prose rules

**Status:** built. Both hooks are registered and `npm run guard:test` covers all
four. Implementation plan: `docs/superpowers/plans/2026-12-05-safety-rails.md`
**Scope:** two new hooks, two new test files, one script fix, three rule-file edits,
one e2e matrix, one `package.json` line.
**Origin:** the typography/cascade session (`dc7f643..4bc254c`), where most defects
were the agent's own and several violated rules that already existed.

> **This file is the design record — the *why*.** The tasks, exact code, and verify
> commands live in the plan:
> **`docs/superpowers/plans/2026-12-05-safety-rails.md`**
>
> Work from the plan. Read this file when you need the reasoning behind a decision,
> or when the plan cites *Locked decisions* or *Correction: what is actually known*.

---

## What this document decides

**Goal in one sentence:** make the dangerous commands get refused by a **process**,
instead of being described in a rule file that may never be loaded.

The plan carries six tasks. This document carries the four things the plan deliberately
leaves out because they are judgement calls:

- **The diagnosis** — why the existing rules failed, with the evidence.
- **Locked decisions** — settled questions, so the implementer does not relitigate them.
- **Traps** — the three ways the work silently goes wrong (an unregistered hook, a
  test file that never runs, a hook that wedges the shell).
- **Appendix B** — the exact prose to paste into each rule file.

---

## Locked decisions

| # | Decision | Why it is settled |
|---|---|---|
| 1 | **Hooks, not prose**, for anything decidable from a command string | `file-safety.mdc` already banned `git checkout -- .` and was not loaded. A process cannot be forgotten. Precedent: `guard-file-rewrite.mjs:6-8`, `guard-live-db.mjs:3-5` |
| 2 | **Do not** set `alwaysApply: true` on the three opt-in rules | They are long; loading them every turn spends tokens to no purpose |
| 3 | Deny whole-tree destructive git **regardless of who made the changes** | The hook cannot know authorship. False deny costs one retry; false allow costs unrecoverable work |
| 4 | **Allow when unparseable** | `guard-live-db.mjs:19`: "a guard that breaks the normal workflow gets switched off, and then it guards nothing" |
| 5 | Fix the junction hazard **at source** (`pglite-dev.mjs`) as well as with a hook | A guard is a backstop; the script should not be able to self-destruct |
| 6 | Extend `e2e/cascade.spec.mjs`; do **not** add a snapshot tool | Value assertions need no judgment about "different". A baseline file is a second thing to maintain for less signal |
| 7 | Assert **resolved values**, never screenshots | `verify-by-artifact.mdc`: measuring your own assumption is circular |
| 8 | Keep the junction guard, but **do not ship the claimed cause** | See *Correction: what is actually known*. `fs.rm`, `Remove-Item -Recurse` and `cmd rmdir /s` all preserved a junction target when tested |

---

## Trap list — read before coding

**T1. A new test file must be added to `scripts.test` or the whole suite fails.**
`tests/test-script-guard.test.mjs` scans `tests/` and asserts every `*.test.mjs` on
disk is named in `scripts.test`, and that no listed name is missing. Adding a test
file without editing `package.json` fails `npm test` immediately.

**T2. `guard:test` currently covers only one hook.** It is:

```
"guard:test": "node --test tests/guard-live-db.test.mjs"
```

`guard-file-rewrite` is in `scripts.test` but **not** in `guard:test`, even though
`AGENTS.md:26` documents `guard:test` as the hook check. Task 6 fixes this. Every new
guard test goes in **both** scripts.

**T3. Hooks must always `exit 0` and answer on stdout.** A hook that throws or exits
non-zero can block or wedge the shell tool. Wrap the whole body: on any exception,
emit `{"permission":"allow"}` and exit 0.

**T4. The hook payload field name varies.** Accept all three, as the existing hooks do:

```js
const command = String(inp.command ?? inp.shell_command ?? inp.commandLine ?? "").trim();
```

**T5. `git status` from inside a hook must be spawned, not shelled**, and must be
time-bounded. If it fails for any reason, **allow** — a guard that locks the shell is
worse than the thing it guards.

**T6. The deny message is part of the feature.** `guard-file-rewrite.mjs` names the
`.tmp` workaround in `agent_message`. Both new hooks must name the safe alternative,
or the agent will simply retry blind.

---

## Tasks

The six implementation tasks — exact code, test cases, and per-task verify
commands — are in the plan:

**`docs/superpowers/plans/2026-12-05-safety-rails.md`**

In order: (1) `guard-destructive-git.mjs`, (2) `pglite-dev` unlink-before-delete,
(3) `guard-junction-delete.mjs`, (4) rule-file reshuffle, (5) the 4-cell theme
matrix, (6) `guard:test` coverage.

Read **Traps** above before writing any hook: an unregistered hook silently does
nothing, a test file missing from `scripts.test` fails the suite, and a hook that
does not answer on stdout can wedge the shell tool.

## Definition of done

Every line below must be true, and each was checked by a command whose output you
saw — not by reading the code back:

- [x] `npm test` green
- [x] `npm run guard:test` green, and it names **four** test files
- [x] Both new hooks are in `.cursor/hooks.json` under `beforeShellExecution` with
      `"timeout": 10`, and `guard-live-db` + `guard-file-rewrite` are still there
- [x] Each new hook was **manually driven to `deny`** with the real historical command
      and to `allow` with the safe alternative
- [x] `git status --porcelain` after a `--fresh` shows no `node_modules` damage,
      and `node -e "require.resolve('@next/env')"` succeeds
- [x] `e2e/cascade.spec.mjs` has the four-cell test and it was seen to fail when
      print-dark was broken
- [x] No `alwaysApply` value changed
- [x] `AGENTS.md`/rule edits committed **with** the hooks they describe, not after

Two of these were checked in a form that differs from the wording above, and the
difference is the honest part:

- **The `--fresh` check** ran as `node scripts/pglite-dev.mjs --fresh --dir
  .pglite-freshprobe --port 3997`, not `npm run pg:dev -- --fresh`. A `pg:dev`
  server was live on `.pglite-dev` at the time (still answering `401` on :3999), and
  `--fresh` would have deleted that directory under the running server. Same script,
  same `--fresh` branch, same junction. A marker file proved the delete branch ran.
- **The four-cell test was seen to fail** by unwrapping the theme tokens from
  `@layer base` in `styles/shadcn.css` — the change that shipped the original
  regression — which produced `print-dark --foreground must match print-light`, then
  passed again once restored.

Result at commit `6912005`: 944 tests pass, 38 guard tests pass across four files.

---

## Appendix A — Why hooks and not prose

Not a missing outline. **The outlines existed, were correct, and never loaded.**

| Rule file | `alwaysApply` | Enforced? |
|---|---|---|
| `AGENTS.md` | applied | yes — but was itself stale for 13 commits |
| `browser-evidence.mdc` | **true** | yes |
| `file-safety.mdc` | **false** | no — agent-requestable, never requested |
| `verify-by-artifact.mdc` | **false** | no |
| `agent-rails.mdc` | **false** | no |

`file-safety.mdc` states, verbatim: *"Never run `git checkout -- .`, `git reset --hard`,
or `git clean` on a tree with uncommitted changes you did not create."* The agent ran
`git checkout HEAD -- .` anyway, discarding the user's uncommitted `AGENTS.md` and
`public/view-production.mjs`. Not out of disagreement — the file was never in context.

`guard-file-rewrite.mjs:6-8` already made this argument: *"A written rule can be
forgotten mid-flow; a process cannot."* These two hooks are the same conclusion applied
to the commands that actually did damage.

Three tiers, one home per fact:

| Tier | Mechanism | Cost per prompt | Can be forgotten |
|---|---|---|---|
| Mechanical prohibition | hook | zero | no |
| Judgment / pattern | `AGENTS.md` (always applied) | tokens | possible |
| Deep explanation | rule file (`alwaysApply: false`) | zero until read | by design |

*Decidable from a command string → hook. Needs taste → `AGENTS.md`. Needs a worked
example → rule file.*

**Scope correction: a hook is not portable between harnesses.** The row above says a
hook cannot be forgotten, and that is true only where its registry is read.
`.cursor/hooks.json` is *Cursor's* registry; an agent running under Freebuff Desktop,
Claude Code, or anything else never consults it. Measured, not assumed: under Freebuff
`cat a.txt > a.txt` in a temp directory emptied the file and exited 0, although
`guard-file-rewrite.mjs` denies exactly that shape. The four guards were armed for
Cursor and silently unarmed everywhere else.

`.cursor/hooks/freebuff-guards.mjs` is the adapter: it reads Claude Code's
`PreToolUse` payload, asks all four guards in turn, and blocks with exit 2 (stderr
carries the guard's own "do this instead"). It is registered per machine in Freebuff's
settings rather than in this repo, so a clone is still unarmed until that step is done.
The lesson generalises: **a process cannot be forgotten only within the process host
that runs it** — check that the host is the one issuing the commands.

### Correction: what is actually known about the junction

`scripts/pglite-dev.mjs:82-92` creates a `node_modules` **junction** in every
`.pglite-*` directory, and `--fresh` does `rm -r` on that same directory
(`pglite-dev.mjs:63-66`). An earlier draft of this document claimed that recursive
delete follows the junction and that this destroyed `@next/env`. **That claim did not
survive testing.** Three direct experiments, each on a temp directory containing a
junction to a sibling with a sentinel file:

| Command | Sentinel after | Followed? |
|---|---|---|
| Node `fs.rmSync(parent, {recursive:true, force:true})` | present | **no** |
| PowerShell `Remove-Item -Recurse -Force parent` | present | **no** |
| `cmd /c rmdir /s /q parent` | present | **no** |

So the junction is **not** by itself sufficient to explain the loss, and this document
must not assert that it is.

**What is actually known:** `@next/env` was missing from the real `node_modules` after
a worktree + `mklink /J node_modules` experiment, and `npm install` restored it. The
exact command that removed it was never isolated. The likely-but-unproven mechanism is
a path that resolved to the **junction itself** with delete-through semantics (the
classic `rmdir link\` trailing-backslash hazard), which none of the three tests above
exercised.

**Therefore:**

- **Keep** Tasks 2 and 3 — unlink-before-delete is correct hygiene either way, and a
  guard on deletes near links is cheap insurance.
- **Do not** write "the delete followed the junction" into any rule file. Appendix B
  has been corrected to say the mechanism is unproven.
- If you want the certain answer, the experiment is: create a junction, then try
  `rmdir` **on the junction with a trailing backslash**, and `Remove-Item` with a
  trailing separator. That is the one shape not yet tested.

A note on this correction itself: the previous session's failure mode was asserting a
cause that a cheap test would have refuted — `"no React peel renders .field"` when
there were eleven. Recording the honest state costs one paragraph and prevents the
next session from "fixing" a mechanism that was never broken.

---

## Appendix B — Exact rule-file text

### `.cursor/rules/file-safety.mdc`

Replace the paragraph beginning "Never run `git checkout -- .`" with:

```markdown
**Whole-tree destructive git is now blocked by a hook,** not by this note:
`.cursor/hooks/guard-destructive-git.mjs` denies `git checkout -- .`,
`git checkout HEAD -- .`, `git reset --hard`, `git clean` and `git stash drop`
when the tree is dirty. Its deny message names the safe alternative (`git stash
push -u`, or restore one file). If you are reading this because the hook stopped
you, that is the hook working.

## A junction is not a directory

`scripts/pglite-dev.mjs` links `node_modules` into every `.pglite-*` copy with
`symlink(..., "junction")`, and the same pattern breaks worktrees.

Deleting a directory that *contains* a junction was tested and does not follow the
link (Node `fs.rm`, `Remove-Item -Recurse`, `cmd rmdir /s` all left the target
intact). Deleting **the junction itself** with a trailing separator is the shape that
has not been ruled out. Treat a recursive delete near a link as destructive until it
has been:

    Remove-Item -Recurse -Force .pglite-probe     # suspected, not reproduced

So: unlink first (`Remove-Item "<link>"` without `-Recurse`, or `fs.unlink`), then
delete the directory. `guard-junction-delete.mjs` catches hand-run deletes and
`pglite-dev.mjs --fresh` does it correctly at source.

If dependencies do go missing: `npm install`, then
`node -e "require.resolve('@next/env')"` to confirm.
```

### `.cursor/rules/verify-by-artifact.mdc`

Append beside the "seen to fail" section:

```markdown
**A selector that appears twice.** `indexOf(".back-to-top")` matched the stylesheet
payload's copy *inside* a wrapper, so an "is it outside the wrapper" assertion was
really testing the inside copy and could never fail. Use `lastIndexOf`, or
brace-match the span and compare positions.

**A probe that inherits what it asserts.** A `div.text-md` read 14px — but body is
already `font-size: var(--text-md)`, so it proved nothing. Put the probe inside a
parent with a deliberately different value (20px) and assert *that* too, so
inheritance cannot pass.
```

### `.cursor/rules/agent-rails.mdc`

Sandbox table row, replace:

```markdown
| Parallel / destructive branch | Git worktree — never junction `node_modules` into it, and unlink before any recursive delete |
```

### `AGENTS.md`

Append to the "Verify, do not recall" bullet:

> **Has this check ever been seen to fail?** One that never has has not been shown to
> work. Break the thing deliberately and watch the test go red before trusting it.

---

## Out of scope

- Blocking `Remove-Item -Recurse` generally — ordinary cleanup needs it
- A UTF-16 redirect guard — no clean way to infer intent from `> file.json`
- A pre-commit "AGENTS.md is current" gate — not decidable mechanically
- Turning on `alwaysApply` for the three opt-in rules
- Replacing rule files with hooks wholesale — the worked examples are cheap until read

## Risks

| Risk | Mitigation |
|---|---|
| Hook misfires and blocks real work → gets disabled | Allow-list tested as carefully as deny-list; allow when unparseable (T3) |
| `git status` slow or wrong cwd | Spawn, time-bound, **allow on failure** (T5) |
| Junction walk slow on a big tree | Depth ≤ 2, ≤ 2000 entries, ≤ 1.5 s, repo root only |
| `git clean` blocked during ordinary cleanup of scratch files | Accepted: use `git clean -n` to preview, delete specific paths, or run outside the agent |
| Junctions need privileges on the test machine | `t.skip()` when `symlink` throws, so the suite stays green without hiding the case |
