---
name: commit
description: Commit this session's work with a generated message, after verify passes
disable-model-invocation: true
---
# Commit this session's work

## 1. Check first

- `npm run verify` fails → show the failing step's output, **stop**, fix nothing unasked.
- `git status --short` shows a file that is not this session's work (another session, tool output, never touched) → **stop** and name it before staging. `git add -A` takes whatever is there.

## 2. Message on stdin, never a temp file

A file costs an extra call and its content returns in the result, so a long message is paid twice.

```powershell
$msg = "Subject`n`nBody line one`nBody line two"
$msg | git commit --file=-
```

Use the long `--file=-` form. Cursor's tooling rewrites a bare short-flag
`- F -` into a `Co-authored-by: Cursor <cursoragent@cursor.com>` trailer, and the
angle bracket then breaks PowerShell parsing. The long form is not rewritten.

**Expect a Cursor trailer on the commit regardless of the message.** It is added
by the editor, not by this skill. Do not try to strip it, and do not mention it in
the message body.

Generate from session context. Do not re-read the whole diff — only files changed since your last edit.

## 3. The message must

- State the test count **after** verifying it, never from memory.
- Say what was left out or unchecked; a floor is stated as a floor.
- Say what changed in a doc, not that it was "synced".
- Use plain ASCII (`P`, not the peso sign).
- Give the reason for a decision, not an account of the diff.

## 4. Then

Stage and commit. Explicit paths if `git status` showed anything unexpected; `-A` only when the tree is entirely this session's work.

Report the hash and tree state. **Do not push.**
