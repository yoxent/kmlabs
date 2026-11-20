import { configuredCode } from "../../../../lib/auth";
import { buildPublicCatalog } from "../../../../lib/public-catalog.mjs";
import { readState } from "../../../../lib/state";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = { "cache-control": "no-store" };

/* Public catalog for the order form. No access code. Only products marked
   showInOrderForm, with in-stock colors and no cost rates. */
export async function GET() {
  if (configuredCode() === "") {
    return Response.json(
      { message: "The shop isn't accepting orders yet." },
      { status: 503, headers: noStore },
    );
  }
  const current = await readState();
  const catalog = buildPublicCatalog(current?.state ?? {});
  return Response.json(catalog, { status: 200, headers: noStore });
}
