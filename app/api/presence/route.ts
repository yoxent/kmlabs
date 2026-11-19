import { requireCode } from "../../../lib/auth";
import { sql } from "../../../lib/db";
import {
  CLAIM_LIST_SQL,
  CLAIM_RELEASE_SQL,
  CLAIM_SWEEP_SQL,
  CLAIM_TTL_MS,
  CLAIM_UPSERT_SQL,
  claimWarning,
  otherDevices,
} from "../../../lib/edit-claim.mjs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = { "cache-control": "no-store" };

function text(value: unknown, max: number): string {
  return String(value ?? "").trim().slice(0, max);
}

/* Record that this device has a record open, and say who else does.
   One request does both so the page never has to ask twice: the answer to a
   heartbeat is the current list of other devices. */
export async function POST(request: Request) {
  const denied = await requireCode(request);
  if (denied) return denied;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "bad_json" }, { status: 400, headers: noStore });
  }

  const recordId = text((body as { recordId?: unknown })?.recordId, 80);
  const deviceId = text((body as { deviceId?: unknown })?.deviceId, 80);
  const label = text((body as { label?: unknown })?.label, 60);
  if (!recordId || !deviceId) {
    return Response.json(
      { error: "invalid_claim", message: "A record and a device are required." },
      { status: 400, headers: noStore },
    );
  }

  try {
    await sql(CLAIM_UPSERT_SQL, [recordId, deviceId, label]);
    const rows = await sql<{ record_id: string; device_id: string; label: string; seen_at: string }>(
      CLAIM_LIST_SQL,
      [recordId],
    );
    const others = otherDevices(rows, deviceId);
    /* Housekeeping is best effort and must never fail the heartbeat. */
    try { await sql(CLAIM_SWEEP_SQL, [Math.floor(CLAIM_TTL_MS / 1000)]); } catch { /* ignore */ }
    return Response.json(
      { others, warning: claimWarning(others) },
      { headers: noStore },
    );
  } catch {
    /* A missing table means nobody is warned, which is the safe direction: the
       warning is advisory, so its absence must never block editing. */
    return Response.json({ others: [], warning: "" }, { headers: noStore });
  }
}

/* Release this device's claims. Called when the quote is closed and when the page
   goes away, so a colleague stops seeing a warning that no longer applies.

   Deliberately releases by device, not by record: a device can only be trusted
   to clear its own claims, and it may hold several after a crash. */
export async function DELETE(request: Request) {
  const denied = await requireCode(request);
  if (denied) return denied;

  const url = new URL(request.url);
  const deviceId = text(url.searchParams.get("deviceId"), 80);
  if (!deviceId) {
    return Response.json(
      { error: "invalid_device", message: "A device is required." },
      { status: 400, headers: noStore },
    );
  }

  try {
    await sql(CLAIM_RELEASE_SQL, [deviceId]);
  } catch { /* nothing to release */ }
  return Response.json({ ok: true }, { headers: noStore });
}
