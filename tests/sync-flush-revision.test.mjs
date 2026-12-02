import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("syncFlushOnUnload posts the same baseRevision as sendState", async () => {
  const src = await readFile(new URL("../lib/sync.mjs", import.meta.url), "utf8");
  const start = src.indexOf("function syncFlushOnUnload()");
  assert.ok(start >= 0, "syncFlushOnUnload must exist in lib/sync.mjs");
  const sendStart = src.indexOf("async function sendState(");
  assert.ok(sendStart >= 0, "sendState must exist in lib/sync.mjs");

  /* Body ends at the next function declaration at the same indent. */
  const afterFlush = src.slice(start + "function syncFlushOnUnload()".length);
  const flushEndRel = afterFlush.search(/\n    (?:async )?function /);
  assert.ok(flushEndRel >= 0, "must find the end of syncFlushOnUnload");
  const flushBody = afterFlush.slice(0, flushEndRel);

  assert.match(
    flushBody,
    /baseRevision:\s*SYNC\.revision\s*===\s*null\s*\?\s*0\s*:\s*SYNC\.revision/,
    "unload flush must claim the same revision sendState claims",
  );

  const afterSend = src.slice(sendStart + "async function sendState(".length);
  const sendEndRel = afterSend.search(/\n    (?:async )?function /);
  assert.ok(sendEndRel >= 0, "must find the end of sendState");
  const sendBody = afterSend.slice(0, sendEndRel);
  assert.match(
    sendBody,
    /baseRevision:\s*SYNC\.revision\s*===\s*null\s*\?\s*0\s*:\s*SYNC\.revision/,
    "sendState still posts baseRevision (unload must stay aligned)",
  );
});
