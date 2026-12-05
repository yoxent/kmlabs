import { checkGate, endSession, startSession } from "../../../lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = { "cache-control": "no-store" };

/* Trade the shared access code for a session cookie.

   The code is verified here and nowhere else, so the browser never needs to keep
   it. The reply carries only the Set-Cookie header: the token is HttpOnly, which
   means the script that runs the shop cannot read it even though it now holds
   the session. An optional `{ trust: true }` body lengthens the cookie and the
   row for a device the unlock form marked as kept. */
export async function POST(request: Request) {
  const gate = await checkGate(request);
  if (!gate.ok) return gate.response;

  /* Already had a valid session: nothing to mint, and the existing cookie keeps
     working. Answering 200 rather than an error keeps a double submit harmless. */
  if (!gate.usedCode) {
    return Response.json({ ok: true, role: gate.role }, { headers: noStore });
  }

  let trusted = false;
  try {
    const body = await request.json();
    trusted = !!(body && typeof body === "object" && (body as { trust?: unknown }).trust === true);
  } catch {
    /* No body, or not JSON: treat as a normal shift-length unlock. */
  }

  try {
    await endSession(request);
    const cookie = await startSession(trusted, gate.role);
    return Response.json({ ok: true, role: gate.role }, {
      headers: { ...noStore, "set-cookie": cookie },
    });
  } catch {
    /* The code was right but the session could not be stored. Refuse rather than
       let the client believe it holds a session it does not have. */
    return Response.json(
      { error: "session_unavailable", message: "The shop could not start a session. Try again." },
      { status: 503, headers: noStore },
    );
  }
}

/* Report the role held by the current session cookie (or code header for gated reads). */
export async function GET(request: Request) {
  const gate = await checkGate(request);
  if (!gate.ok) return gate.response;
  return Response.json({ ok: true, role: gate.role }, { headers: noStore });
}

/* End this device's session. The row is deleted, so the token cannot be replayed
   even by someone who copied the cookie. */
export async function DELETE(request: Request) {
  const cookie = await endSession(request);
  return Response.json({ ok: true }, { headers: { ...noStore, "set-cookie": cookie } });
}
