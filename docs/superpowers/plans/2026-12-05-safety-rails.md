# Safety rails Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Make destructive shell commands get refused by a process instead of described in a rule file that may never load.

**Spec:** `docs/superpowers/specs/2026-12-05-safety-rails-design.md`

**Architecture:** Two `.cursor/hooks/*.mjs` guards following the exact protocol of the two that already exist (`guard-live-db.mjs`, `guard-file-rewrite.mjs`): JSON on stdin, `{"permission":"deny"|"allow"}` on stdout, always exit 0, allow anything unparseable. Each ships with a `tests/guard-*.test.mjs` that drives the real hook process. Supporting changes make the hazard safe at source (`pglite-dev.mjs`), close a test-coverage gap (`guard:test`), and widen a verification matrix that missed two shipped regressions.

**Tech Stack:** Node 22 ESM, `node:test`, Playwright (`e2e/`), Cursor hook protocol.

## Global Constraints

- **Never run `npm run build`** — it invokes `migrate`, which reads `.env.local` and writes the live database.
- **Never verify against the live shop.** `pg:dev` on `:3999`, code `test`.
- Hooks **always exit 0** and answer on stdout; on any internal error, emit `allow`.
- A hook that cannot parse the command **allows** it (`guard-live-db.mjs:19`).
- Every new `tests/*.test.mjs` **must** be added to `scripts.test` or the suite fails (`tests/test-script-guard.test.mjs`).
- Every guard test goes in **both** `scripts.test` and `scripts["guard:test"]`.
- Do **not** change any `alwaysApply` value in `.cursor/rules/`.
- Deny messages must name the safe alternative, like `guard-file-rewrite.mjs` does.
- `npm test` baseline before this work: **926**.

---

## File map

| File | Responsibility |
|---|---|
| `.cursor/hooks/guard-destructive-git.mjs` | **create** — deny whole-tree destructive git on a dirty tree |
| `.cursor/hooks/guard-junction-delete.mjs` | **create** — deny recursive delete of a dir containing a junction |
| `.cursor/hooks.json` | **modify** — register both, `timeout: 10` |
| `tests/guard-destructive-git.test.mjs` | **create** — deny + allow matrix, real hook process |
| `tests/guard-junction-delete.test.mjs` | **create** — same, with real junctions in temp dirs |
| `scripts/pglite-dev.mjs` | **modify** — unlink the `node_modules` junction before `--fresh` delete |
| `package.json` | **modify** — `guard:test` names all four hooks; new tests into `scripts.test` |
| `e2e/cascade.spec.mjs` | **modify** — 4-cell light/dark × screen/print matrix |
| `.cursor/rules/file-safety.mdc` | **modify** — pointer to the hook; junction section (text in Appendix B of the spec) |
| `.cursor/rules/verify-by-artifact.mdc` | **modify** — two vacuity entries |
| `.cursor/rules/agent-rails.mdc` | **modify** — worktree row caveat |
| `AGENTS.md` | **modify** — "seen to fail" line |

---

## Task 1: `guard-destructive-git.mjs`

**Files:**
- Create: `.cursor/hooks/guard-destructive-git.mjs`
- Create: `tests/guard-destructive-git.test.mjs`
- Modify: `.cursor/hooks.json`, `package.json` (`scripts.test`)

**Interfaces:**
- Consumes: nothing.
- Produces: a `beforeShellExecution` hook. Reads `{command}` from stdin, prints `{"permission":"allow"|"deny","user_message","agent_message"}`, exits 0.

### Step 1: Write the failing test

Create `tests/guard-destructive-git.test.mjs`. Copy the harness from
`tests/guard-file-rewrite.test.mjs:14-28` verbatim (`permission()`, `denied()`,
`allowed()`), changing only the `HOOK` path.

Every deny case runs in a **temp repo the test creates and dirties** — never the
developer's tree:

```js
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { execSync } from "node:child_process";

function dirtyRepo() {
  const dir = mkdtempSync(join(tmpdir(), "kmlabs-guard-"));
  execSync("git init -q && git config user.email t@t && git config user.name t", { cwd: dir });
  writeFileSync(join(dir, "a.txt"), "one");
  mkdirSync(join(dir, "src"));
  writeFileSync(join(dir, "src", "b.ts"), "one");
  execSync("git add -A && git commit -qm init", { cwd: dir });
  writeFileSync(join(dir, "a.txt"), "changed");           // dirty
  return dir;
}

function permissionIn(command, cwd) {
  const out = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ command, tool_name: "Shell", cwd }),
    encoding: "utf8", cwd,
  });
  assert.equal(out.status, 0, "the hook must always exit 0");
  return (JSON.parse(out.stdout || "{}").permission === "deny") ? "deny" : "allow";
}
```

Cases:

```js
test("whole-tree restores are denied on a dirty tree", () => {
  const cwd = dirtyRepo();
  for (const cmd of [
    "git checkout -- .",
    "git checkout .",
    "git checkout HEAD -- .",
    "git checkout HEAD -- src/",
    "git restore .",
    "git restore --worktree .",
    "git reset --hard",
    "git reset --hard HEAD~1",
    "git clean -fd",
    "git clean -fdx",
    "git stash drop",
    "git stash clear",
  ]) assert.equal(permissionIn(cmd, cwd), "deny", cmd + " must be denied");
});

test("the safe forms are allowed on the same dirty tree", () => {
  const cwd = dirtyRepo();
  for (const cmd of [
    "git checkout -- a.txt",
    "git checkout main",
    "git checkout -b feature",
    "git restore --staged a.txt",
    "git reset",
    "git reset --soft HEAD~1",
    "git stash push -u",
    "git status --porcelain",
    "npm test",
  ]) assert.equal(permissionIn(cmd, cwd), "allow", cmd + " must be allowed");
});

test("a clean tree allows everything", () => {
  const cwd = dirtyRepo();
  execSync("git checkout -- a.txt", { cwd });
  assert.equal(permissionIn("git checkout HEAD -- .", cwd), "allow",
    "nothing is at risk on a clean tree");
});

test("an unparseable or empty command is allowed", () => {
  const cwd = dirtyRepo();
  assert.equal(permissionIn("", cwd), "allow", "empty");
  assert.equal(permissionIn("some-tool --flag", cwd), "allow", "no git");
});
```

### Step 2: Run the test to watch it fail

Run: `node --test tests/guard-destructive-git.test.mjs`
Expected: FAIL — the hook file does not exist (spawn fails / status non-zero).

### Step 3: Write the hook

Model the file header comment on `guard-file-rewrite.mjs:1-22`: state why it is a
hook, what it blocks, what it deliberately allows, and the protocol.

Core logic:

```js
import { spawnSync } from "node:child_process";
import { statSync, existsSync } from "node:fs";
import { createInterface } from "node:readline";

const allow = () => { process.stdout.write(JSON.stringify({ permission: "allow" })); process.exit(0); };
const deny = (why, instead) => {
  process.stdout.write(JSON.stringify({
    permission: "deny",
    user_message: why,
    agent_message: why + " " + instead,
  }));
  process.exit(0);
};
```

Then:

1. Parse `command` from `inp.command ?? inp.shell_command ?? inp.commandLine` (T4).
2. If it does not contain `git`, `allow`.
3. Extract the subcommand, tolerating global flags (`git -C path <cmd>`, `git --no-pager <cmd>`).
4. Classify:

   | Subcommand | Deny when |
   |---|---|
   | `checkout` | has `--` or a `.` pathspec, **or** its first non-flag arg is `.`/a directory/contains `*` — and the tree is dirty |
   | `restore` | same test as `checkout`, ignoring `--staged` |
   | `reset` | `--hard` present — and dirty |
   | `clean` | always **if dirty** (no safe form) |
   | `stash` | sub-subcommand `drop` or `clear` — and dirty |

5. **Dirty check** — spawn, time-bound, allow on failure:

```js
function treeIsDirty(cwd) {
  try {
    const r = spawnSync("git", ["status", "--porcelain"], {
      cwd: cwd || process.cwd(), encoding: "utf8", timeout: 5000,
    });
    if (r.status !== 0 || typeof r.stdout !== "string") return null; // unknown -> allow
    return r.stdout.trim().length > 0;
  } catch { return null; }
}
```

`null` (could not determine) ⇒ **allow**. A guard that locks the shell is worse than
the thing it guards.

6. Deny message must name the exit:

```js
deny(
  "That restores or deletes whole paths and the tree has uncommitted changes. "
  + "Git cannot bring those back.",
  "Commit first, or `git stash push -u` and pop it after. To undo a single file: "
  + "`git checkout -- <path>`.",
);
```

Wrap the entire body in `try { ... } catch { allow(); }`.

### Step 4: Run the test to watch it pass

Run: `node --test tests/guard-destructive-git.test.mjs`
Expected: PASS, all cases.

### Step 5: Register the hook and add the test file

`.cursor/hooks.json` — append to `beforeShellExecution`, keeping the two existing
entries:

```json
{ "command": "node .cursor/hooks/guard-destructive-git.mjs", "timeout": 10 }
```

`package.json` — append `tests/guard-destructive-git.test.mjs` to `scripts.test`
(required by `tests/test-script-guard.test.mjs`).

### Step 6: Prove it by hand, then commit

```bash
echo "probe" >> README.md
# drive the hook directly with {"command":"git checkout HEAD -- ."}
git checkout -- README.md      # restore the probe yourself
# drive it again; expect allow on the now-clean tree
```

Commit the hook, its test, `hooks.json` and `package.json` together.

---

## Task 2: `pglite-dev.mjs` unlinks the junction before `--fresh`

**Files:**
- Modify: `scripts/pglite-dev.mjs:19` (import) and `:63-66` (the `--fresh` block)

**Interfaces:**
- Consumes: nothing.
- Produces: `--fresh` deletes the copy without touching the real `node_modules`.

**Note the honest premise:** testing showed `fs.rm`, `Remove-Item -Recurse` and
`cmd rmdir /s` all *preserve* a junction target. So this is **correct hygiene**, not
a proven bug fix. Do it anyway; do not claim in the commit message that it fixes a
reproduced bug.

### Step 1: Change the import

```js
import { cp, mkdir, readFile, rm, symlink, writeFile, readdir, stat, unlink } from "node:fs/promises";
```

### Step 2: Unlink before deleting

Replace the `--fresh` block (`pglite-dev.mjs:63-66`):

```js
if (flag("fresh") && existsSync(dir)) {
  /* node_modules here is a junction to the real tree (see below). Remove the link
     itself before the recursive delete. Deleting a parent that contains a junction
     was tested and does not follow the link on this platform, but unlinking first
     costs nothing and removes the whole class of question. */
  const linked = resolve(dir, "node_modules");
  try { await unlink(linked); } catch { /* absent, or a real directory */ }
  await rm(dir, { recursive: true, force: true });
  console.log("removed the previous copy");
}
```

`unlink` on a **real** directory throws `EPERM`/`EISDIR` on Windows; the catch handles
it and the following `rm -r` removes a genuine copy as before.

### Step 3: Verify

```bash
node -e "require.resolve('@next/env')"      # must resolve BEFORE
npm run pg:dev -- --fresh                    # let it boot, then stop it
node -e "require.resolve('@next/env')"      # must STILL resolve
```

If the second `require.resolve` fails, the change is wrong — restore and report.

### Step 4: Commit

---

## Task 3: `guard-junction-delete.mjs`

**Files:**
- Create: `.cursor/hooks/guard-junction-delete.mjs`
- Create: `tests/guard-junction-delete.test.mjs`
- Modify: `.cursor/hooks.json`, `package.json` (`scripts.test`)

**Interfaces:**
- Consumes: nothing.
- Produces: a `beforeShellExecution` hook, same protocol as Task 1.

### Step 1: Write the failing test

Same harness as Task 1. Build the fixture with a real junction:

```js
function withJunction() {
  const root = mkdtempSync(join(tmpdir(), "kmlabs-junction-"));
  const target = join(root, "target");
  const parent = join(root, "parent");
  mkdirSync(target); mkdirSync(parent);
  writeFileSync(join(target, "sentinel.txt"), "alive");
  try {
    symlinkSync(target, join(parent, "link"), "junction");
  } catch {
    return null; // platform refused: skip, do not silently pass
  }
  return { root, target, parent, link: join(parent, "link") };
}
```

Cases:

```js
test("a recursive delete over a junction is denied", () => {
  const f = withJunction();
  if (!f) return t.skip("this platform refuses junctions");
  for (const cmd of [
    `Remove-Item -Recurse -Force "${f.parent}"`,
    `Remove-Item "${f.parent}" -Recurse`,
    `rm -rf "${f.parent}"`,
    `rmdir /s /q "${f.parent}"`,
  ]) assert.equal(permissionIn(cmd, f.root), "deny", cmd);
});

test("unlinking the link first, or a plain directory, is allowed", () => {
  const f = withJunction();
  if (!f) return t.skip("this platform refuses junctions");
  assert.equal(permissionIn(`Remove-Item "${f.link}"`, f.root), "allow",
    "removing the link itself is the fix the deny message recommends");
  const plain = mkdtempSync(join(tmpdir(), "kmlabs-plain-"));
  mkdirSync(join(plain, "d")); writeFileSync(join(plain, "d", "x.txt"), "x");
  assert.equal(permissionIn(`Remove-Item -Recurse -Force "${join(plain, "d")}"`, plain), "allow",
    "no link inside, ordinary cleanup");
  assert.equal(permissionIn(`Remove-Item -Recurse -Force .pglite-probe`, plain), "allow",
    "non-existent target cannot be walked");
});

test("a path outside the repo is allowed", () => {
  assert.equal(permissionIn(`rm -rf /tmp/somewhere-else`, process.cwd()), "allow");
});
```

Also assert the target survives every **denied** command:

```js
assert.ok(existsSync(join(f.target, "sentinel.txt")), "the junction target must be untouched");
```

### Step 2: Run the test to watch it fail

Run: `node --test tests/guard-junction-delete.test.mjs`
Expected: FAIL — hook missing.

### Step 3: Write the hook

- Delete verbs: `Remove-Item` **with** `-Recurse`, `rm -rf` / `rm -r`, `rd /s`,
  `rmdir /s`, `del /s`.
- Candidate paths: start from the `PATH` regex in `guard-file-rewrite.mjs:61`
  (`const PATH = ...`) and its `pathsIn` normaliser.
  **It requires an extension**, so it will not match `.pglite-probe` or
  `kmlabs-precheck`. Extend the tokeniser: accept quoted strings regardless of
  extension, and a bare token that `existsSync` reports as a directory.
  `statSync(p).isDirectory()` is the authoritative signal; the regex only finds
  candidates.
- Restrict to paths inside `process.cwd()`; anything outside, allow.
- Walk **depth ≤ 2** with `readdirSync(dir, { withFileTypes: true })`;
  `dirent.isSymbolicLink()` is true for junctions on Windows.
- **Bound it**: ≤ 2000 entries and ≤ 1.5 s. Exceed either ⇒ `allow` and stop; the hook
  has a 10 s timeout and must not consume it.
- Deny message:

```js
deny(
  "That recursively deletes a directory containing a junction or symlink. Deleting a "
  + "link's parent is not proven safe on this platform and the failure is "
  + "unrecoverable - node_modules/@next/env went missing once after this pattern.",
  "Unlink it first: `Remove-Item \"<link>\"` (no -Recurse), then delete the directory.",
);
```

### Step 4: Run the test to watch it pass

### Step 5: Register + add to `scripts.test`

### Step 6: Commit

---

## Task 4: Rule-file reshuffle

Do this **after** Tasks 1–3 so the prose points at the hooks instead of duplicating
them. Exact replacement text is **Appendix B of the spec** — copy it, do not
improvise.

**Files:**
- Modify: `.cursor/rules/file-safety.mdc`, `.cursor/rules/verify-by-artifact.mdc`,
  `.cursor/rules/agent-rails.mdc`, `AGENTS.md`

**Constraint:** do not change any `alwaysApply` value.

### Step 1: Apply the four edits

### Step 2: Verify

Run: `npm test`
Expected: green — `tests/docs-sync.test.mjs` checks that any `npm run <script>` named
in a doc exists, and that no doc states a test count.

### Step 3: Commit

---

## Task 5: The verification matrix

**Files:**
- Modify: `e2e/cascade.spec.mjs` (append one test)

**Interfaces:**
- Consumes: the running shop from the Playwright config (`:3998`, its own PGlite).
- Produces: a test that fails if any of the four theme cells loses its variables.

### Step 1: Add the test

```js
test("the theme holds across light/dark and screen/print", async ({ page }) => {
  const CELLS = [
    { dark: false, media: "screen" },
    { dark: true,  media: "screen" },
    { dark: false, media: "print" },
    { dark: true,  media: "print" },
  ];
  const PROPS = ["--foreground", "--background", "--card", "--ink", "--surface", "--line"];

  const read = () =>
    page.evaluate((props) => {
      const cs = getComputedStyle(document.documentElement);
      return Object.fromEntries(props.map((p) => [p, cs.getPropertyValue(p).trim()]));
    }, PROPS);

  const seen = {};
  for (const cell of CELLS) {
    await page.evaluate((d) => document.documentElement.classList.toggle("dark", d), cell.dark);
    await page.emulateMedia({ media: cell.media });
    const values = await read();
    for (const [name, value] of Object.entries(values)) {
      expect(value, `${cell.media}/${cell.dark ? "dark" : "light"}: ${name} is empty`).not.toBe("");
    }
    seen[`${cell.media}-${cell.dark ? "dark" : "light"}`] = values;
  }

  /* Paper must look the same whichever theme the screen was in - the regression
     that shipped once. */
  expect(seen["print-dark"]).toEqual(seen["print-light"]);

  /* ...and the screen themes must actually differ, or the comparison above is
     vacuous because the toggle did nothing. */
  expect(seen["screen-dark"]["--background"]).not.toBe(seen["screen-light"]["--background"]);

  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => document.documentElement.classList.remove("dark"));
});
```

The trailing two assertions are the non-vacuity guarantee: without them the test
passes on a page with no theme at all.

### Step 2: Run it

`npx playwright test` does **not** work in this repo. Use:

```bash
node node_modules/@playwright/test/cli.js test e2e/cascade.spec.mjs --reporter=list
```

Expected: PASS, 8 tests.

### Step 3: Prove it can fail

Temporarily remove `@layer base` from `styles/shadcn.css` (that is what broke
print-dark), run `npm run prebuild`, re-run the spec, confirm the
`print-dark` vs `print-light` assertion fails, then restore and `npm run prebuild`
again. Record the failure message.

### Step 4: Commit

---

## Task 6: `guard:test` covers all four hooks

**Files:**
- Modify: `package.json:22`

### Step 1: Replace the script

```json
"guard:test": "node --test tests/guard-live-db.test.mjs tests/guard-file-rewrite.test.mjs tests/guard-destructive-git.test.mjs tests/guard-junction-delete.test.mjs"
```

All four are already in `scripts.test` from Tasks 1 and 3.

### Step 2: Verify

```bash
npm run guard:test      # 4 files, 0 failures
npm test                # full suite green
```

### Step 3: Commit

---

## Definition of done

Each line was checked by a command whose output you saw, not by reading code back:

- [x] `npm test` green
- [x] `npm run guard:test` green and names **four** test files
- [x] Both new hooks present in `.cursor/hooks.json` under `beforeShellExecution`
      with `"timeout": 10`; `guard-live-db` and `guard-file-rewrite` still registered
- [x] Each new hook driven to `deny` with the real historical command and to `allow`
      with the safe alternative
- [x] `node -e "require.resolve('@next/env')"` succeeds after `npm run pg:dev -- --fresh`
- [x] `e2e/cascade.spec.mjs` has the 4-cell test, and it was seen to fail when
      print-dark was broken
- [x] No `alwaysApply` value changed
- [x] Rule files and `AGENTS.md` committed **with** the hooks they describe

Notes on how two were checked, because the literal command differed:

- **`--fresh` safety** was exercised with `node scripts/pglite-dev.mjs --fresh --dir
  .pglite-freshprobe --port 3997` instead of the `pg:dev` form: a `pg:dev` server was
  running on `.pglite-dev`, and `--fresh` would have deleted the directory under it.
  Same script, same `--fresh` branch, same junction. A marker file proved the delete
  branch ran; `@next/env` resolved before and after.
- **The 4-cell test was seen to fail** by unwrapping the theme tokens from `@layer
  base` in `styles/shadcn.css` — the change that shipped the original regression.
  It failed with `print-dark --foreground must match print-light`, and passed again
  on restore.

The matrix compares only the tokens the print block restates (`--foreground`,
`--background`, `--card`, `--ink`, `--surface`). `--line` derives from `--border`,
which print-dark does not reset, so including it would fail on an invisible
difference rather than on the thing under test.

## Self-review

**Spec coverage**

| Spec section | Task |
|---|---|
| A1 destructive git guard | 1 |
| A2 junction-delete guard | 3 |
| Source fix (`pglite-dev`) | 2 |
| B rule-file reshuffle | 4 |
| C verification matrix | 5 |
| D `guard:test` gap | 6 |
| Locked decision 8 (unproven cause) | honoured in Task 2's premise and both deny messages |

**Deliberately not implemented:** the UTF-16 redirect guard, a blanket
`Remove-Item -Recurse` block, an "AGENTS.md is current" pre-commit gate, and any
`alwaysApply` flip. All are argued against in the spec's *Out of scope*.
