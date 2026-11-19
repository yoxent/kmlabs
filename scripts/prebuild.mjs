// webapp/index.html stays the source of the shop UI. This splits it into the
// pieces a normal Next.js app serves: global CSS, the page markup, and a static
// client script. Nothing is read from disk when a request arrives.
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolveDatabaseUrl } from "../lib/database-url.mjs";

if (process.env.VERCEL === "1") {
  if (resolveDatabaseUrl() === "") {
    console.error(
      "prebuild: POSTGRES_URL is required on Vercel. In-memory PGlite does not persist on serverless.",
    );
    process.exit(1);
  }
  if ((process.env.KMLABS_ACCESS_CODE ?? "").trim() === "") {
    console.error("prebuild: KMLABS_ACCESS_CODE is required on Vercel.");
    process.exit(1);
  }
}

const html = await readFile("webapp/index.html", "utf8").catch(() => "");
const styleStart = html.indexOf("<style>");
const styleEnd = html.indexOf("</style>");
const bodyStart = html.indexOf("<body>");
const scriptStart = html.indexOf("<script>");
const scriptEnd = html.lastIndexOf("</script>");
if (styleStart < 0 || styleEnd < 0 || bodyStart < 0 || scriptStart < 0 || scriptEnd < 0) {
  console.error("prebuild: webapp/index.html must contain one style block, a body, and a script");
  process.exit(1);
}

const appCss = html.slice(styleStart + "<style>".length, styleEnd).trim() + "\n";
const shell = await readFile("styles/shadcn.css", "utf8");
const marker = "/* %%APP_CSS%% */";
if (!shell.includes(marker)) {
  console.error("prebuild: styles/shadcn.css is missing the app CSS marker");
  process.exit(1);
}
const css = shell.replace(marker, appCss.trim());
const body = html.slice(bodyStart + "<body>".length, scriptStart).trim();
const js = html.slice(scriptStart + "<script>".length, scriptEnd).trim() + "\n";
const model = await readFile("lib/shop-model.mjs", "utf8");
/* The model is an ES module but the client script is a plain script, so the
   export keyword has to go. Matching only at the start of a line is not enough:
   a comment that ends on the same line as a declaration leaves the keyword
   mid-line, and the browser then fails the whole script with "Unexpected token
   'export'". Stripping the keyword wherever it begins a declaration, then
   asserting none is left, turns that into a build error instead of a blank app. */
const injected = model.replace(/^export\s+/gm, "").replace(/(^|[;}\s])export\s+(?=function|const|let|var|class)/g, "$1").trim();
if (/(^|[^A-Za-z0-9_$])export\s+(function|const|let|var|class)\b/.test(injected)) {
  console.error("prebuild: shop-model.mjs still contains an 'export' the client cannot parse");
  process.exit(1);
}
if (!js.includes("/* %%SHOP_MODEL%% */")) {
  console.error("prebuild: shop script is missing /* %%SHOP_MODEL%% */");
  process.exit(1);
}
const clientJs = js.replace("/* %%SHOP_MODEL%% */", injected);
const version = createHash("sha256").update(clientJs).digest("hex").slice(0, 12);

await mkdir("app/generated", { recursive: true });
await mkdir("public", { recursive: true });
await copyFile("assets/images/logo.png", "public/logo.png");
await writeFile("app/globals.css", css);
await writeFile("public/kmlabs.js", clientJs);
await writeFile(
  "app/generated/markup.ts",
  "// Generated from webapp/index.html by scripts/prebuild.mjs. Do not edit.\n" +
    `export const appMarkup = ${JSON.stringify(body)};\n` +
    `export const clientSrc = ${JSON.stringify(`/kmlabs.js?v=${version}`)};\n`,
);
console.log("prebuild: ok");
