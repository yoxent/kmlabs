import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { statusTone } from "../lib/status-tone.mjs";

test("module exports statusTone and nothing else", async () => {
  const src = await readFile(new URL("../lib/status-tone.mjs", import.meta.url), "utf8");
  const exports = [...src.matchAll(/^export (?:async )?(?:function|const|let|var|class) ([A-Za-z0-9_$]+)/gm)]
    .map((m) => m[1])
    .sort();
  assert.deepEqual(exports, ["statusTone"]);
});

test("module reads no DOM, storage, or fetch", async () => {
  const src = await readFile(new URL("../lib/status-tone.mjs", import.meta.url), "utf8");
  const code = src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/"[^"]*"/g, '""')
    .replace(/'[^']*'/g, "''");
  assert.doesNotMatch(code, /\bdocument\b/);
  assert.doesNotMatch(code, /\bwindow\b/);
  assert.doesNotMatch(code, /\blocalStorage\b/);
  assert.doesNotMatch(code, /\bfetch\s*\(/);
});

test("status tones map the status words and ignore the kind argument", () => {
  for (const word of ["Fully Paid", "Paid", "Delivered", "Quote Sent", "Sent to buyer", "Done"]) {
    assert.equal(statusTone(word, "pay"), "on", word);
  }
  for (const word of ["Started", "DP paid", "In transit"]) {
    assert.equal(statusTone(word), "mid", word);
  }
  for (const word of ["Pending", "", null, "Booking"]) {
    assert.equal(statusTone(word, "delivery"), "off", String(word));
  }
});
