---
name: commit
description: Commit this session's work with a generated message, after verify passes
disable-model-invocation: true
---
# Commit this session's work

No docs sync. For docs+commit use `~/.cursor/skills/sync-docs-then-commit`.
Cost / stdin message / trailer / status-gate rules: same as that skill
(§§ Cost, 3, 5) — do not re-read whole diffs; message on `--file=-`.

## 1. Verify + status

- `npm run verify` fails → show that step's output, **stop**, fix nothing unasked.
- `git status --short` shows a path that is not this session's work → **stop** and
  name it before staging.

## 2. Message must

- After verify: state test count from that run, never from memory.
- Say what was left out or unchecked; a floor is a floor.
- For docs: say **what changed in the doc**, not that it was "synced".
- Plain ASCII (`P`, not the peso sign).
- Reason for the decision, not an account of the diff.

## 3. Then

Stage and commit. Explicit paths if status showed anything unexpected; `-A` only
when the tree is entirely this session's work. Report hash and tree state.
**Do not push.**
