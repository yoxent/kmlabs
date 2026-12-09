/* `npm run pg:dev` with an optional port.

   Usage:
     npm run pg:dev               (3999)
     npm run pg:dev -- 4000
     npm run pg:dev -- 4000 --fresh

   Why this is a launcher and not another `--port` on the npm script: the script
   used to hardcode `--port 3999`, and scripts/pglite-dev.mjs keeps the first
   `--port` it sees, so a port typed after it was ignored. The port is decided
   here and handed to pglite-dev once.

   A port other than 3999 gets its own directory under `.pglite-dev/`, because
   Next keeps a lock in the directory it starts from. The rules for that live in
   scripts/pg-restart.mjs (`devArgs`) so `pg:dev` and `pg:restart` cannot
   disagree. Unlike `pg:restart`, this does not stop anything already listening.

   Anything else after the port, such as `--fresh`, goes to pglite-dev as typed.
   `--seed` and `--dir` are not overridable here: the first one pglite-dev sees
   wins, and these come first.
*/
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { devArgs, portFromArgs } from "./pg-restart.mjs";

/* The port may be a bare number or `--port <n>`. Both are removed from what is
   passed along, or pglite-dev would see a second, ignored `--port`. */
export function launchArgs(argv) {
  const port = portFromArgs(argv);
  const rest = [];
  const args = argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--port") {
      i += 1;
      continue;
    }
    if (/^\d+$/.test(args[i]) && Number(args[i]) === port) continue;
    rest.push(args[i]);
  }
  return { port, args: [...devArgs(port), ...rest] };
}

function invokedDirectly() {
  const entry = process.argv[1];
  return Boolean(entry) && import.meta.url === pathToFileURL(entry).href;
}

if (invokedDirectly()) {
  const { args } = launchArgs(process.argv);
  const child = spawn(
    process.execPath,
    [resolve("scripts/pglite-dev.mjs"), ...args],
    { stdio: "inherit" },
  );
  const forward = (signal) => child.kill(signal);
  process.on("SIGINT", () => forward("SIGINT"));
  process.on("SIGTERM", () => forward("SIGTERM"));
  child.on("exit", (code) => process.exit(code ?? 0));
}
