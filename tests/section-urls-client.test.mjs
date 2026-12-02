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
  /* Stay on a rate-draft popstate must advance history, not replace the prior entry. */
  assert.match(html, /history\.go\(\s*1\s*\)/);
});