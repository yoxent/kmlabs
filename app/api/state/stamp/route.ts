import { requireCode } from "../../../../lib/auth";
import { currentRevision } from "../../../../lib/numbers";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/* A tiny revision stamp, for polling. The Customers tab asks for this and only
   pulls the full list when it changes, so a hidden or unchanged dataset costs
   one small response instead of the whole customer list. */
export async function GET(request: Request) {
  const denied = await requireCode(request);
  if (denied) return denied;
  const revision = await currentRevision();
  return Response.json({ revision }, { headers: { "cache-control": "no-store" } });
}
