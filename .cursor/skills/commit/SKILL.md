---
name: commit
description: Commit this session's work with a generated message, after verify passes
disable-model-invocation: true
---
# Commit this session's work

## 1. Check, before writing anything

Run `npm run verify`. If it fails, show the failing step's output and **stop**.
Do not fix anything without asking first.

Run `git status --short`. If a changed file is not this session's work — another
session open on this directory, a tool's output, a file you never touched — stop
and say which ones. `git add -A` sweeps in whatever is there, and a commit that
quietly contains someone else's work is worse than a late commit.

## 2. Write the message once

Generate it from what this session did. You have the context, so do not re-derive
it by reading the whole diff — read the diff only for files changed since your
last edit.

**Pass the message on stdin. Do not write it to a temporary file.** A file costs
an extra tool call and its content comes back in the result, so a long message is
paid for twice:

```bash
git commit -F - <<'MSG'
Subject line

Body.
MSG
```

In PowerShell, build the string with `"..."` and backtick-n for newlines, then
pipe it in — no temp file, no cleanup step:

```powershell
$msg = "Subject`n`nBody line one`nBody line two"
$msg | git commit -F -
```

## 3. What the message must say

- The test count **after** verifying it. Never a number recalled from earlier in
  the session; a long session is exactly when that number is stale.
- Anything deliberately left out or not checked. A figure that is a floor must
  say so — a reader who is not told will assume it is complete.
- What changed in a doc, not that it was "synced".
- Plain ASCII: `P` for pesos rather than the sign, so nothing is mangled.

Keep the body to what a reader six months from now needs in order to trust the
change. Explain *why* a decision was made, not a line-by-line account of the diff
— the diff is in the commit either way.

## 4. Then

Stage, commit, and report the hash and the tree state.

Stage with explicit paths when `git status` showed anything unexpected; `git add
-A` only when the tree is entirely this session's work.

**Do not push.** Pushing is the user's step.
