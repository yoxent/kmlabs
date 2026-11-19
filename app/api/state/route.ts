import { requireCode } from "../../../lib/auth";
import { readState } from "../../../lib/state";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/* Pull the shared dataset. Requires the shared access code; a wrong or missing
   code gets no data at all. Returns state: null when nothing has been written
   yet, which the client treats as "server has no data". */
export async function GET(request: Request) {
  const denied = await requireCode(request);
  if (denied) return denied;
  const current = await readState();
  return Response.json(
    current === null
      ? { state: null, revision: 0 }
      : { state: current.state, revision: current.revision },
    { headers: { "cache-control": "no-store" } },
  );
}
