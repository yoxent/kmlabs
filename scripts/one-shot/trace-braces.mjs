import { readFileSync } from "fs";
const html = readFileSync("webapp/index.html", "utf8");
const startHint = "  function drawQuoteCanvas(q, opts) {";
const idx = html.indexOf(startHint);
let i = idx + startHint.length;
let depth = 1;
let inStr = null;
let escape = false;
const events = [];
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
    if (c === inStr) {
      inStr = null;
    }
    continue;
  }
  if (c === '"' || c === "'" || c === "`") {
    inStr = c;
    continue;
  }
  if (c === "{") {
    depth++;
    if (depth <= 3) events.push({ i, d: depth, kind: "open", snip: html.slice(i - 20, i + 30) });
  } else if (c === "}") {
    depth--;
    if (depth <= 3) events.push({ i, d: depth, kind: "close", snip: html.slice(i - 20, i + 30) });
    if (depth === 0) {
      console.log("end at", i);
      break;
    }
  }
}
console.log("events near end:");
events.slice(-15).forEach((e) => console.log(e.kind, "d=" + e.d, JSON.stringify(e.snip)));
