import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function styleBlock() {
  const html = await readFile(new URL("../webapp/index.html", import.meta.url), "utf8");
  const start = html.indexOf("<style>");
  const end = html.indexOf("</style>");
  assert.ok(start >= 0 && end > start, "one style block");
  return html.slice(start, end);
}

test("root declares the five type-scale tokens", async () => {
  const css = await styleBlock();
  for (const name of ["--text-xs", "--text-sm", "--text-md", "--text-lg", "--text-xl"]) {
    assert.match(css, new RegExp(name + "\\s*:"), name + " missing");
  }
  assert.match(css, /--text-xs\s*:\s*11px/);
  assert.match(css, /--text-sm\s*:\s*12\.5px/);
  assert.match(css, /--text-md\s*:\s*14px/);
  assert.match(css, /--text-lg\s*:\s*16px/);
  assert.match(css, /--text-xl\s*:\s*20px/);
});

test("screen font-size px only remains on display figures and font-size 0", async () => {
  const css = await styleBlock();
  /* Drop print blocks so pt/print rules do not confuse the screen check. */
  const screen = css.replace(/@media\s+print\s*\{[\s\S]*?\n  \}/g, "");
  const decl = [...screen.matchAll(/font-size\s*:\s*([^;}]+)/g)].map((m) => m[1].trim());
  const rawPx = decl.filter((v) => /^\d+(\.\d+)?px$/.test(v));
  const allowed = new Set(["0", "0px", "24px", "30px", "36px"]);
  for (const v of rawPx) {
    assert.ok(allowed.has(v), "unexpected raw font-size " + v + " — use a --text-* token");
  }
  assert.ok(rawPx.includes("36px"), "hero desktop size kept");
  assert.ok(rawPx.includes("30px"), "hero phone size kept");
  assert.ok(rawPx.includes("24px"), "grand-total size kept");
});

test("print dark override does not redeclare the full theme", async () => {
  const css = await styleBlock();
  const printAt = css.indexOf("@media print");
  assert.ok(printAt >= 0);
  const printCss = css.slice(printAt);
  const darkBlock = printCss.match(/html\.dark\s*\{([\s\S]*?)\n    \}/);
  assert.ok(darkBlock, "html.dark print override exists");
  const body = darkBlock[1];
  assert.match(body, /--accent-ink:/);
  assert.match(body, /--background:/);
  assert.doesNotMatch(body, /--primary:/);
  assert.doesNotMatch(body, /--primary-foreground:/);
  assert.doesNotMatch(body, /--muted:/);
  assert.doesNotMatch(body, /--muted-foreground:/);
  assert.doesNotMatch(body, /--destructive:/);
  assert.doesNotMatch(body, /--border:/);
  assert.doesNotMatch(body, /--ring:/);
});
