/* Put the pre-commit check in place.

   Why a script rather than a dependency: husky exists to solve a problem this repo
   does not have — surviving `npm install` on a team — and it costs a package, a
   prepare step, and a directory of shell files for what `.git/hooks/pre-commit`
   does on its own. One file, copied to one path.

   The hook source lives in the repo (`scripts/pre-commit.sh`) so it can be read in
   review and installed on a clone. A hook written straight into `.git/hooks` is
   tracked by nothing and reviewed by nobody. */

import { copyFile, chmod, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";

const root = process.cwd();
const source = resolve(root, "scripts/pre-commit.sh");

function gitDir() {
  try {
    return execFileSync("git", ["rev-parse", "--git-dir"], { cwd: root, encoding: "utf8" }).trim();
  } catch {
    return "";
  }
}

const dir = gitDir();
if (!dir) {
  console.error("hooks:install: this is not a git repository, so there is nowhere to install a hook");
  process.exit(1);
}
if (!existsSync(source)) {
  console.error("hooks:install: scripts/pre-commit.sh is missing");
  process.exit(1);
}

const hooks = resolve(root, dir, "hooks");
await mkdir(hooks, { recursive: true });
const target = resolve(hooks, "pre-commit");

await copyFile(source, target);
/* Git ignores a hook that is not executable. On Windows this is a no-op that does
   not throw, which is fine — the file permissions do not gate it there. */
await chmod(target, 0o755).catch(() => {});

console.log("hooks:install: pre-commit installed at " + target);
console.log("  it runs `node scripts/verify.mjs --staged` before each commit: the same suite," +
  " about 35s, reading the tree the commit makes (the index) rather than the working copy");
console.log("  skip it once with `git commit --no-verify`");
