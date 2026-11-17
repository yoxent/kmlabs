// Keeps the single-file app as the source of truth: index.html at the repo root
// is served directly by app/route.ts, so there is nothing to copy or generate.
// This script exists so the build step has one obvious hook and fails loudly if
// the app file ever goes missing.
import { access } from "node:fs/promises";

const required = ["index.html"];
for (const file of required) {
  try {
    await access(file);
  } catch {
    console.error(`prebuild: missing ${file}`);
    process.exit(1);
  }
}
console.log("prebuild: ok");
