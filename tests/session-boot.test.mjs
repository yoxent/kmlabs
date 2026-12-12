import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

/* The boot asks the server, once per page load, whether this device still holds
   a session. The cookie is HttpOnly, so that request is the only way to know.

   It used to accept one answer. A dev server compiling a route can drop a single
   request, and the page then showed the public order form to a device that was
   signed in all along — the session row was still there. Only 401/403 is the
   server's answer that the session is gone; anything else must be asked again.

   The blob is not importable, so this pins the shape of the code that runs. */
const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");

function block(start, end) {
  const from = html.indexOf(start);
  assert.ok(from >= 0, `webapp/index.html still has ${start}`);
  const to = html.indexOf(end, from);
  assert.ok(to > from, `webapp/index.html still has ${end} after ${start}`);
  return html.slice(from, to);
}

test("the boot session check retries, and only 401/403 counts as signed out", () => {
  const probe = block("async function sessionProbe()", "async function sessionAlive()");
  assert.match(probe, /attempt < 3/, "one dropped request is retried, not read as a sign-out");
  assert.match(probe, /res\.ok\) return "yes"/);
  assert.match(probe, /status === 401 \|\| res\.status === 403\) return "no"/);
  assert.match(probe, /return "unknown"/, "no answer at all is not the same as no session");
});

test("a boot that cannot reach the server shows the gate, not the public form", () => {
  const start = block("async function gateStart()", "var appBooted");
  assert.match(start, /var alive = await sessionProbe\(\)/);
  assert.match(start, /if \(alive === "no"\) \{/, "the public form is for a definite no");
  assert.match(
    start,
    /gateEl && !gateEl\.hidden\) return;/,
    "a Log in press that arrives during the check is not undone by it",
  );
  assert.match(start, /storeShow\(\);\s*return;/, "the form still shows when the visitor has not chosen the gate");
  assert.match(start, /gateShow\(\);\s*gateError\("Couldn't reach the shop/, "an unreachable server is named, not hidden");
  assert.doesNotMatch(start, /await sessionAlive\(\)/, "the boot reads the three-way answer");
});
