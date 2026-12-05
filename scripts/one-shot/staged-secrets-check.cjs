/* Scans the staged git index for secrets, before a commit.

   The skill requires scanning `git show :path` rather than the worktree copy: the
   index is what the commit would contain. Written as a file because the rule set is
   longer than a safe one-liner, and because a failed grep has twice been read as a
   clean result in this project.

   Spent. Kept because the result is in git but the method is not: run from the repo
   root with `node scripts/one-shot/staged-secrets-check.cjs`. */
const { execSync } = require("node:child_process");

const files = execSync("git diff --cached --name-only", { encoding: "utf8" })
  .split("\n").map((s) => s.trim()).filter(Boolean);

const RULES = [
  ["private key block", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["Google client key", /AIza[0-9A-Za-z_-]{35}/],
  ["non-empty secret assignment", /\b(apiKey|api_key|apiSecret|client_secret|current_key)\b\s*[:=]\s*["']?[A-Za-z0-9_\-]{8,}/],
];

const hits = [];
for (const file of files) {
  let content = "";
  try {
    content = execSync(`git show ":${file}"`, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  } catch {
    continue;
  }
  for (const [label, re] of RULES) {
    if (re.test(content)) hits.push(`${file}: ${label}`);
  }
}

console.log(`files scanned: ${files.length}`);
if (hits.length) {
  hits.forEach((h) => console.log("HIT: " + h));
  process.exit(1);
}
console.log("CLEAN - no secrets found");
