import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { formatPgliteServers, pgliteServers } from "../scripts/pg-list.mjs";

/* The listener is start-server.js, and it also binds an ephemeral port. Listing
   every listening socket would print that port as a second shop. A plain
   `next dev` has the same shape and must stay off the list: that is the live
   shop. */

const pkg = JSON.parse(await readFile("package.json", "utf8"));

const netstat = [
  "  TCP    0.0.0.0:3999           0.0.0.0:0              LISTENING       10448",
  "  TCP    [::]:3999              [::]:0                 LISTENING       10448",
  "  TCP    127.0.0.1:58607        0.0.0.0:0              LISTENING       10448",
  "  TCP    0.0.0.0:4000           0.0.0.0:0              LISTENING       34136",
  "  TCP    0.0.0.0:3000           0.0.0.0:0              LISTENING       900",
  "  TCP    0.0.0.0:3977           0.0.0.0:0              LISTENING       41032",
].join("\n");

const processes = [
  {
    pid: "47780",
    ppid: "1",
    commandLine: "node scripts/pglite-dev.mjs --port 3999 --seed test-data/shop-copy.json",
  },
  {
    pid: "52996",
    ppid: "47780",
    commandLine: "C:\\nvm4w\\nodejs\\node.exe E:\\Projects\\Web\\kmlabs\\node_modules\\next\\dist\\bin\\next dev --port 3999",
  },
  {
    pid: "10448",
    ppid: "52996",
    commandLine: "C:\\nvm4w\\nodejs\\node.exe E:\\Projects\\Web\\kmlabs\\node_modules\\next\\dist\\server\\lib\\start-server.js",
  },
  {
    pid: "36516",
    ppid: "2",
    commandLine: "C:\\nvm4w\\nodejs\\node.exe E:\\Projects\\Web\\kmlabs\\scripts\\pglite-dev.mjs --port 4000 --seed test-data/shop-copy.json --dir .pglite-dev/port-4000",
  },
  {
    pid: "48080",
    ppid: "36516",
    commandLine: "C:\\nvm4w\\nodejs\\node.exe E:\\Projects\\Web\\kmlabs\\node_modules\\next\\dist\\bin\\next dev --port 4000",
  },
  { pid: "34136", ppid: "48080", commandLine: "start-server.js" },
  {
    pid: "800",
    ppid: "3",
    commandLine: "node E:\\Projects\\Web\\kmlabs\\node_modules\\next\\dist\\bin\\next dev --port 3000",
  },
  { pid: "900", ppid: "800", commandLine: "start-server.js" },
  {
    pid: "51968",
    ppid: "4",
    commandLine: "node scripts/pglite-dev.mjs --port 3977 --dir .pglite-e2e --seed test-data/shop-copy.json",
  },
  {
    pid: "43756",
    ppid: "51968",
    commandLine: "C:\\nvm4w\\nodejs\\node.exe E:\\Projects\\Web\\kmlabs-inventory\\node_modules\\next\\dist\\bin\\next dev --port 3977",
  },
  { pid: "41032", ppid: "43756", commandLine: "start-server.js" },
];

test("pg:list has no baked-in port", () => {
  assert.match(pkg.scripts["pg:list"], /scripts\/pg-list\.mjs/);
  assert.doesNotMatch(pkg.scripts["pg:list"], /--port\b/);
});

test("only a listening pglite-dev port is a shop", () => {
  assert.deepEqual(pgliteServers({ netstatText: netstat, processes }), [
    {
      port: 3977,
      url: "http://localhost:3977",
      dir: "E:\\Projects\\Web\\kmlabs-inventory\\.pglite-e2e",
    },
    {
      port: 3999,
      url: "http://localhost:3999",
      dir: "E:\\Projects\\Web\\kmlabs\\.pglite-dev",
    },
    {
      port: 4000,
      url: "http://localhost:4000",
      dir: "E:\\Projects\\Web\\kmlabs\\.pglite-dev\\port-4000",
    },
  ]);
});

test("a pglite-dev process that is not listening is left out", () => {
  const idle = [{
    pid: "1",
    ppid: "0",
    commandLine: "node scripts/pglite-dev.mjs --port 3999",
  }];
  assert.deepEqual(pgliteServers({ netstatText: "", processes: idle }), []);
  assert.equal(formatPgliteServers([]), "no PGlite servers are running");
});
