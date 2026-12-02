import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

function strip(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "")
    .replace(/(['"`])(?:\\.|(?!\1).)*\1/g, "''");
}

function commitBody(src) {
  const start = src.search(/function commit\s*\(/);
  assert.ok(start >= 0, "function commit must exist");
  const after = src.slice(start);
  const endRel = after.search(/\n  (?:async )?function /);
  assert.ok(endRel >= 0, "must find the end of commit");
  return after.slice(0, endRel);
}

test("commit is the only sync persistence entry point", async () => {
  const syncSrc = await readFile(new URL("../lib/sync.mjs", import.meta.url), "utf8");
  /* Mutator check needs the real string literal; strip() blanks all quotes. */
  const rawBody = commitBody(syncSrc.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, ""));
  assert.match(rawBody, /typeof\s+mutate\s*===\s*["']function["']/);
  assert.match(rawBody, /SYNC\.editGen\s*\+\+/);
  assert.match(rawBody, /writeStored\s*\(/);
  assert.match(rawBody, /setDirty\s*\(\s*true\s*\)/);
  assert.match(rawBody, /syncPush\s*\(/);

  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const scriptStart = html.indexOf("<script");
  assert.ok(scriptStart >= 0, "client script must exist");
  const script = html.slice(scriptStart);
  const stripped = strip(script);
  assert.equal(/function save\s*\(/.test(stripped), false, "function save must be gone");
  assert.match(script, /\bcreateSync\s*\(/, "client must wire createSync");
  assert.match(script, /var commit = sync\.commit/, "client must alias commit from sync");

  const bareSave = [...stripped.matchAll(/(?<![\w.])save\s*\(/g)];
  assert.equal(
    bareSave.length,
    0,
    "no bare save() calls remain; found: "
      + bareSave.slice(0, 5).map((m) => stripped.slice(m.index, m.index + 40).replace(/\s+/g, " ")).join(" | "),
  );
});
