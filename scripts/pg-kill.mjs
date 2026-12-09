/* Stop whatever is listening on a port, and do not start a server.

   The port is required. Restart may assume 3999; this must not, or
   `npm run pg:kill` with no number would stop the sandbox `pg:dev` uses.
   The lookup and taskkill live in scripts/pg-restart.mjs so the two commands
   cannot drift apart.

   `all` stops every shop `npm run pg:list` shows, and nothing else. It is the
   same list on purpose, so what is printed is what is stopped. That includes
   the e2e copy, and a shop from another worktree, if either is up: a Playwright
   run in progress loses its server. Anything not on PGlite, such as
   `npm run dev`, is not on that list and is left alone.

   Usage:
     npm run pg:kill -- 4000
     npm run pg:kill -- all
*/
import { pathToFileURL } from "node:url";
import { freePort, portFromArgs } from "./pg-restart.mjs";
import { runningPgliteServers } from "./pg-list.mjs";

export function isKillAll(argv) {
  return argv.slice(2).some((arg) => arg.toLowerCase() === "all");
}

export async function killAll(list = runningPgliteServers, stop = freePort, log = console.log) {
  const servers = await list();
  if (servers.length === 0) {
    log("no PGlite servers are running");
    return [];
  }
  for (const server of servers) {
    log(server.port + "  " + server.dir);
    await stop(server.port);
  }
  return servers.map((server) => server.port);
}

export function killPortFromArgs(argv) {
  if (isKillAll(argv)) return killAll();
  return freePort(portFromArgs(argv, { required: true }));
}

function invokedDirectly() {
  const entry = process.argv[1];
  return Boolean(entry) && import.meta.url === pathToFileURL(entry).href;
}

if (invokedDirectly()) {
  await killPortFromArgs(process.argv);
}
