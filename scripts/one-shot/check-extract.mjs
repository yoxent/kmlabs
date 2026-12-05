import { readFileSync } from "fs";
const html = readFileSync("webapp/index.html", "utf8");
const mod = readFileSync("lib/quote-renderer.mjs", "utf8");

function sliceFn(startHint) {
  const idx = html.indexOf(startHint);
  let i = idx + startHint.length;
  let depth = 1;
  let inStr = null;
  let escape = false;
  for (; i < html.length; i++) {
    const c = html[i];
    if (inStr) {
      if (escape) {
        escape = false;
        continue;
      }
      if (c === "\\") {
        escape = true;
        continue;
      }
      if (c === inStr) inStr = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      inStr = c;
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return { src: html.slice(idx, i + 1), end: i, len: i + 1 - idx };
    }
  }
  throw new Error("unclosed");
}

const d = sliceFn("  function drawQuoteCanvas(q, opts) {");
console.log("drawQuoteCanvas extract len", d.len);
console.log("ends with", JSON.stringify(d.src.slice(-80)));
console.log("mod has return trimmed", mod.includes("return trimmed"));
console.log("mod drawCanvas len approx", mod.indexOf("return {\n    Q_IMG") - mod.indexOf("function drawCanvas"));
