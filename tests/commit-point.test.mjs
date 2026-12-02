import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

function clientScript(html) {
  const i = html.indexOf("<script");
  assert.ok(i >= 0, "client script must exist");
  return html.slice(i);
}

function strip(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "")
    .replace(/(['"`])(?:\\.|(?!\1).)*\1/g, "''");
}

function commitBody(stripped) {
  const start = stripped.search(/function commit\s*\(/);
  assert.ok(start >= 0, "function commit must exist");
  const after = stripped.slice(start);
  const endRel = after.search(/\n  (?:async )?function /);
  assert.ok(endRel >= 0, "must find the end of commit");
  return after.slice(0, endRel);
}

test("commit is the only sync persistence entry point", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const script = clientScript(html);
  /* Mutator check needs the real string literal; strip() blanks all quotes. */
  const rawBody = commitBody(script.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, ""));
  assert.match(rawBody, /typeof\s+mutate\s*===\s*["']function["']/);
  assert.match(rawBody, /SYNC\.editGen\s*\+\+/);
  assert.match(rawBody, /writeStored\s*\(/);
  assert.match(rawBody, /setDirty\s*\(\s*true\s*\)/);
  assert.match(rawBody, /syncPush\s*\(/);

  const stripped = strip(script);
  assert.equal(/function save\s*\(/.test(stripped), false, "function save must be gone");

  const bareSave = [...stripped.matchAll(/(?<![\w.])save\s*\(/g)];
  assert.equal(
    bareSave.length,
    0,
    "no bare save() calls remain; found: "
      + bareSave.slice(0, 5).map((m) => stripped.slice(m.index, m.index + 40).replace(/\s+/g, " ")).join(" | "),
  );
});
