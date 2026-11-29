#!/bin/sh
# Stop a commit that would land a broken tree.
#
# Installed by `npm run hooks:install`, which writes this same file into
# .git/hooks/pre-commit. Kept in the repo as well so the behaviour is reviewable and
# a cloned copy can install it with one command — a hook that exists only in
# .git/hooks is invisible to review and to every other clone.
#
# The whole check is `npm run verify`: prebuild, typecheck, tests, reconcile, about
# 2.5 seconds. That is cheap enough to run on every commit and it removes the one
# moment where a tree that nothing had checked could become history.
#
# Skipped with --no-verify, which git provides. That is deliberate: a hook is a
# safety net, not a lock, and being unable to commit during an emergency is worse
# than a bad commit that can be amended.

set -e

node scripts/verify.mjs
