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
import { createServer } from "node:net";
import { busyOn, busySentence, portIsFree } from "../e2e/port.mjs";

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
