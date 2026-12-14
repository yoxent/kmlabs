#!/bin/sh
# Stop a commit that would land a broken tree.
#
# Installed by `npm run hooks:install`, which writes this same file into
# .git/hooks/pre-commit. Kept in the repo as well so the behaviour is reviewable and
# a cloned copy can install it with one command — a hook that exists only in
# .git/hooks is invisible to review and to every other clone.
#
# The whole check is `npm run verify`: prebuild, typecheck, tests, reconcile, about
# 10 to 50 seconds, mostly the suite: the same tree ran both inside one hour, so
# the figure is how fast this machine starts a process, not what the check covers.
# That is cheap enough to run on every commit, and it removes the one moment where
# a tree that nothing had checked could become history.
#
# `--staged` is what makes it check the right tree. A slice commit stages some of
# the work and leaves the rest in the working copy; reading the working copy called
# three such commits green here and red in CI on 2026-12-11, because a pin had
# shipped without the code it reads. In that mode verify holds every path the index
# differs on at its index content, runs the steps, and puts the working copies back
# (a killed run leaves them in `.git/verify-staged/`, and the next run restores
# them first).
#
# Skipped with --no-verify, which git provides. That is deliberate: a hook is a
# safety net, not a lock, and being unable to commit during an emergency is worse
# than a bad commit that can be amended.

set -e

node scripts/verify.mjs --staged
