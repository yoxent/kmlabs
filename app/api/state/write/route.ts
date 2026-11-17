import { requireCode } from "../../../../lib/auth";
import { validateState, writeState } from "../../../../lib/state";

export const dynamic = "force-dynamic";

/* Push the shared dataset. Requires the shared access code. Completed orders are
   preserved server-side even if the incoming payload omits them, so the lock
   cannot be bypassed by a modified client. */
export async function POST(request: Request) {
  const denied = requireCode(request);
  if (denied) return denied;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "bad_json" }, { status: 400, headers: { "cache-control": "no-store" } });
  }

  const checked = validateState(body);
  if (!checked.ok) {
    return Response.json(
      { error: "invalid_state", message: checked.message },
      { status: 400, headers: { "cache-control": "no-store" } },
    );
  }

  const written = await writeState(checked.state);
  return Response.json(
    { state: written.state, revision: written.revision },
    { headers: { "cache-control": "no-store" } },
  );
}
