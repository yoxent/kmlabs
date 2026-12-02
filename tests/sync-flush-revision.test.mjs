import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("syncFlushOnUnload posts the same baseRevision as sendState", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const start = html.indexOf("function syncFlushOnUnload()");
  assert.ok(start >= 0, "syncFlushOnUnload must exist");
  const sendStart = html.indexOf("async function sendState(");
  assert.ok(sendStart >= 0, "sendState must exist");

  /* Body ends at the next two-space function declaration (same cut the plan uses). */
  const afterFlush = html.slice(start + "function syncFlushOnUnload()".length);
  const flushEndRel = afterFlush.search(/\n  (?:async )?function /);
  assert.ok(flushEndRel >= 0, "must find the end of syncFlushOnUnload");
  const flushBody = afterFlush.slice(0, flushEndRel);

  assert.match(
    flushBody,
    /baseRevision:\s*SYNC\.revision\s*===\s*null\s*\?\s*0\s*:\s*SYNC\.revision/,
    "unload flush must claim the same revision sendState claims",
  );

  const afterSend = html.slice(sendStart + "async function sendState(".length);
  const sendEndRel = afterSend.search(/\n  (?:async )?function /);
  assert.ok(sendEndRel >= 0, "must find the end of sendState");
  const sendBody = afterSend.slice(0, sendEndRel);
  assert.match(
    sendBody,
    /baseRevision:\s*SYNC\.revision\s*===\s*null\s*\?\s*0\s*:\s*SYNC\.revision/,
    "sendState still posts baseRevision (unload must stay aligned)",
  );
});
