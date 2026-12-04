import { readFileSync, writeFileSync } from "node:fs";

const path = "webapp/index.html";
let html = readFileSync(path, "utf8");

const tokenBlock = `
    /* Weight and tracking were free numbers typed at each rule: eight weights and
       eleven letter-spacing values, no name for any of them. These tokens give
       each existing value a name, one to one.

       They deliberately do NOT merge near values. 600 (61 uses) and 650 (63) look
       like duplicates but they are the two most-used weights in the sheet, and
       folding them would restyle 124 rules in one commit — a different change
       from the one this item is for. A later pass can merge them on purpose. */
    --weight-regular:400;   /* 4 uses — helper and tip text */
    --weight-mid:500;       /* 16 — field labels, quiet notes */
    --weight-medium:550;    /* 12 — buttons, gate labels */
    --weight-strong:600;    /* 61 — card headers, item names */
    --weight-bold:650;      /* 63 — brand, card headings, rate figures */
    --weight-heavy:680;     /* 17 — storefront headings */
    --weight-black:700;     /* 16 — totals, pricing rows */
    --weight-max:750;       /* 1 — the one calendar payment figure */

    /* Ten em values were in play, each with its own implied meaning. Named for
       where they actually appear, so two rules that look alike can be compared. */
    --tracking-tight:-.02em;   /* 2 — hero and grand-total figures */
    --tracking-snug:-.01em;    /* 16 — brand and card headings */
    --tracking-normal:0;       /* 10 — body and small print */
    --tracking-wide:0.01em;    /* 2 — counts */
    --tracking-wide-2:0.02em;  /* 6 — card headers */
    --tracking-wider:0.04em;   /* 7 — table headers, rate columns */
    --tracking-wider-2:0.05em; /* 2 — rate labels */
    --tracking-caps:0.06em;    /* 21 — the main uppercase table headers */
    --tracking-caps-2:0.07em;  /* 16 — section microlabels */
    --tracking-caps-3:0.08em;  /* 1 — quote paper label */
    --tracking-caps-4:0.09em;  /* 1 — calculator hero label */
`;

if (!html.includes("--weight-regular:")) {
  html = html.replace("    --text-xl:20px;\n", `    --text-xl:20px;${tokenBlock}`);
}

const styleStart = html.indexOf("<style>") + 7;
const styleEnd = html.indexOf("</style>");
const before = html.slice(0, styleStart);
let style = html.slice(styleStart, styleEnd);
const after = html.slice(styleEnd);

const weightMap = {
  400: "var(--weight-regular)",
  500: "var(--weight-mid)",
  550: "var(--weight-medium)",
  600: "var(--weight-strong)",
  650: "var(--weight-bold)",
  680: "var(--weight-heavy)",
  700: "var(--weight-black)",
  750: "var(--weight-max)",
};

style = style.replace(/font-weight\s*:\s*(\d+)/g, (_, n) => `font-weight:${weightMap[n] ?? n}`);

for (const [raw, tok] of [
  ["-.02em", "var(--tracking-tight)"],
  ["-.01em", "var(--tracking-snug)"],
  [".09em", "var(--tracking-caps-4)"],
  [".08em", "var(--tracking-caps-3)"],
  [".07em", "var(--tracking-caps-2)"],
  [".06em", "var(--tracking-caps)"],
  [".05em", "var(--tracking-wider-2)"],
  [".04em", "var(--tracking-wider)"],
  [".02em", "var(--tracking-wide-2)"],
  [".01em", "var(--tracking-wide)"],
]) {
  style = style.replaceAll(`letter-spacing:${raw}`, `letter-spacing:${tok}`);
}
style = style.replace(/letter-spacing:0(?=[;])/g, "letter-spacing:var(--tracking-normal)");

writeFileSync(path, before + style + after, "utf8");
console.log("done");