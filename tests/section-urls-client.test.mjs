import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("client wires section path helpers and popstate", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /sectionFromPathname/);
  assert.match(html, /pathForSection/);
  assert.match(html, /writeSectionPath/);
  assert.match(html, /fromHistory/);
  assert.match(html, /popstate/);
  assert.match(html, /history\.(pushState|replaceState)/);
  assert.match(html, /pathForCalculator/);
  assert.match(html, /calculatorKindFromPathname/);
  assert.match(html, /canAccessCalculatorKind/);
  assert.match(html, /pathForCustomers/);
  assert.match(html, /customersViewFromPathname/);
  /* Stay on a rate-draft popstate must advance history, not replace the prior entry. */
  assert.match(html, /history\.go\(\s*1\s*\)/);
});

test("Order form clears the shop slug only after an unlocked leave", async () => {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  assert.match(html, /function clearSectionPath/);
  assert.match(html, /shopPublicPath/);
  const store = html.indexOf("function storeShow");
  assert.ok(store >= 0);
  const storeBody = html.slice(store, store + 700);
  assert.match(storeBody, /wasUnlocked/);
  assert.match(storeBody, /clearSectionPath\(\)/);
  const pop = html.indexOf('addEventListener("popstate"');
  assert.ok(pop >= 0);
  const popBody = html.slice(pop, pop + 500);
  assert.match(popBody, /shopUnlockedNow\(\)/);
  assert.match(popBody, /shopPublicPath/);
  const gate = html.indexOf("function gateOpen");
  assert.ok(gate >= 0);
  const gateBody = html.slice(gate, gate + 1400);
  assert.match(gateBody, /shopPublicPath = false/);
  assert.match(gateBody, /writeSectionPath\(state\.tab,\s*"replace"\)/);
});