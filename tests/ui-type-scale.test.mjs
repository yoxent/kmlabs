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

test("weight and tracking are tokens, not free numbers", async () => {
  const css = await styleBlock();
  for (const name of [
    "--weight-regular", "--weight-mid", "--weight-medium", "--weight-strong",
    "--weight-bold", "--weight-heavy", "--weight-black", "--weight-max",
  ]) {
    assert.match(css, new RegExp(name + "\\s*:"), name + " missing");
  }
  for (const name of [
    "--tracking-tight", "--tracking-snug", "--tracking-normal", "--tracking-wide",
    "--tracking-wide-2", "--tracking-wider", "--tracking-wider-2",
    "--tracking-caps", "--tracking-caps-2", "--tracking-caps-3", "--tracking-caps-4",
  ]) {
    assert.match(css, new RegExp(name + "\\s*:"), name + " missing");
  }
});

test("declared weights are exactly the token set", async () => {
  const css = await styleBlock();
  /* Drop print first: print may legitimately restate a weight. */
  const screen = css.replace(/@media\s+print\s*\{[\s\S]*?\n  \}/g, "");
  const used = [
    ...new Set([...screen.matchAll(/font-weight\s*:\s*([0-9]+)/g)].map((m) => m[1])),
  ];
  /* `inherit` is a keyword, not a value, and is deliberately left alone. */
  assert.deepEqual(used, [], "raw font-weight found in a screen rule — use a --weight-* token: " + used.join(", "));
});

test("declared tracking is exactly the token set", async () => {
  const css = await styleBlock();
  /* Remove the :root block that DEFINES the tokens (their em values are
     expected there), then the print block, then look for survivors. */
  const withoutRoot = css.replace(/:root\s*\{[\s\S]*?\n\s*\}/g, "");
  const screen = withoutRoot.replace(/@media\s+print\s*\{[\s\S]*?\n  \}/g, "");
  const used = [
    ...new Set(
      [...screen.matchAll(/letter-spacing\s*:\s*([^;}]+)/g)]
        .map((m) => m[1].trim())
        .filter((v) => !v.startsWith("var(--tracking-")),
    ),
  ];
  assert.deepEqual(used, [], "raw letter-spacing found in a screen rule — use a --tracking-* token: " + used.join(", "));
});

test("text-md is mapped in the theme so Tailwind emits the utility", async () => {
  const theme = await readFile(new URL("../styles/shadcn.css", import.meta.url), "utf8");
  const block = theme.slice(theme.indexOf("@theme inline {"));
  const end = block.indexOf("\n}");
  const body = block.slice(0, end);
  /* `--text-md` exists in the shop :root but had no @theme mapping, so Tailwind
     emitted no text-md class and peels used text-base/text-lg (both 16px),
     rendering body text two pixels large. */
  assert.match(body, /--text-md\s*:\s*14px/, "--text-md must be mapped to 14px in @theme inline");
});
