---
name: commit
description: Commit this session's work with a generated message, after verify passes
disable-model-invocation: true
---
# Commit this session's work

Generate the commit message from what this session did. You have the context, so
do not re-derive it by reading the whole diff — read the diff only for files
changed since your last edit.

## Before staging anything

Run `npm run verify`. If it fails, show the failing step's output and **stop**.
Do not fix anything without asking first.

Check `git status`. If a changed file is not this session's work — another session
open on this directory, a tool's output, a file you never touched — stop and say
which ones. `git add -A` sweeps in whatever is there, and a commit that quietly
contains someone else's work is worse than a late commit.

## The message

- State the test count **after** verifying it. Never write a number recalled from
  earlier in the session; a long session is exactly when that number is stale.
- Note anything deliberately left out or not checked. If a figure is a floor
  rather than a complete number, say so — a reader who is not told will assume it
  is complete.
- Do not claim a doc was synced. Say what changed in it.
- Plain ASCII in the message body: use `P` for pesos rather than the sign, so
  nothing is mangled in git history.

## Then

Stage, commit with that message, and report the resulting hash and the tree state.

**Do not push.** Pushing is the user's step.
