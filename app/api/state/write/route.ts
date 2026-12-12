import { readSessionRole, requireCode } from "../../../../lib/auth";
import { validateState, writeState } from "../../../../lib/state";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/* Push the shared dataset. Requires the shared access code.
   - Completed orders are preserved server-side even if the payload omits them,
     unless deletedQuoteIds names that order and the payload leaves it out.
   - Quote numbers are assigned here, never by the browser, so concurrent saves
     from two devices always get different numbers.
   - An optional `baseRevision` guards against a stale full-state write
     overwriting a newer save; the client refetches and retries on a conflict. */
export async function POST(request: Request) {
  const denied = await requireCode(request);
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

  const baseRevision = (body as { baseRevision?: unknown }).baseRevision;
  /* Only a real number is a claim about a revision. `null`/absent means the client
     has not pulled yet, which must NOT be treated as "matches whatever exists" —
     that would let two fresh devices both write. Treat it as revision 0 instead. */
  const expected = typeof baseRevision === "number" && Number.isFinite(baseRevision)
    ? baseRevision
    : 0;

  /* Who is writing decides one thing: eddyb is the admin, and its write may correct
     a closed order. The role is read from the session row, never from the payload,
     so a page that claims eddyb without that session is refused by the merge. */
  const role = await readSessionRole(request);
  const result = await writeState(checked.state, expected, role ?? "");

  if (result.status === "stale") {
    return Response.json(
      { error: "stale", revision: result.revision, state: result.state },
      { status: 409, headers: { "cache-control": "no-store" } },
    );
  }
  /* One quote, one live bill. The same 409 as a stale write on purpose: the page
     re-fetches and retries without the twin, which is the outcome we want. */
  if (result.status === "conflict") {
    return Response.json(
      { error: "conflict", message: result.message, revision: result.revision, state: result.state },
      { status: 409, headers: { "cache-control": "no-store" } },
    );
  }

  return Response.json(
    { state: result.state, revision: result.revision, renumbered: result.renumbered },
    { headers: { "cache-control": "no-store" } },
  );
}
