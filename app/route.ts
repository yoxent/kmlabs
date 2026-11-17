import { readFile } from "node:fs/promises";
import path from "node:path";

export const dynamic = "force-dynamic";

/* The whole app is one self-contained index.html at the repository root. It is
   served as-is rather than converted into components, so the single-file build
   stays the source of truth and nothing about its behaviour changes. */
export async function GET() {
  const file = path.join(process.cwd(), "index.html");
  const html = await readFile(file, "utf8");
  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}
