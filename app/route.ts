import { readFile } from "node:fs/promises";
import path from "node:path";

export const dynamic = "force-dynamic";

/* The whole app is one self-contained HTML file, served as-is rather than
   converted into components, so the single-file build stays the source of truth
   and nothing about its behaviour changes.

   It lives in webapp/ rather than the repository root on purpose: a root
   index.html makes the host treat the project as a plain static site and look
   for a `public` build output, which a Next app does not produce. */
export async function GET() {
  const file = path.join(process.cwd(), "webapp", "index.html");
  const html = await readFile(file, "utf8");
  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}
