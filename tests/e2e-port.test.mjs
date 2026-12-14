/* The e2e wrapper's port rule: a port is free only when no client reaches it on
   either family.

   Why the test exists: the first version probed `127.0.0.1` only. `localhost`
   resolves to `::1` first on this machine, so a leftover listening on `[::1]`
   looked free, the run took the port, Playwright's readiness check passed
   against that leftover, and the browser was later refused
   (`net::ERR_CONNECTION_REFUSED`) at the first navigation. Each case below binds
   one family and asks the rule: the `::1` case is the one that went red before
   the rule was widened. */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:net";
import { busyOn, busySentence, isOwnServerLoss, portIsFree, serverGoneError } from "../e2e/port.mjs";

/* A listener on one address, and the port it took. */
function listen(host) {
  return new Promise((resolve, reject) => {
    const server = createServer((socket) => socket.end());
    server.once("error", reject);
    server.listen(0, host, () => resolve({ server, port: server.address().port }));
  });
}

const close = (server) => new Promise((resolve) => server.close(resolve));

test("an IPv6 listener is not free, even though 127.0.0.1 is", async (t) => {
  let held;
  try {
    held = await listen("::1");
  } catch {
    t.skip("this machine has no IPv6 loopback");
    return;
  }
  try {
    assert.equal(await portIsFree(held.port), false, "[::1] is taken, so the port is not free");
    assert.deepEqual(await busyOn(held.port), ["::1"], "the busy address is named");
    assert.match(await busySentence(held.port), /::1/, "the sentence names the address");
  } finally {
    await close(held.server);
  }
});

test("an IPv4 listener is not free either", async () => {
  const held = await listen("127.0.0.1");
  try {
    assert.equal(await portIsFree(held.port), false);
    assert.deepEqual(await busyOn(held.port), ["127.0.0.1"]);
  } finally {
    await close(held.server);
  }
});

test("a port with nothing on it is free, and both families say so", async () => {
  const held = await listen("127.0.0.1");
  const port = held.port;
  await close(held.server);
  assert.deepEqual(await busyOn(port), [], "nothing answers after the listener closed");
  assert.equal(await portIsFree(port), true, "both wildcards bind");
});

/* A refusal from the run's own server must say so. The bare Playwright error names
   neither the server nor the reason, and the reason is in the run's `[WebServer]`
   lines. */
test("a refusal on a port nothing answers says the run's own server went away", async () => {
  const held = await listen("127.0.0.1");
  const port = held.port;
  await close(held.server);
  const refused = new Error(
    `page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:${port}/\nCall log:\n  - navigating`,
  );
  const said = await serverGoneError(refused, port);
  assert.ok(said, "a refusal on a free port is the run's server going away");
  assert.match(said.message, new RegExp(`own server on :${port} went away`));
  assert.match(said.message, /\[WebServer\]/, "it points at the run's own server lines");
  assert.match(said.message, /ERR_CONNECTION_REFUSED/, "it keeps the browser's word");
  assert.equal(said.cause, refused, "the original error rides along as the cause");

  /* Something still answering is not this run's server dying: the refusal came
     from somewhere else, so the original error stands. */
  const busy = await listen("127.0.0.1");
  try {
    assert.equal(await serverGoneError(refused, busy.port), null);
  } finally {
    await close(busy.server);
  }

  /* Any other error is left exactly as it was. */
  assert.equal(await serverGoneError(new Error("Timeout 30000ms exceeded"), port), null);
});

/* One death, one failure: the page fixture drops a console error that is the run's
   server dying, because a refused navigation has already failed the test with the
   sentence that names it. Which errors are that death is a reading of the page's
   words, so it is pinned here with the port rule — and so is the fact that nothing
   else is excused. */
test("only an error that names this port, or its HMR socket, is the server's death", () => {
  const port = 4010;
  /* The message a killed dev server actually produced, five times, in this
     checkout (Turbopack's socket). */
  assert.equal(
    isOwnServerLoss(
      "WebSocket connection to 'ws://localhost:4010/_next/hmr?id=MJHnV9mp038nnyPwmWBTo' failed: "
      + "Error in connection establishment: net::ERR_CONNECTION_REFUSED",
      port,
    ),
    true,
    "the HMR socket's refusal is this port's death",
  );
  assert.equal(
    isOwnServerLoss("WebSocket connection to 'ws://localhost:4010/_next/webpack-hmr' failed", port),
    true,
    "webpack's HMR path is the same socket",
  );
  assert.equal(
    isOwnServerLoss(`Failed to load resource: net::ERR_CONNECTION_REFUSED http://localhost:4010/api/state`, port),
    true,
    "a refused request to this port is the same death",
  );
  assert.equal(
    isOwnServerLoss("WebSocket connection to 'ws://localhost/_next/hmr' failed", port),
    true,
    "the HMR socket belongs to the run's server whatever its address says",
  );
  assert.equal(
    isOwnServerLoss("WebSocket connection to 'ws://localhost:4011/_next/x' failed", port),
    false,
    "another port is another server",
  );
  assert.equal(isOwnServerLoss("http://localhost:40101/api/state", port), false, "40101 is not 4010");
  assert.equal(
    isOwnServerLoss("TypeError: cannot read properties of undefined (reading 'x')", port),
    false,
    "an app's own page error is never the death",
  );
});

/* The fixture must ask the port before it excuses anything, and must still assert
   the errors it kept. Read the source, because the shape is the safety: a probe
   that ran without the port check would hide a live shop's HMR error. */
test("the page fixture checks the port before it folds the death, and keeps every other error", async () => {
  const src = await readFile(new URL("../e2e/fixtures.mjs", import.meta.url), "utf8");
  assert.match(src, /isOwnServerLoss/, "the death rule comes from e2e/port.mjs");
  assert.match(src, /import \{[^}]*\bisOwnServerLoss\b[^}]*\bserverIsGone\b[^}]*\} from "\.\/port\.mjs"/);
  assert.match(src, /const gone = await serverIsGone\(port\);/, "the port is asked first");
  assert.match(src, /expect\(kept,/, "the errors that are not the death are still asserted");
  assert.match(
    src,
    /testInfo\.status === "passed"/,
    "a test that already failed keeps its one failure instead of a second sentence",
  );
});

/* The rule is only worth one copy. The wrapper used to hold its own probe, and a
   probe is a server plus a `listen` call: either one coming back means a second
   rule that can drift to IPv4 only. Read the source, because the drift is a
   shape, not a behaviour a run can show. */
test("the e2e wrapper asks e2e/port.mjs for the port rule, and keeps no probe of its own", async () => {
  const script = await readFile(new URL("../scripts/e2e.mjs", import.meta.url), "utf8");
  assert.match(
    script,
    /import \{[^}]*\bportIsFree\b[^}]*\} from "\.\.\/e2e\/port\.mjs"/,
    "the wrapper imports the rule from e2e/port.mjs",
  );
  assert.match(
    script,
    /import \{[^}]*\bbusySentence\b[^}]*\} from "\.\.\/e2e\/port\.mjs"/,
    "the busy-port sentence comes from the same module",
  );
  assert.match(
    script,
    /const freePort = \(port\) => portIsFree\(port\);/,
    "the wrapper's free-port question is the module's answer",
  );
  assert.doesNotMatch(script, /from "node:net"/, "no second probe: node:net is not imported");
  assert.doesNotMatch(script, /\.listen\(/, "no second probe: nothing binds a port here");
});
