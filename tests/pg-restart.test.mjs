import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { devArgs, pidsOnPort, portFromArgs } from "../scripts/pg-restart.mjs";

/* Importing the module must not start a server. These cover the two mistakes
   that broke a hardcoded `--port 3999` script: the port has to be the one that
   is passed, and a second copy needs its own directory. */

const pkg = JSON.parse(await readFile("package.json", "utf8"));

test("pg:restart does not bake in a port", () => {
  assert.match(pkg.scripts["pg:restart"], /scripts\/pg-restart\.mjs/);
  assert.doesNotMatch(pkg.scripts["pg:restart"], /--port\b/,
    "a hardcoded --port is what makes the pg:dev script ignore a later one");
});

test("no port means 3999, and a number or --port is honored", () => {
  assert.equal(portFromArgs(["node", "pg-restart.mjs"]), 3999);
  assert.equal(portFromArgs(["node", "pg-restart.mjs", "4000"]), 4000);
  assert.equal(portFromArgs(["node", "pg-restart.mjs", "--port", "4000"]), 4000);
  assert.throws(() => portFromArgs(["node", "pg-restart.mjs", "0"]), /1 to 65535/);
});

test("3999 reuses the pg:dev directory and any other port gets its own", () => {
  assert.deepEqual(devArgs(3999), ["--port", "3999", "--seed", "test-data/shop-copy.json"]);
  assert.deepEqual(devArgs(4000), [
    "--port", "4000",
    "--seed", "test-data/shop-copy.json",
    "--dir", ".pglite-dev/port-4000",
  ]);
});

test("pg:kill requires a port and does not assume 3999", async () => {
  assert.match(pkg.scripts["pg:kill"], /scripts\/pg-kill\.mjs/);
  assert.doesNotMatch(pkg.scripts["pg:kill"], /--port\b/,
    "a hardcoded --port would ignore the number passed after --");
  const kill = await readFile("scripts/pg-kill.mjs", "utf8");
  assert.match(kill, /freePort/, "it has to use the same stop as pg:restart");
  assert.match(kill, /required:\s*true/);
  assert.throws(
    () => portFromArgs(["node", "pg-kill.mjs"], { required: true }),
    /pass a port/,
  );
});

test("pg:kill -- all stops exactly the shops pg:list shows", async () => {
  const { isKillAll, killAll } = await import("../scripts/pg-kill.mjs");
  assert.equal(isKillAll(["node", "pg-kill.mjs", "all"]), true);
  assert.equal(isKillAll(["node", "pg-kill.mjs", "ALL"]), true);
  assert.equal(isKillAll(["node", "pg-kill.mjs", "4000"]), false);
  assert.equal(isKillAll(["node", "pg-kill.mjs"]), false);

  const stopped = [];
  const lines = [];
  const servers = [{ port: 3999, dir: "a" }, { port: 4000, dir: "b" }];
  const ports = await killAll(async () => servers, async (port) => { stopped.push(port); }, (line) => lines.push(line));
  assert.deepEqual(stopped, [3999, 4000]);
  assert.deepEqual(ports, [3999, 4000]);

  stopped.length = 0;
  assert.deepEqual(await killAll(async () => [], async (port) => { stopped.push(port); }, (line) => lines.push(line)), []);
  assert.deepEqual(stopped, [], "an empty list stops nothing");
  assert.equal(lines.at(-1), "no PGlite servers are running");
});

test("a listening pid is taken from the local port, not a longer one", () => {
  const text = [
    "  TCP    127.0.0.1:39990        0.0.0.0:0              LISTENING       1111",
    "  TCP    127.0.0.1:3999         0.0.0.0:0              TIME_WAIT       2222",
    "  TCP    127.0.0.1:3999         0.0.0.0:0              LISTENING       3680",
    "  TCP    [::1]:3999             [::]:0                 LISTENING       3680",
  ].join("\n");
  assert.deepEqual(pidsOnPort(text, 3999), ["3680"]);
  assert.deepEqual(pidsOnPort(text, 39990), ["1111"]);
});
