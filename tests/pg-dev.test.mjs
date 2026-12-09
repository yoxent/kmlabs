import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { launchArgs } from "../scripts/pg-dev.mjs";

/* The npm script used to say `--port 3999`, and pglite-dev reads the first
   `--port`, so a port typed after it did nothing. These pin that the launcher
   decides the port once and hands pglite-dev exactly one. */

const pkg = JSON.parse(await readFile("package.json", "utf8"));
const argv = (...rest) => ["node", "pg-dev.mjs", ...rest];
const portFlags = (args) => args.filter((arg) => arg === "--port");

test("pg:dev has no baked-in port", () => {
  assert.match(pkg.scripts["pg:dev"], /scripts\/pg-dev\.mjs/);
  assert.doesNotMatch(pkg.scripts["pg:dev"], /--port\b/);
});

test("blank runs 3999 in the directory pg:dev always used", () => {
  const { port, args } = launchArgs(argv());
  assert.equal(port, 3999);
  assert.deepEqual(args, ["--port", "3999", "--seed", "test-data/shop-copy.json"]);
});

test("a number runs that port in its own directory", () => {
  const { port, args } = launchArgs(argv("4000"));
  assert.equal(port, 4000);
  assert.deepEqual(args, [
    "--port", "4000",
    "--seed", "test-data/shop-copy.json",
    "--dir", ".pglite-dev/port-4000",
  ]);
});

test("--port <n> works and pglite-dev still sees one --port", () => {
  const { port, args } = launchArgs(argv("--port", "4000"));
  assert.equal(port, 4000);
  assert.equal(portFlags(args).length, 1);
  assert.equal(args[args.indexOf("--port") + 1], "4000");
});

test("other flags pass through after the port", () => {
  const { args } = launchArgs(argv("4000", "--fresh"));
  assert.equal(portFlags(args).length, 1);
  assert.equal(args.at(-1), "--fresh");
  assert.ok(!args.includes("4000") || args[args.indexOf("--port") + 1] === "4000");
  assert.equal(args.filter((arg) => arg === "4000").length, 1);
});

test("a bad port is refused rather than started", () => {
  assert.throws(() => launchArgs(argv("99999")), /1 to 65535/);
});
