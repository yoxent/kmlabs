/* Measures what one judged shell command costs the agent, and what the guards add.

   Why this exists: the numbers in README.md's guard section were taken by hand, and a
   hand-taken figure rots. Run this after touching a guard, the adapter or the worker:

     npm run bench:guards          # 9 runs per arm, medians
     npm run bench:guards -- 21    # more runs when the machine is busy

   Arms, interleaved run by run so machine load hits all of them:
     adapter  the Freebuff hook, end to end
     floor    the same file with the judges removed — Node plus reading the payload,
              which is the part no guard change can shrink
     four     four spawned guards in turn, the shape `.cursor/hooks.json` used before
              the single entry, and what the adapter itself spawned before it called
              the judges in-process
     cursor   Cursor's one `beforeShellExecution` entry, end to end

   A median of odd-numbered runs, because one scheduled task on a loaded machine moves a
   single run by hundreds of milliseconds. Read the ratio, not the absolute: the same
   measurement has printed 74 ms and 196 ms for the adapter on different afternoons. */

import { spawnSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HOOKS = join(REPO, ".cursor", "hooks");
const ADAPTER = join(HOOKS, "freebuff-guards.mjs");
const CURSOR = join(HOOKS, "cursor-guards.mjs");
const FLOOR = join(HOOKS, ".bench-floor.mjs");
const GUARDS = ["guard-live-db.mjs", "guard-file-rewrite.mjs", "guard-destructive-git.mjs", "guard-junction-delete.mjs"];

const runs = Number(process.argv[2]) || 9;
const commands = ["npm test", "git status --porcelain", "cat README.md > README.md"];

/* The floor is the adapter with its one call to the judges replaced by an empty array.
   That is the cost of Node starting and the payload being read, nothing else. */
const source = readFileSync(ADAPTER, "utf8").replace(/\r\n/g, "\n");
const call = /const answers = await askAll\([\s\S]*?\);\n/;
if (!call.test(source)) throw new Error("the adapter no longer calls askAll(...); update this bench");
writeFileSync(FLOOR, source.replace(call, "const answers = [];\n"), "utf8");

const payload = (command) => JSON.stringify({ tool_name: "Bash", cwd: REPO, tool_input: { command } });

function time(hookPath, command) {
  const started = process.hrtime.bigint();
  spawnSync(process.execPath, [hookPath], { input: payload(command), encoding: "utf8", cwd: REPO });
  return Number(process.hrtime.bigint() - started) / 1e6;
}

/* Four processes, one per guard, the way `.cursor/hooks.json` used to start them. */
function fourSpawns(command) {
  const started = process.hrtime.bigint();
  for (const guard of GUARDS) {
    spawnSync(process.execPath, [join(HOOKS, guard)], {
      input: JSON.stringify({ command, cwd: REPO }),
      encoding: "utf8",
      cwd: REPO,
    });
  }
  return Number(process.hrtime.bigint() - started) / 1e6;
}

const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const means = { adapter: 0, floor: 0, domain: 0, cursor: 0 };

try {
  for (const command of commands) {
    const adapter = [];
    const floor = [];
    const domain = [];
    const cursor = [];
    for (let i = 0; i < runs; i += 1) {
      adapter.push(time(ADAPTER, command));
      floor.push(time(FLOOR, command));
      domain.push(fourSpawns(command));
      cursor.push(time(CURSOR, command));
    }
    means.adapter += median(adapter);
    means.floor += median(floor);
    means.domain += median(domain);
    means.cursor += median(cursor);
    console.log(
      `${command.padEnd(29)} adapter ${median(adapter).toFixed(0).padStart(4)}`
        + `  floor ${median(floor).toFixed(0).padStart(4)}`
        + `  four spawns ${median(domain).toFixed(0).padStart(4)}`
        + `  cursor ${median(cursor).toFixed(0).padStart(4)} ms`,
    );
  }
} finally {
  rmSync(FLOOR, { force: true });
}

const n = commands.length;
console.log(
  `${"mean of medians".padEnd(29)} adapter ${(means.adapter / n).toFixed(0).padStart(4)}`
    + `  floor ${(means.floor / n).toFixed(0).padStart(4)}`
    + `  four spawns ${(means.domain / n).toFixed(0).padStart(4)}`
    + `  cursor ${(means.cursor / n).toFixed(0).padStart(4)} ms`,
);
console.log(`the guards cost ${((means.adapter - means.floor) / n).toFixed(0)} ms over the floor`);
