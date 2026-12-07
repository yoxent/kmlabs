import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { parseArgs, copyDirFor, pickPort, isFree } from "../scripts/e2e-copy.mjs";

/* The runner exists so two concurrent sessions can never share a port or a
   directory. These pin the parts that decide that. */

test("options are split from the playwright arguments", () => {
  const a = parseArgs(["e2e/x.spec.mjs", "--port", "3985", "--keep", "-g", "receive"]);
  assert.equal(a.port, 3985);
  assert.equal(a.keep, true);
  assert.deepEqual(a.rest, ["e2e/x.spec.mjs", "-g", "receive"]);
  assert.equal(parseArgs(["--port=3986"]).port, 3986);
  assert.equal(parseArgs(["e2e/x.spec.mjs"]).port, null);
});

test("the hand-run and default ports are refused, bad ports too", () => {
  assert.throws(() => parseArgs(["--port", "3999"]), /reserved/);
  assert.throws(() => parseArgs(["--port", "3998"]), /reserved/);
  assert.throws(() => parseArgs(["--port", "abc"]), /whole number/);
  assert.throws(() => parseArgs(["--port", "80"]), /1024/);
});

test("the directory is a function of the port alone", () => {
  assert.equal(copyDirFor(3981), ".pglite-e2e-3981");
  assert.throws(() => copyDirFor("3981; rm -rf"), /whole-number/);
});

test("pickPort skips a port someone is listening on", async () => {
  const held = createServer();
  await new Promise((r) => held.listen(0, r));
  const busy = held.address().port;
  try {
    assert.equal(await isFree(busy), false);
    const picked = await pickPort(busy, busy + 1);
    assert.equal(picked, busy + 1);
    await assert.rejects(() => pickPort(busy, busy), /no free port/);
  } finally {
    held.close();
  }
});
