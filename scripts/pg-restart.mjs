/* Free a port, then start the in-memory shop on it.

   `npm run pg:dev -- 4000` starts a shop on a port but stops nothing. This script
   frees the port first. Both go through scripts/pg-dev.mjs's rules (`devArgs`),
   not the old hardcoded `--port 3999`, which pglite-dev read before any later one.

   Ctrl+C is also the wrong tool: it only reaches the terminal that owns the
   server. The listener is found with `netstat` and stopped with `taskkill /T /F`,
   which is the same sequence the rest of this repo uses to free a port.

   A port other than 3999 gets its own directory under `.pglite-dev/`. Next keeps
   a lock in the directory it was started from, so a second server in the default
   `.pglite-dev` copy is refused. That parent directory is already gitignored.

   Stopping the server drops the in-memory database. The start below always
   passes `--seed`, so the shop comes back from test-data/shop-copy.json.

   Usage:
     npm run pg:restart -- 4000
     npm run pg:restart            (3999)
*/
import { execFile, spawn } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/* `required` is for pg:kill. Restart may assume 3999; kill must not, or a bare
   `npm run pg:kill` would stop the sandbox pg:dev uses. */
export function portFromArgs(argv, options = {}) {
  const args = argv.slice(2);
  const flag = args.indexOf("--port");
  const raw = flag >= 0 && args[flag + 1] ? args[flag + 1] : args.find((arg) => /^\d+$/.test(arg));
  if (raw == null) {
    if (options.required) throw new Error("pass a port: npm run pg:kill -- 4000");
    return 3999;
  }
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("port must be an integer from 1 to 65535, got " + raw);
  }
  return port;
}

/* 3999 keeps the directory `pg:dev` already uses. Any other port must not share
   it, or Next refuses to start. */
export function devArgs(port) {
  const args = ["--port", String(port), "--seed", "test-data/shop-copy.json"];
  if (port !== 3999) args.push("--dir", ".pglite-dev/port-" + port);
  return args;
}

/* `netstat -ano` pads columns with spaces. The local address is the second
   field and the pid is the last. Match the port after the final colon so
   :39990 is not treated as :3999. */
export function pidsOnPort(netstatText, port) {
  const want = String(port);
  const pids = new Set();
  for (const line of String(netstatText).split(/\r?\n/)) {
    if (!/\bLISTENING\b/.test(line)) continue;
    const parts = line.trim().split(/\s+/);
    if (parts.length < 5) continue;
    const local = parts[1];
    const at = local.lastIndexOf(":");
    if (at < 0 || local.slice(at + 1) !== want) continue;
    const pid = parts[parts.length - 1];
    if (/^\d+$/.test(pid) && pid !== "0") pids.add(pid);
  }
  return [...pids];
}

async function listeningPids(port) {
  const { stdout } = await execFileAsync("netstat", ["-ano"], { windowsHide: true });
  return pidsOnPort(stdout, port);
}

export async function freePort(port) {
  const pids = await listeningPids(port);
  if (pids.length === 0) {
    console.log(":" + port + " is already free");
    return;
  }
  for (const pid of pids) {
    console.log("stopping pid " + pid + " on :" + port);
    await execFileAsync("taskkill", ["/PID", pid, "/T", "/F"], { windowsHide: true });
  }
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    if ((await listeningPids(port)).length === 0) {
      console.log(":" + port + " is free");
      return;
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 200));
  }
  throw new Error(":" + port + " is still listening after taskkill");
}

function invokedDirectly() {
  const entry = process.argv[1];
  return Boolean(entry) && import.meta.url === pathToFileURL(entry).href;
}

if (invokedDirectly()) {
  const port = portFromArgs(process.argv);
  await freePort(port);
  const child = spawn(
    process.execPath,
    [resolve("scripts/pglite-dev.mjs"), ...devArgs(port)],
    { stdio: "inherit" },
  );
  const forward = (signal) => child.kill(signal);
  process.on("SIGINT", () => forward("SIGINT"));
  process.on("SIGTERM", () => forward("SIGTERM"));
  child.on("exit", (code) => process.exit(code ?? 0));
}
