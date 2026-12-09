/* Put six demo inventory movements back into the local seed, so the History
   page has more than one day to show.

   Why a script: `npm run db:copy` overwrites `test-data/shop-copy.json` with a
   fresh copy of the book, which has no demo movements. Running this after a
   copy gives the sandbox two day groups again without hand-editing JSON.

   What it adds (all PLA, all `receive`, role KMLabs):

     5 Dec 2026   Red +1,000 g   Black +750 g   White +600 g
     2 Nov 2026   Red   +800 g   Black +500 g   White +1,250 g

   Safe to run more than once: each movement has a fixed `mv-demo-…` id, and a
   row with that id is replaced rather than added again.

     node scripts/seed-inventory-history.mjs                 (test-data/shop-copy.json)
     node scripts/seed-inventory-history.mjs --file other.json

   The first run keeps the previous seed as `<file>.before-history`.

   This writes the seed file only. Load it with `npm run pg:fresh` (that reloads
   the sandbox and drops whatever it held), or restart `pg:dev`. */

import { readFile, writeFile, copyFile } from "node:fs/promises";
import { existsSync } from "node:fs";

function arg(name, fallback = "") {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const file = arg("--file", "test-data/shop-copy.json");

const raw = await readFile(file, "utf8").catch(() => "");
if (!raw.trim()) {
  console.error(`no seed at ${file} — run \`npm run db:copy\` first`);
  process.exit(1);
}

let parsed;
try {
  parsed = JSON.parse(raw);
} catch (e) {
  console.error(`${file} is not valid JSON: ${e.message}`);
  process.exit(1);
}

const payload = parsed.payload;
if (!payload || typeof payload !== "object") {
  console.error(`${file} has no payload`);
  process.exit(1);
}

const filaments = (payload.inputs && payload.inputs.filaments) || [];
const pla = filaments.find((f) => f && f.id === "pla");
if (!pla || !Array.isArray(pla.colors)) {
  console.error(`${file} has no PLA spool with colors; cannot pick demo colors`);
  process.exit(1);
}

const rows = [
  { day: "2026-12-05", time: [10, 15], color: "Red", grams: 1000 },
  { day: "2026-12-05", time: [11, 40], color: "Black", grams: 750 },
  { day: "2026-12-05", time: [15, 5], color: "White", grams: 600 },
  { day: "2026-11-02", time: [9, 30], color: "Red", grams: 800 },
  { day: "2026-11-02", time: [13, 20], color: "Black", grams: 500 },
  { day: "2026-11-02", time: [16, 45], color: "White", grams: 1250 },
];

const movements = rows.map((row, index) => {
  const color = pla.colors.find((c) => c && c.name === row.color);
  if (!color) {
    console.error(`PLA has no color named ${row.color}; nothing written`);
    process.exit(1);
  }
  const [year, month, day] = row.day.split("-").map(Number);
  const at = new Date(year, month - 1, day, row.time[0], row.time[1]).toISOString();
  return {
    id: "mv-demo-" + row.day + "-" + (index % 3 + 1),
    materialId: pla.id,
    colorId: color.id,
    materialName: pla.name,
    colorName: color.name,
    hex: color.hex,
    deltaGrams: row.grams,
    kind: "receive",
    role: "kmlabs",
    at,
  };
});

if (!payload.inventory || typeof payload.inventory !== "object") payload.inventory = {};
const inventory = payload.inventory;
if (!Array.isArray(inventory.movements)) inventory.movements = [];
if (!Array.isArray(inventory.skipped)) inventory.skipped = [];
if (typeof inventory.warnGrams !== "number") inventory.warnGrams = 250;

const demoIds = new Set(movements.map((m) => m.id));
inventory.movements = inventory.movements.filter((m) => !m || !demoIds.has(m.id));
inventory.movements.push(...movements);

const backup = file + ".before-history";
if (!existsSync(backup)) await copyFile(file, backup);

parsed.revision = (Number(parsed.revision) || 0) + 1;
await writeFile(file, JSON.stringify(parsed, null, 2) + "\n", "utf8");

console.log(`seed      : ${file}`);
console.log(`movements : ${inventory.movements.length} total (6 demo)`);
for (const m of movements) {
  console.log(`  ${m.at}  ${m.colorName.padEnd(6)} +${m.deltaGrams} g`);
}
console.log("");
console.log("run `npm run pg:fresh` to load it (this drops the sandbox's current data)");
