/* Point every quote that has no rate slot at one saved slot.

   Why this exists: quotes saved before the rate-slot library existed name no slot,
   so the quotation toolbar reads "Not chosen" even though they were priced at what
   the shop now calls Initial Rate. This assigns them, so the basis is visible
   rather than implied.

   It never touches a quote that already names a slot. That one was chosen
   deliberately, and re-pointing it would move a recorded cost nobody asked to move.

   The recorded cost is not rewritten either. Assigning a slot says which rates an
   order is costed at from now on; it does not restate what it cost. The report
   prints, per quote, whether the slot agrees with the recorded figure, so a
   disagreement is visible before anything is written.

     node scripts/assign-rate-set.mjs --url http://localhost:3999 --code test --slot "Initial Rate"
     node scripts/assign-rate-set.mjs --url http://localhost:3999 --code test --slot "Initial Rate" --apply

   It goes through the running app's own read and write endpoints rather than the
   database, so every merge that protects products, quotes and the slot library
   still applies, and the revision check refuses a write that raced another device.
   Requires --apply to write; without it this only reports. */

import { pieceCost, deriveRates } from "../lib/shop-model.mjs";

function arg(name, fallback = "") {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const apply = process.argv.includes("--apply");
const base = arg("--url", "http://localhost:3999").replace(/\/+$/, "");
const code = arg("--code");
const wanted = arg("--slot");

if (!wanted || !code) {
  console.error('usage: assign-rate-set.mjs --url <origin> --code <access code> --slot "<slot name>" [--apply]');
  process.exit(1);
}

const headers = { "content-type": "application/json", "x-kmlabs-code": code };

const readRes = await fetch(`${base}/api/state`, { headers });
if (!readRes.ok) {
  console.error(`could not read ${base}/api/state: ${readRes.status}`);
  process.exit(1);
}
const { state, revision } = await readRes.json();

const slots = Array.isArray(state.rateSets) ? state.rateSets : [];
const slot = slots.find((s) => (s.name || "").trim().toLowerCase() === wanted.trim().toLowerCase());
if (!slot) {
  console.error(`no slot named "${wanted}". Slots: ${slots.map((s) => s.name || "(unnamed)").join(", ") || "none"}`);
  process.exit(1);
}

const rates = deriveRates(slot.inputs || {});
const products = Array.isArray(state.products) ? state.products : [];
const find = (id) => products.find((p) => p && p.id === id) || null;

const quotes = state.quotes ?? [];
const unassigned = quotes.filter((q) => q && !q.rateSetId);
console.log(`target : ${base}`);
console.log(`slot   : ${JSON.stringify(slot.name)} (${slot.id})`);
console.log(`quotes : ${unassigned.length} with no slot, of ${quotes.length} saved`);
console.log("");

let agree = 0;
let disagree = 0;
for (const q of unassigned) {
  let recorded = 0;
  let atSlot = 0;
  let lines = 0;
  for (const l of q.lines ?? []) {
    if (!l || typeof l.productId !== "string" || !l.productId) continue;
    lines += 1;
    const snap = l.costSnapshot;
    if (snap) recorded += snap.totalLoss === true ? (snap.batchCost || 0) : (snap.unitCost || 0) * l.qty;
    const product = find(l.productId);
    if (!product) continue;
    const c = pieceCost(product, rates);
    atSlot += c.totalLoss === true ? c.batchCost : c.cost * l.qty;
  }
  const diff = atSlot - recorded;
  const flat = Math.abs(diff) <= 0.02;
  if (flat) agree += 1;
  else disagree += 1;
  console.log(
    `${(q.number || "(no number)").padEnd(10)} lines ${String(lines).padStart(3)}  `
    + `recorded ${recorded.toFixed(2).padStart(10)}  at slot ${atSlot.toFixed(2).padStart(10)}  `
    + `${flat ? "agrees" : `WOULD DIFFER by ${diff.toFixed(2)}`}`,
  );
}

console.log("");
console.log(`agree with the slot: ${agree}   would differ: ${disagree}`);
console.log("");

if (!apply) {
  console.log("dry run. add --apply to assign this slot to these quotes.");
  process.exit(0);
}

/* Only the slot id and date are added. Every other field is sent as read, so the
   write is the record this script just reported on. */
const now = new Date().toISOString();
const assign = new Map(unassigned.map((q) => [q.id, { ...q, rateSetId: slot.id, rateSetAt: now }]));
const nextQuotes = quotes.map((q) => (q && assign.has(q.id) ? assign.get(q.id) : q));

const writeRes = await fetch(`${base}/api/state/write`, {
  method: "POST",
  headers,
  body: JSON.stringify({ ...state, quotes: nextQuotes, baseRevision: revision }),
});
if (writeRes.status === 409) {
  console.error("refused: the record moved while this ran. Re-run it.");
  process.exit(1);
}
if (!writeRes.ok) {
  console.error(`write failed: ${writeRes.status} ${await writeRes.text()}`);
  process.exit(1);
}
const after = await writeRes.json();
const naming = (after.state?.quotes ?? []).filter((q) => q && q.rateSetId === slot.id).length;
console.log(`assigned ${unassigned.length} quote(s). revision ${revision} -> ${after.revision}.`);
console.log(`quotes now naming this slot: ${naming}`);
