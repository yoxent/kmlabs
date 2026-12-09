/* List the local shops running on in-memory PGlite.

   A shop is a `scripts/pglite-dev.mjs` process whose `--port` is actually
   listening. That is the whole test: `npm run dev` is Next as well, and it
   must not show up here, because that one uses the live database.

   The process that binds the port is not pglite-dev itself. It is
   `next/dist/server/lib/start-server.js`, two generations down, and that
   process also listens on an ephemeral port. Reporting every listening socket
   would print those as if they were shops. The port on the pglite-dev command
   is the shop; the others are not.

   Usage:
     npm run pg:list
*/
import { execFile } from "node:child_process";
import { win32 } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/* Same column rules as scripts/pg-restart.mjs: local address is the second
   field, pid is the last, and the port is the text after the final colon. */
export function listeningSockets(netstatText) {
  const rows = [];
  for (const line of String(netstatText).split(/\r?\n/)) {
    if (!/\bLISTENING\b/.test(line)) continue;
    const parts = line.trim().split(/\s+/);
    if (parts.length < 5) continue;
    const local = parts[1];
    const at = local.lastIndexOf(":");
    if (at < 0) continue;
    const port = local.slice(at + 1);
    const pid = parts[parts.length - 1];
    if (!/^\d+$/.test(port) || !/^\d+$/.test(pid) || pid === "0") continue;
    rows.push({ port, pid });
  }
  return rows;
}

export function portFromCommand(commandLine) {
  const match = String(commandLine).match(/--port\s+(\d+)/);
  return match ? Number(match[1]) : null;
}

export function dirFromCommand(commandLine) {
  const match = String(commandLine).match(/--dir\s+(\S+)/);
  return match ? match[1].replace(/^"|"$/g, "") : ".pglite-dev";
}

/* An absolute `scripts\pglite-dev.mjs` names the repo. A relative one
   (`node scripts/pglite-dev.mjs`) does not, so the next binary further down
   the tree is the fallback: its path runs through that repo's node_modules. */
export function repoRootFromCommand(commandLine) {
  const text = String(commandLine);
  const script = text.match(/([A-Za-z]:[\\/](?:[^"\s]+[\\/])*)scripts[\\/]pglite-dev\.mjs/);
  if (script) return script[1].replace(/[\\/]$/, "");
  const next = text.match(/([A-Za-z]:[\\/](?:[^"\s]+[\\/])*)node_modules[\\/]next[\\/]/);
  if (next) return next[1].replace(/[\\/]$/, "");
  return "";
}

function childrenByParent(processes) {
  const children = new Map();
  for (const proc of processes) {
    const parent = String(proc.ppid);
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(String(proc.pid));
  }
  return children;
}

function treeListensOn(pid, port, children, portsByPid) {
  const want = String(port);
  const stack = [String(pid)];
  const seen = new Set();
  while (stack.length) {
    const current = stack.pop();
    if (seen.has(current)) continue;
    seen.add(current);
    if (portsByPid.get(current)?.has(want)) return true;
    for (const child of children.get(current) || []) stack.push(child);
  }
  return false;
}

function rootFor(proc, processes) {
  const own = repoRootFromCommand(proc.commandLine);
  if (own) return own;
  for (const other of processes) {
    const root = repoRootFromCommand(other.commandLine);
    if (root && descendantIds(proc.pid, processes).has(String(other.pid))) return root;
  }
  return "";
}

function descendantIds(pid, processes) {
  const children = childrenByParent(processes);
  const ids = new Set();
  const stack = [...(children.get(String(pid)) || [])];
  while (stack.length) {
    const current = stack.pop();
    if (ids.has(current)) continue;
    ids.add(current);
    for (const child of children.get(current) || []) stack.push(child);
  }
  return ids;
}

export function displayDir(root, dir) {
  if (/^[A-Za-z]:[\\/]/.test(dir) || dir.startsWith("\\\\")) return dir;
  if (!root) return dir;
  return win32.normalize(win32.join(root, dir));
}

export function pgliteServers({ netstatText, processes }) {
  const portsByPid = new Map();
  for (const socket of listeningSockets(netstatText)) {
    if (!portsByPid.has(socket.pid)) portsByPid.set(socket.pid, new Set());
    portsByPid.get(socket.pid).add(socket.port);
  }
  const children = childrenByParent(processes);
  const rows = [];
  const seen = new Set();
  for (const proc of processes) {
    if (!/pglite-dev\.mjs/.test(proc.commandLine || "")) continue;
    const port = portFromCommand(proc.commandLine);
    if (port == null) continue;
    if (!treeListensOn(proc.pid, port, children, portsByPid)) continue;
    const dir = displayDir(rootFor(proc, processes), dirFromCommand(proc.commandLine));
    const key = port + "\0" + dir;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ port, url: "http://localhost:" + port, dir });
  }
  rows.sort((a, b) => a.port - b.port || a.dir.localeCompare(b.dir));
  return rows;
}

export function formatPgliteServers(rows) {
  if (rows.length === 0) return "no PGlite servers are running";
  return rows.map((row) => row.port + "  " + row.url + "  " + row.dir).join("\n");
}

async function processTable() {
  const { stdout } = await execFileAsync(
    "powershell",
    [
      "-NoProfile",
      "-Command",
      "Get-CimInstance Win32_Process -Filter \"Name = 'node.exe'\" | Select-Object ProcessId,ParentProcessId,CommandLine | ConvertTo-Json -Compress",
    ],
    { windowsHide: true, maxBuffer: 32 * 1024 * 1024 },
  );
  const parsed = JSON.parse(stdout || "[]");
  const list = Array.isArray(parsed) ? parsed : [parsed];
  return list.filter(Boolean).map((proc) => ({
    pid: String(proc.ProcessId),
    ppid: String(proc.ParentProcessId),
    commandLine: proc.CommandLine || "",
  }));
}

/* Shared with `pg:kill -- all`, so both name the same set of shops. */
export async function runningPgliteServers() {
  const { stdout } = await execFileAsync("netstat", ["-ano"], { windowsHide: true });
  return pgliteServers({ netstatText: stdout, processes: await processTable() });
}

function invokedDirectly() {
  const entry = process.argv[1];
  return Boolean(entry) && import.meta.url === pathToFileURL(entry).href;
}

if (invokedDirectly()) {
  console.log(formatPgliteServers(await runningPgliteServers()));
}
