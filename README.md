# kmlabs

## Getting it running

```powershell
npm install
npm run dev
```

`npm run dev` builds the shop markup, CSS, and client script from
`webapp/index.html`, then starts Next.js on http://localhost:3000.

**The generated files follow your edits while it runs.** `npm run dev` starts
`scripts/dev.mjs`, which watches every input that feeds them — `webapp/index.html`,
`styles/shadcn.css`, and every module listed in `PREBUILD_MODULES` in
`scripts/prebuild.mjs` — and re-runs prebuild on each save. Before this, prebuild
ran once at startup, so editing the markup left the running server serving markup
that no longer matched its source, with nothing saying so. Prebuild takes about
70ms, so the watcher costs nothing. If the watcher ever stops, the server stops
with it rather than going quietly stale.

Local dev uses an in-memory PGlite database unless `POSTGRES_URL` is set, so the
app runs with no setup and loses its data when the process stops. Set the
variables in `.env.example` to point at Supabase instead.

## Working on in-memory PGlite instead of the live shop

`.env.local` points at the real database, so `npm run dev` writes to real orders.
Any change that can destroy data — a merge rule, a migration, a save path — has
to be tried somewhere else first.

```powershell
npm run db:copy   # read-only copy of the real record (optional, see below)
npm run pg:dev    # PGlite on :3999, beside the normal dev server
```

`npm run pg:dev -- 4000` runs the same shop on :4000 instead, in its own directory
(`.pglite-dev/port-4000`) so it can run beside the one on :3999. Extra flags such
as `--fresh` go after the port.

Open http://localhost:3999 and unlock with the code `test`. Your normal
`npm run dev` on :3000 keeps running untouched.

`db:copy` is optional. Without it the copy starts empty — fine for a save path or
a merge rule. With it the copy loads your real orders, which is what a costing or
display change needs to be checked against. Re-run it whenever you want fresh
data; `npm run pg:fresh` rebuilds and reseeds in one step.

Nothing in the copy can reach the live shop. It runs in its own directory
(`.pglite-dev/`) with its own `.env.local` that has `POSTGRES_URL=` **empty** —
which is exactly what makes `lib/db.ts` open PGlite instead of Postgres. The
directory is needed because Next refuses a second dev server in the same project
(it keeps a lock under `.next/dev`), and because `.env.local` is always loaded.

```
--fresh          rebuild the directory from scratch
--seed <file>    load a shop-copy.json at startup
--dir <path>     use a different directory
--port <n>       a different port
--sync           copy the working tree in and regenerate, then exit
```

To stop whatever is listening and start again on that port (the in-memory shop
re-seeds from `test-data/shop-copy.json`):

```powershell
npm run pg:restart -- 4000
npm run pg:kill -- 4000
npm run pg:kill -- all
npm run pg:list
```

`pg:list` prints each running PGlite shop as a port, a localhost URL, and the
copy directory. `npm run dev` is not included.

With no number, `pg:restart` restarts :3999 in `.pglite-dev/`. Any other port uses
its own directory (`.pglite-dev/port-4000`) so it can run beside the one on :3999.
`pg:kill` only stops the listener. It requires the port, so a bare
`npm run pg:kill` cannot guess :3999 and take that server down. `pg:kill -- all`
stops every shop `pg:list` shows (the e2e copy and other worktrees' shops too) and
nothing else.

## Editing code while `pg:dev` is running

`.pglite-dev/` is a **copy**, so it starts as a snapshot of the working tree. A
running `pg:dev` watches the real files and copies each change across, rebuilding
the generated CSS, client script and markup when any prebuild input changes
(`webapp/index.html`, `styles/shadcn.css`, every module in `PREBUILD_MODULES`, or
`assets/images/`). Next then reloads the module itself. In practice: **edit a
file, the server follows** — there is nothing to run. The watch list is the same
one `prebuild` uses; do not keep a second copy in this script.

The watcher prints one line per batch it copies:

```
  ↻ lib/state.ts
  ↻ webapp/index.html → rebuilt the copy
  - lib/proxy.ts removed from the copy
```

A deletion reaches the copy as well, but the decision is taken after the debounce
rather than on the event: `fs.watch` reports a delete and an editor's atomic save
(a temp file renamed over the target) the same way, and deleting a live module
for the half-second a save takes is how a page breaks for no reason. By flush
time the save has its file back; a real deletion is still missing.

A directory comes across as its own path, never as the files under it: one moved
in is mirrored whole, and the copy's own modules under that name, which the tree
no longer has, go with it; one deleted takes its subtree out in a single `rm -r`.
A directory that arrives with its files in the same batch — a checkout, an
archive extract, `cp -r` — names the directory *and* every file, so each file is
copied once per batch rather than twice.

It is `scripts/source-watch.mjs`, tested in `tests/source-watch.test.mjs`. Its
skip list is the safety property, not a convenience: `.env.local`, `.env`,
`node_modules`, `.next`, `.git`, `.pglite-dev` and `test-data` are never copied
in either direction. Rewriting the copy's `.env.local` is the one way this
directory could stop pointing at PGlite, so it is refused regardless of what a
caller passes in.

`close()` returns a promise and waits for a copy that is already running. That
matters when the caller removes the source directories next: without the wait the
copy fails on a path that is gone, and the failure surfaces in whatever ran next.
`pg:dev` awaits it on Ctrl+C. Pin: `tests/source-watch.test.mjs` ("close waits
for a copy that is already running").

**`npm run pg:sync` is still there** for the cases the watcher does not cover:

- no server is running (a one-off refresh)
- **a file was deleted and no server was running**, or it was deleted from
  `public/` or `scripts/` — the watcher only follows the directories it copies,
  and those two are refreshed at the next start. Every start and every `--sync`
  prunes files the tree no longer has (and says which), which is also the
  backstop for a copy that outlived the watcher.
- the watcher could not start (a filesystem without recursive `watch` support)

Prefer either over starting a second copy on another port, which rebuilds the
whole directory and leaves a stray server behind.

Pass these through `node scripts/pglite-dev.mjs …` when you need more than the
two npm scripts offer.

**What survives.** The in-memory database outlives a recompile, because
`lib/db.ts` caches it on `globalThis` instead of a module variable. It did not
always: `next dev` re-evaluates `lib/` on a server-side recompile, the cache went
with it, and the seed loaded again — so a sync that touched `lib/` silently reset
the shop to `test-data/shop-copy.json` and lost any save made since startup. Fixed
2026-11-29. That fix is also what makes the automatic refresh safe: without it,
every watcher copy of `lib/` would have wiped the test data.

Two things still start a new database, and both say so:

- **stopping the process** (`Ctrl+C`, a laptop restart), then `pg:dev` re-seeds
  from whatever `test-data/shop-copy.json` holds
- **`pg:fresh`**, which rebuilds the directory and reseeds

So: changes made while testing persist across code edits, but not across a server
restart. If an experiment must survive that, export it or re-run `db:copy`.

### The Dev mode badge

A server with no `POSTGRES_URL` shows a **Dev mode · test data** badge in the
top-left corner. That covers `npm run pg:dev` and also a main-directory `npm run
dev` with the URL unset — both are on the in-memory database, so neither is the
live shop. The live server shows nothing.

`app/page.tsx` reads `resolveDatabaseUrl()` on the server, per request, so the
badge follows the database the server actually opened rather than how it was
built. That is the honest signal: a build-time flag would say "dev" on a
production build that happens to point at Postgres.

### Verify it is isolated before trusting it

A PGlite instance starts at **revision 0 with no orders**; the live shop has real
orders and a high revision. If the copy shows your real orders and revision, it
found `.env.local`, and you are about to edit production. Check this before
writing anything.

### The guards

Four rules run on every shell command, each from a failure that actually happened:

| Hook | What it blocks |
|---|---|
| `guard-live-db.mjs` | API writes on :3000, SQL mutations using `.env.local` credentials, data-changing scripts run against the live shop, `migrate` via npm, yarn or pnpm without `KMLABS_LIVE=1` |
| `guard-file-rewrite.mjs` | a command that reads a file and writes it back through the same path |
| `guard-destructive-git.mjs` | whole-tree `checkout`/`restore`/`reset --hard`/`clean`/`stash drop` while the tree is dirty |
| `guard-junction-delete.mjs` | a recursive delete whose target is itself a junction or symlink |

All four allow reads, `:3999`, `npm test`, and migrations.

`guard-destructive-git` also refuses `git config` writes and `git init` whose working
directory is inside this checkout — the main tree or any linked worktree, because they
share `.git/config`. On 2026-12-05 a fixture command typed at the repo prompt set
`core.bare = true`, after which every git command in the tree failed with "this
operation must be run in a work tree"; the same window left `user.email t@t` and a
`[submodule]` section behind. Config **reads** (`--get`, `--list`, `--show-origin`) and
`--global`/`--system` writes still pass, so a broken config can be diagnosed; fixture
repos belong under the system temp directory. Driven before it was written: the hook
returned `allow` for both `git config core.bare true` and `git init --bare` in this
checkout.

**Two hosts, one set of rules.** Under Cursor one entry runs all four:
`beforeShellExecution` in `.cursor/hooks.json` starts `.cursor/hooks/cursor-guards.mjs`,
which asks the judges in one process — 54 ms measured here on a quiet machine, against
228 ms for four entries starting one file each. `npm run pg:dev` neither starts them nor
checks them. An agent whose hooks are read somewhere else needs the adapter,
`.cursor/hooks/freebuff-guards.mjs`: it reads Claude Code's `PreToolUse` payload, asks
all four judges, and blocks with exit 2, whose
stderr carries the guards' own "do this instead" text. Measured before the adapter
existed, not assumed: in a temp directory `cat a.txt > a.txt` emptied the file and
exited 0, which `guard-file-rewrite` exists to deny.

Register that one with matcher **`Bash`**, Claude Code's name for the terminal tool.
Freebuff also matches `Bash` to `process_start` (`CLAUDE_CODE_ALSO_MATCHES` in
`common/src/desktop-cloud/hooks.ts`), so one entry covers a PTY command too — verified
by driving a self-truncating `process_start` and watching it get blocked. The Freebuff
name `run_terminal_command` covers only the terminal tool and leaves every PTY command
unchecked with nothing to say so; `process_write` and `terminal_write` carry no command
string, so there is nothing to judge in them. Hook input names the tool after the
matcher, so a PTY command arrives as `tool_name: "Bash"` — which is why the adapter
matches names, not Freebuff tool ids. It allows any command whose working directory is
outside this repo, so another project is untouched.

#### What a command costs

Measured, not remembered. `scripts/bench-guards.mjs` prints one line per command and a
mean of medians for four arms, interleaved run by run so machine load hits all of them:

```powershell
npm run bench:guards        # 9 runs per arm; -- 21 when the machine is busy
```

- **adapter** — the Freebuff hook, end to end
- **floor** — the same file with the judges removed: Node plus reading the
  payload, the part no guard change can shrink
- **four spawns** — four guards started in turn, the shape both hosts used before they
  ran the judges in one process
- **cursor** — Cursor's single `beforeShellExecution` entry, end to end

Recorded on 2026-12-05:

```
npm test                      adapter   85  floor   48  four spawns  208  cursor   49 ms
git status --porcelain        adapter   89  floor   49  four spawns  206  cursor   51 ms
cat README.md > README.md     adapter  107  floor   60  four spawns  270  cursor   63 ms
mean of medians               adapter   93  floor   53  four spawns  228  cursor   54 ms
the guards cost 41 ms over the floor
```

Read the ratio, not the absolute, and check the machine first: on a loaded one this
script printed 106 ms for the adapter and 289 ms for four spawns. A bare `node -e 0`
median of 42 ms is what marked the window above as quiet — the recorded run is the one
taken there, at 21 runs per arm. The 307 ms this work started from was the same four
spawns; roughly 40 ms of the adapter's 93 ms is the guards themselves, about 30 of that
the worker that makes a hung judge interruptible and the rest the four judges.

### Arming a new machine

Registration is per machine: the entry lives in `~/.agents/hooks.json` (Settings →
Hooks edits the same file), so a clone is armed for Cursor only and an unarmed machine
looks identical to an armed one from inside `npm test`. On a machine with no hooks yet
this is the whole file; paste it and change the one path:

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "command": "node E:/Projects/Web/kmlabs/.cursor/hooks/freebuff-guards.mjs",
            "timeout": 20,
            "freebuffName": "kmlabs run_terminal_command"
          }
        ]
      }
    ]
  }
}
```

If the file already has entries, add this `PreToolUse` object to that array rather than
replacing the file — once only, because a second copy asks all four guards twice per
command. `command` must be absolute and point at your clone, since a relative path
resolves against whatever directory the agent is in. Each guard exports
`judgeCommand(command, cwd)` and runs as a CLI only when it is the program itself, which
is what lets the adapter call the four rules instead of starting them; Cursor still
starts the four files on its own. It calls them inside a worker
(`.cursor/hooks/guard-runner.mjs`), because a judge that never returns cannot be timed
out from the thread it blocks — a `setTimeout` there never fires. Each judge gets its own
deadline, armed when the worker says which judge it is on; the worker's boot is covered by a
separate startup budget (`STARTUP_MS`, 5 s), so a slow start cannot be logged as a judge
timing out. `timeout` is 20
rather than Cursor's 10 because one command runs four guards plus a `git status`, about
93 ms measured here on a quiet machine (307 ms while they were spawned one after
another, 160 ms when spawned at once, 74 ms with the worker start taken out);
`freebuffName` is only the label Settings lists the entry under.

Then prove it is armed. Create `probe.txt` in the repo with any content
(`Set-Content probe.txt probe`, or `echo probe > probe.txt`), then run
`cat probe.txt > probe.txt`. It must be blocked. If it runs, the entry is not being
read — and that probe is safe only because the guard it is testing does its job, which
is why it was the shape measured to empty the file when the hook was missing. After a
block, `probe.txt` still reads `probe`; delete it. `npm run hooks:check` answers the
same question without the probe: it reads that file, and exits non-zero with this
block when no entry runs this checkout's adapter.

Cursor reads its own registry, `.cursor/hooks.json`, which ships with the repo — so
nothing in `hooks:check` can tell you whether this machine loads it. Only a live
command can, and it takes two. With `probe.txt` still holding `probe`, ask a Cursor
agent to run `cat probe.txt > probe.txt`: it must be refused, and the file must still
read `probe`. Then ask for `echo hooks-armed`: it must print. The pair is the point.
A refusal on its own can also come from a hook that is broken and blocking everything,
and an echo on its own proves only that the shell runs. If the truncation goes through,
Cursor is not reading that file here — a syntax error in it, a path that does not
resolve, or hooks switched off for the workspace — and every guard is decoration until
that is fixed. Delete `probe.txt` when both halves behave.

Their tests are part of `npm test`, and are the only thing to run when changing a
hook:

```powershell
npm run guard:test   # just the guards, for a faster loop
```

They live in `tests/guard-*.test.mjs` and drive the real scripts through their real
protocol, so a rule that stops matching fails the suite rather than leaving the shop
quietly unprotected. A guard nobody would notice failing is worse than none, because
it is trusted.

### What they do not cover

- **Typed PTY input.** The adapter judges the command that starts a terminal, not what
  is typed into a running one: `process_write` and `terminal_write` carry text, not a
  command. `process_start cmd` followed by typing is unchecked.
- **The live-migration marker is text.** `KMLABS_LIVE=1` is matched in the command
  string, so an agent that types the marker gets through. The rule reads command
  position rather than any mention — `echo "npm run migrate"` and a `rg` for the
  phrase pass — but it buys a deliberate act, not a permission check.
- **`eval` is not read.** `eval "npm run migrate"` passes: `eval` takes no flag, and the
  string it runs can be assembled at run time, so matching it would be guesswork.
- **A script file is not opened.** `sh scripts/x.sh` passes whatever it contains: judging
  it means reading arbitrary files at hook time, which this guard has never done.
- **`node -e` is not parsed.** `node -e "…execSync('npm run migrate')"` passes: finding
  the call means parsing JavaScript, and matching the phrase alone would refuse code that
  only mentions it.
- **Runner aliases are not followed.** `npx migrate` fetches a package rather than running
  this repo's script, and `make migrate` needs a Makefile this repo does not have.
- **Git status failures fail closed.** `guard-destructive-git` used to allow when it
  could not read a tree; on 2026-12-05 `core.bare = true` on this checkout made
  `git reset --hard` pass unguarded for exactly that reason. It now refuses when a
  repository is present but `git status` fails, naming the config fix. With no
  repository there, it still allows: nothing to protect, and git refuses by itself.
  A guard that wedges the shell gets switched off, and then it guards nothing.
- **A hung judge is cut off after 3 s.** Each judge's start resets the adapter's
  deadline; an overrun terminates the worker and fails that judge and every one after it
  open, the way a spawned guard was killed at 5 s. `KMLABS_GUARD_DEADLINE_MS` sets the
  bound. A killed worker writes nothing itself, so the deadline writes the line: with
  `KMLABS_GUARD_LOG` set it records the judge that was running, the deadline it was
  given, and the judges after it that never got a turn. Without that variable the kill
  is silent, like every other fail-open here.
- **A crash fails open in Cursor as well.** Cursor blocks on exit 2, or on invalid JSON
  from a hook that exits 0; a crash, a timeout, or any other exit code lets the command
  run, and a hook that cannot be spawned counts as one of those. Its docs call this
  fail-open default and offer `"failClosed": true` per entry to block on failure
  instead. The reverse bites during debugging: a stray `console.log` in a guard prints
  non-JSON and Cursor treats a permission hook's invalid output as a block.
A fail-open is silent by design, which is why there is an opt-in log: set
`KMLABS_GUARD_LOG` to a file path and every guard appends one JSON line per decision
— verdict, guard, command, and the error when it was a crash rather than a rule. The
adapter's deadline writes to the same file when it kills a judge, naming the rule and
what never ran. Off unless set, and unwritable logging never changes a verdict.

## Database migrations

```powershell
KMLABS_LIVE=1 npm run migrate
```

Run this **only when you add a migration or pull one down** — not on every
restart. Applied files are recorded in `schema_migrations` and skipped by name, so
re-running is a no-op.

The `KMLABS_LIVE=1` prefix is not decoration: this is the only command in the dev
set that writes the live database, and `guard-live-db.mjs` refuses it without the
marker, so an accidental run has to be typed twice before it can hurt anything. In
PowerShell the marker is `$env:KMLABS_LIVE='1'; npm run migrate`.

Use `npm run migrate` rather than `node scripts/migrate.mjs`: plain Node does not
read `.env.local`, so the bare command finds no database and reports
"nothing to do" without doing anything.

On Vercel the migration is part of `npm run build`, and a failed migration fails
the build instead of deploying code that expects a schema it does not have.

## Tests

```powershell
npm run typecheck            # 1s, 24 TypeScript files, zero dependencies
npm test                     # the gate: prebuild, typecheck, every suite, reconcile
npm run test:unit            # just the suites; prints how many it ran
node --test tests/shop-model.test.mjs   # one file, for a faster loop
```

`npm run typecheck` is worth running first because it is the only check that
covers the TypeScript half of the app — the API routes, `lib/auth.ts`,
`lib/state.ts` — which no unit test touches. It is clean today
and takes about a second, so a red result is a real finding rather than noise.

Most of the suite is model and server logic, with `tests/shop-model.test.mjs`
the largest file by far. Browser tests are separate — `npm run e2e`, see below —
because they need a server and a browser and take twenty seconds rather than two. The UI
string tests in `tests/ui-sorting-and-texts.test.mjs` read `webapp/index.html` as a
string and assert on selectors and on where a call sits, which catches a handler
wired to the wrong moment but cannot catch how a page looks.

**The `test:unit` file list is hand-maintained.** A new `tests/*.test.mjs` that is
not added to the `test:unit` script in `package.json` never runs, and nothing says so
(`npm test` runs the gate, which reads that list).
`node --test "tests/*.test.mjs"` picks them all up if that list ever gets ahead of
the folder.

**When a test is flaky, fix the fixture.** One was: a write-path test captured two
cost snapshots back to back and compared them with `deepEqual`, while
`captureLineCost` stamps `at` from the wall clock — so it failed whenever the clock
ticked between the calls (2 runs in 10). The fixture now pins the stored capture to
a fixed past timestamp. The assertion had been comparing a clock reading while
claiming to compare a figure; do not re-run a test like that until it passes.

## Inspecting a shop record

```powershell
npm run inspect -- costs       # unit cost per product; what the book's cost is made of
npm run inspect -- lines       # every line by costing state, with margin
npm run inspect -- reconcile   # assert the Customers cards add up; exits 1 if not
npm run inspect -- fields      # which keys each entity carries, for schema work
```

Read-only, and it reads `test-data/shop-copy.json` — a file, not a database. Run
`npm run db:copy` first if that file is stale. It cannot reach the live shop by
construction rather than by a guard.

Every figure comes from `lib/shop-model.mjs`, the same code the app runs, so it
reports what the model computes and cannot catch a bug *in* the model. The one
thing it checks independently is that the arithmetic closes: `reconcile` re-adds
the parts and fails if they disagree with the whole.

## Measuring what the page renders

```powershell
npm run measure -- all                    # every check, against :3999
npm run measure -- cards ink note         # or pick specific ones
npm run measure -- responsive --url http://localhost:3000 --code test
npm run measure -- all --json             # machine-readable
```

Exit code is 1 when a check fails, so it can gate a change. Checks: `cards` (do
the summary cards share a text origin), `ink` (is the glyph's ink centred in its
circle), `note` (does the cost note fit its card), `responsive` (nothing clips at
1280/768/390 wide).

**Dependency-free on purpose.** It drives the Chrome already installed over the
DevTools Protocol, using Node's built-in `WebSocket`, and reads the PNG itself.
Playwright would add ~300 MB and download *its own* Chromium — a different
renderer from the one the shop is judged by, whose font metrics could differ, which
matters when the thing being measured is font positioning.

**Why it exists.** "It looks misaligned" cannot be settled by reading CSS, and box
geometry actively lies about this: `align-items:center` reported perfectly centred
while the digit sat 1.16px high, because a digit draws no descender and its ink
sits at the top of the line box. Both bugs it checks for were found by measuring
pixels after the box maths said fine.

It reads the page and never writes to the shop. The one request it makes is the
same session exchange the unlock form makes.

## Browser tests

```powershell
npm run e2e                                 # every spec, headless, on a free port
npm run e2e -- 4011                         # on port 4011
npm run e2e -- payments-ledger              # one spec (any e2e/<name>.spec.mjs)
npm run e2e -- e2e/overview.spec.mjs        # the same thing, named as a path
npm run e2e -- 4011 layout -g "text origin" # one test; flags and their values go last
npm run e2e -- --dry                        # print the command the wrapper would run
npm run e2e:ui                              # the interactive runner, for writing a new one
npm run e2e:quotation                       # the twenty-three shop browser specs (CI job; catalogue seed via e2e.mjs)
```

`scripts/e2e.mjs` is what `npm run e2e` runs. It picks a free port from 4010 when
none is given and refuses one something is already listening on (Playwright reuses
an existing server, so a run would otherwise test whatever that server compiled),
seeds from `e2e/fixtures/catalogue.json` unless `KMLABS_E2E_SEED` says otherwise,
and after the run restores the copy's seed. It removes `test-results/` and
`playwright-report/` only when the run passed: a failure's screenshot, error
context and trace are kept, with a line naming them, and the next passing run
clears them.

**Playwright, pointed at the Chrome already installed** (`channel: "chrome"`). It
does not download its own browser: a different build's font metrics would answer a
question nobody asked, and `e2e/layout.spec.mjs` measures exactly that. No
`npx playwright install` is needed.

**Several runs at once:** `npm run e2e` picks a free port from 4010 itself, so two
runs do not share one server (pass a port only to pin it, as above). Playwright
attaches to whatever already answers a port it was given, which is why a port is
never shared between runs.

Two runs in one checkout still cannot share the copy: `.pglite-e2e/` is one
directory (`COPY_DIR` in `playwright.config.mjs`), Next locks `.next/dev` per
directory, and the copy is that run's throwaway shop. A second session therefore
needs its own worktree, or its own copy named by `KMLABS_E2E_DIR`:

```powershell
$env:KMLABS_E2E_DIR = ".pglite-e2e-second"
npm run e2e
```

A run on its own copy also keeps its artifacts under that name
(`${KMLABS_E2E_DIR}-results`, `-report`) unless `KMLABS_E2E_RESULTS` says
otherwise, so two runs passing at once cannot delete each other's traces.

**Cleaning up those copies.** Nothing removes a per-run copy automatically, and
each one is a few hundred megabytes. `npm run e2e:clean` sweeps every
`.pglite-e2e-*` directory and its artifacts; the default `.pglite-e2e/` is kept
because the warm copy is what keeps the next run's compile out of its test budget,
and `npm run e2e:clean -- --all` takes that one too. `--dry` prints the plan and
removes nothing. A copy a live run is serving is refused, by the same list
`npm run pg:list` prints, so a sweep during a browser run cannot kill it; and the
sandbox `.pglite-dev/` is never a candidate, despite sharing the prefix.

**It never touches the live shop.** `playwright.config.mjs` starts its own
`pglite-dev` copy on port 3998 in `.pglite-e2e/` (by default), so that copy's `.env.local` has an
empty `POSTGRES_URL` and PGlite is selected. Nothing reads `.env.local` from the
real tree. `tests/e2e-isolation.test.mjs` asserts that, because it is a property of
the config that a later edit could quietly remove.

**The dev server is warmed before the first test.** `e2e/global-setup.mjs` loads
each section route once in Chrome, so Next's route and client compiles are paid
outside any test's 30 s budget. Without it, whichever test
ran first on a cold server paid for the whole compile and timed out (production's
section boot, the first cascade probe). The setup only ever talks to the config's
`baseURL`, the same copy the suite uses.

What is worth writing as a browser test here: flows a person drives (save a quote,
edit a product) and layout claims that need pixels. What is not: anything the model
tests already cover — those run in under two seconds, and a browser round trip for
the same assertion is slower and flakier for no extra proof.

Two statuses are expected and filtered in `e2e/fixtures.mjs`, each for a stated
reason: `401` on `/api/state/stamp` (the app asking before it knows it is unlocked)
and `409` on `/api/state/write` (optimistic concurrency, which the app resolves by
re-fetching and retrying). Everything else fails the test that caused it.

## Guarded against repeating a mistake

Three rules in `.cursor/rules/` and four hooks, each built from a failure that
actually happened here rather than a hypothetical one:

| Guard | What it prevents |
|---|---|
| `file-safety.mdc` | `(Get-Content x) \| Set-Content x` — truncates the file, and the `git checkout` that follows deletes a session's work |
| `verify-by-artifact.mdc` | reporting a measurement that described the wrong thing: a hidden panel read as aligned, a fix measured by recomputing the fix |
| `agent-rails.mdc` | running a destructive branch in the main tree, and junctioning `node_modules` into a worktree |
| `guard-file-rewrite.mjs` | the truncating pipeline, blocked deterministically before it runs |
| `guard-destructive-git.mjs` | `git checkout HEAD -- .` and its relatives on a dirty tree — the command that discarded uncommitted files here |
| `guard-junction-delete.mjs` | a recursive delete of the link itself, the pattern that left `node_modules/@next/env` missing |

The rules are `alwaysApply: false`, so they load only when the work is relevant.
That matters: a rule appended to `AGENTS.md` is read on every session forever,
whether or not it applies — which is the compounding cost that makes "learning
systems" expensive.

A rule that is never loaded guards nothing, which is why the mechanical bans are
hooks: `file-safety.mdc` already forbade `git checkout -- .` and the agent ran it
anyway. Decidable from a command string → hook. Needs taste → `AGENTS.md`. Needs a
worked example → a rule file.

**Every check here was deliberately broken once and watched to fail.** The rewrite
guard was tested against the command that emptied `package.json` and against the
`.tmp` pattern that is the correct fix; every new hook here was driven to `deny` with
the command it exists for and to `allow` with its own recommended alternative; the
four-cell theme test was run against a build with the theme unlayered, and failed
with `print-dark --foreground must match print-light` before passing on the restore.
The measurement rule cites four reports that looked like results and were not.

## Keeping the docs true

Update docs **in the turn where the thing they describe changes** — a command, a
rule, a behaviour — while the reason is still in context. Do not invent a
session-end review of every doc; that cold-start judgement produced two wrong
answers here already (deleted products called "custom items"; a hidden panel
reported as alignment). `/sync-docs-then-commit` is opt-in and only covers what
this chat changed; docs root is named at the top of `AGENTS.md`.

What is checked mechanically, by `tests/docs-sync.test.mjs`:

- every `npm run <script>` named in `README.md` exists in `package.json`
- `README.md` does not state a test count — it drifts on every commit, so it says
  "`npm test` prints how many it ran"
- the workflow order documented here is `db:copy` then `pg:dev`, which is the order
  that works
- the browser-spec count every doc states is the number `e2e:quotation` runs, and
  the specs `AGENTS.md` lists are exactly that list
- a quote freeze is named in `AGENTS.md` or the first-order spec only where the
  code still has one: as history in that spec, or on a bill, which is still frozen
  at issue. `AGENTS.md` is read a sentence at a time, because one bullet there
  holds a dozen claims

What is **not** checked: whether the prose is still true. No test can decide that,
and a checker that guessed would be the same unreliable judgement being removed.

**Where things belong:**

| Surface | What it is for | When it changes |
|---|---|---|
| `README.md` | how to run and verify this repo | when a command or workflow changes |
| `.cursor/rules/` | how to avoid a specific class of mistake | when that mistake costs something |
| `AGENTS.md` | standing constraints an agent must honour | rarely — it is read every session |
| `AGENTS.md` Learned sections | durable prefs/facts from continual learning | only when the updater finds high-signal deltas |
| `docs/superpowers/specs/` | why a feature works the way it does | when the design changes, not the code |
| Notion | decisions the shop has accepted | when a decision changes, not when code moves |

A separate docs repo is not recommended: nothing makes two repositories move
together, and there is no build that links them.

## When to commit

`.cursor/hooks/commit-reminder.mjs` runs on the `stop` event and says something when
the tree has drifted far enough that a commit is due:

- **10+ changed files**, or
- **4+ untracked source files** (a `git diff` never shows these), or
- **90+ minutes** since the last commit

It is silent otherwise, and silent again for 45 minutes after it speaks, so a
standing reminder does not cost tokens on every turn. `.git/commit-reminder.json`
holds the state. The thresholds are in the file, near the top, if they are wrong for
how you work.

It only ever adds a sentence to the agent's context — it never blocks anything. A
missed reminder costs one late commit; a hook that gets in the way costs far more.

## Continual learning

Provided by the Cursor marketplace **continual-learning** plugin (not a project
hook — do not re-add a local `continual-learning-stop` next to commit-reminder).
On cadence it asks the agent to run the plugin skill → `agents-memory-updater`,
which may append plain bullets under `## Learned User Preferences` /
`## Learned Workspace Facts` in `AGENTS.md`. Cadence state and the transcript
index live in `.cursor/hooks/state/` (gitignored).

## Verifying before a commit

```powershell
npm test                # prebuild + typecheck + tests + reconcile
npm run verify          # the same gate, under the name the hook and CI use
npm run hooks:install   # make it run automatically before every commit
```

The same gate runs on every push and pull request as the GitHub Actions check
**`verify`** (workflow + job name). Put that exact name in a branch ruleset required
status check.

A second job, **`e2e-quotation`**, runs twenty-three browser specs (quotation, payments, customers including directory sort, the quote-color guard, the three conflict specs — a refused product filing, a refused shared calculator input and a behind page's product edit — inventory stock, the quote color guard, product rename labels, the copy press that changes no status, the colour rename, the Fulfillment card a person shut before saving, the invoices section, a closed order's Production board, which takes no write from any control, a quote's money box, open on a sent paper and taking a removed row on a completed one, and the Overview section, whose plain CSS columns draw a bar per month of money)
against the committed synthetic catalogue via `scripts/e2e.mjs --quotation` (forces
`e2e/fixtures/catalogue.json`, so a local `test-data/shop-copy.json` cannot leak
print-enabled live products into the button-Save path). It is deliberately
not a required check yet: it reports its own status, so a red run is visible on the
pull request without blocking a merge until it has been green on a few pushes. Add
`e2e-quotation` to the ruleset to promote it.

`verify` runs the four things that can be checked mechanically, cheapest first — 10s to 50s in all, most of it the suite: the same tree ran both on 2026-12-11, so the figure follows process start cost, not the checks — and
stops at the first failure so the output stays short:

| step | what it proves | time |
|---|---|---|
| prebuild | the generated files match `webapp/index.html`, styles and the model | 0.1s |
| typecheck | the TypeScript routes and libs, which no unit test covers | 1.0s |
| tests | the costing, session, and merge rules | 9–41s |
| reconcile | the Customers cards still add up on real data | 0.1s |

`reconcile` is skipped with a note when `test-data/shop-copy.json` is absent, because
a fresh clone has not run `db:copy` and that is not a fault in the tree. The three
`inspect-script` cases that read the same file skip for the same reason, so a clone
without the copy still gets a green gate.

**The hook is one file, no dependency.** `npm run hooks:install` copies
`scripts/pre-commit.sh` into `.git/hooks/pre-commit`. Husky solves a problem this
repo does not have — surviving `npm install` on a team — at the cost of a package and
a directory of shell files. The source lives in the repo so it can be reviewed and
installed on a clone; a hook written straight into `.git/hooks` is tracked by nothing.
Skip it once with `git commit --no-verify`.

**The hook reads the index, not the working copy.** It passes `--staged`, so `verify`
holds every path the index differs on at its index content for the run — prebuild,
typecheck, the suite and reconcile all read the tree the commit makes — and puts the
working copies back in a `finally`. A file is put back only while it still holds the
index content the run wrote, so a save made during the run stays and is named. The
backups and a manifest are in `.git/verify-staged/`, written before the first file
moves; both modes recover a killed run before anything else. Three slice commits on
2026-12-11 were green through this gate and red in CI, because a pin had shipped
without the code it reads and the gate read the leftovers. A manual `npm run verify`
still reads the working copy, which is what someone checking their own work wants.

**What `verify` does not do:** run the browser suite (twenty seconds, needs a server)
and decide whether the docs still match the code. The second is a judgement, and a
judgement made at session end from a cold start is the one this repo has already got
wrong — update the doc in the turn where the rule changes, while the reason is
loaded. There is no need to review every doc to find out which one moved.

## Access

The shop is gated by one shared code, `KMLABS_ACCESS_CODE`. The browser sends it
once to `POST /api/session` and then holds an HttpOnly session cookie; the code is
never stored in the browser. Unlocking with Trust this device stretches the
session from 12 hours to 30 days. See `AGENTS.md` for the full model.

## Multiple devices

The shop's data is one shared record, so more than one device can have it open at
once. A few things follow from that:

- the page checks for another machine's changes every 3 seconds and applies them
  when you are not mid-edit
- a save from a device that is behind merges rather than overwrites, and a deleted
  product stays deleted
- opening an order someone else has open shows a warning, not a block

Two devices editing the same value at the same moment still resolves to whichever
saved last. That is a known gap, written up with the decisions it needs in
`docs/deferred-edit-conflicts.md`.
