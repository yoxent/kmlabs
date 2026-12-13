import { createHash, randomBytes } from "node:crypto";
import { DEFAULT_ACCESS_ROLE, gateAfterValidSession, matchAccessRole } from "./access-role.mjs";
import { sql } from "./db";
import { attemptKey, recordAttempt } from "./rate-limit.mjs";
import {
  SESSION_BYTES,
  SESSION_DELETE_SQL,
  SESSION_INSERT_SQL,
  SESSION_SWEEP_SQL,
  SESSION_TOUCH_SQL,
  checkGateRefusal,
  clearedSessionCookie,
  originAllowed,
  readSessionToken,
  sessionCookie,
  sessionLifetimeMs,
  sessionLookup,
} from "./session.mjs";

/* The app is public, so every read and write is gated by one shared access code
   held only in the environment. The value is never logged, returned, or embedded
   in a page; a request either presents the matching code or gets nothing.

   Typing the code buys a session: an opaque token in an HttpOnly cookie, backed
   by a row that can be deleted. The code itself is then no longer stored in the
   browser, so a script on the page cannot read a secret that opens the shop, and
   a device can be cut off without rotating the code for everyone. */
export const CODE_HEADER = "x-kmlabs-code";

export function configuredCode(): string {
  return (process.env.KMLABS_ACCESS_CODE ?? "").trim();
}

export function configuredEddyBCode(): string {
  return (process.env.EDDYB_ACCESS_CODE ?? "").trim();
}

export type AccessRole = "kmlabs" | "eddyb";

/* Only the hash is stored, so this table is not a list of usable sessions. The
   token is random, not a password, so a fast hash is right here: there is nothing
   to brute-force from a 32-byte random value. */
function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

const noStore = { "cache-control": "no-store" };

function denied(status: number, error: string, message: string, headers: Record<string, string> = {}) {
  return Response.json({ error, message }, { status, headers: { ...noStore, ...headers } });
}

function cookieOf(request: Request): string {
  return request.headers.get("cookie") ?? "";
}

/* A session is valid only while its row exists and has not expired. A missing
   table is treated as "no session", never as "allowed": the fail-closed rule the
   rest of this gate follows.

   The failure still has to be told apart from an empty answer. `sessionLookup`
   returns `failed` for a store that could not answer, and `checkGate` turns that
   into 503: the boot reads 401 and 403 as "this device is signed out", so folding
   a broken query into them shows a signed-in device the public order form. */
type SessionState = { role: AccessRole | null; failed: boolean };

async function sessionState(token: string): Promise<SessionState> {
  if (!token) return { role: null, failed: false };
  const hash = hashToken(token);
  const found = await sessionLookup(sql, hash);
  if (found.role) {
    /* Touch at most once a minute, and never let a failed touch deny a request
       that the lookup already approved. */
    try { await sql(SESSION_TOUCH_SQL, [hash]); } catch { /* activity stamp only */ }
  }
  return found as SessionState;
}

async function sessionRole(token: string): Promise<AccessRole | null> {
  return (await sessionState(token)).role;
}

/* Mint a session for a correct code and return the header that sets it. The
   token is random, so it carries no claim that could be forged; the database row
   is what makes it valid. `trusted` lengthens the life for a device the unlock
   form marked as kept; the default stays a single shift. */
export async function startSession(trusted = false, role: AccessRole = DEFAULT_ACCESS_ROLE): Promise<string> {
  const lifetimeMs = sessionLifetimeMs(trusted);
  const token = randomBytes(SESSION_BYTES).toString("base64url");
  const sessionRole: AccessRole = role === "eddyb" ? "eddyb" : "kmlabs";
  await sql(SESSION_INSERT_SQL, [hashToken(token), Math.floor(lifetimeMs / 1000), sessionRole]);
  try { await sql(SESSION_SWEEP_SQL); } catch { /* housekeeping only */ }
  return sessionCookie(token, lifetimeMs);
}

/* Server Components read the session cookie via next/headers; API routes use
   checkGate on the Request. Same DB lookup, no SQL in pages. */
export async function readSessionRoleFromToken(token: string): Promise<AccessRole | null> {
  return sessionRole(String(token ?? "").trim());
}

export async function readSessionRole(request: Request): Promise<AccessRole | null> {
  return readSessionRoleFromToken(readSessionToken(cookieOf(request)));
}

export async function endSession(request: Request): Promise<string> {
  const token = readSessionToken(cookieOf(request));
  if (token) {
    try { await sql(SESSION_DELETE_SQL, [hashToken(token)]); } catch { /* expire it anyway */ }
  }
  return clearedSessionCookie();
}

/* Whether this request may act on the shop. Kept separate from requireCode so a
   caller that must also mint a cookie can tell "verified right now" from "already
   had a session", without checking the secret twice. */
export type Gate =
  | { ok: true; usedCode: boolean; role: AccessRole }
  | { ok: false; response: Response };

/* Returns a successful gate, or a Response to send back.

   The order matters. A valid session is checked first, so the eight-second stamp
   poll costs one indexed lookup and never a code comparison. Only then is the
   code header considered, and only a wrong one touches the failure counter: a
   correct code must never be counted, and a blocked address must still be able
   to get in with the code.

   A missing server-side code means the deployment is not configured: refuse
   everything rather than silently allowing open access. */
export async function checkGate(request: Request): Promise<Gate> {
  const expected = configuredCode();
  if (expected === "") {
    return { ok: false, response: denied(503, "not_configured", "Shared access code is not set on the server.") };
  }

  /* A cookie is a cross-site risk that a header is not, so the origin is checked
     before the session is honoured. */
  if (!originAllowed(request.headers.get("origin"), request.headers.get("host"), request.headers.get("sec-fetch-site"))) {
    return { ok: false, response: denied(403, "bad_origin", "This request came from another site.") };
  }

  const token = readSessionToken(cookieOf(request));
  const supplied = (request.headers.get(CODE_HEADER) ?? "").trim();
  let lookupFailed = false;
  if (token) {
    const state = await sessionState(token);
    if (state.role) {
      const afterSession = gateAfterValidSession(state.role, supplied, configuredCode(), configuredEddyBCode());
      return { ok: true, ...afterSession };
    }
    lookupFailed = state.failed;
  }
  const role = matchAccessRole(supplied, configuredCode(), configuredEddyBCode());
  if (role) {
    return { ok: true, usedCode: true, role };
  }

  /* Neither the cookie nor the code opened the shop. A store that could not answer
     is asked again (503), and a request that carried no code is refused without
     counting against the address: the boot asks "am I signed in?" with no code at
     all. The rule and its reasons live once, in `checkGateRefusal`. */
  const refusal = checkGateRefusal({ supplied, lookupFailed });
  if (!refusal.counts) {
    return {
      ok: false,
      response: denied(refusal.status, refusal.error, refusal.message,
        refusal.retryAfter ? { "retry-after": String(refusal.retryAfter) } : {}),
    };
  }

  /* From here the request is a failed attempt, and guessing is only possible by
     making failed attempts, so the count below is the whole defense. It lives in
     the database because a per-process Map would allow one full allowance per
     instance and would be erased by every cold start. */
  const key = attemptKey(request.headers);

  try {
    const outcome = await recordAttempt(sql, key);
    if (outcome.blocked) {
      return {
        ok: false,
        response: denied(429, "too_many_attempts", "Too many wrong codes. Try again shortly.", {
          "retry-after": String(outcome.retryAfter),
        }),
      };
    }
  } catch {
    /* The counter is unreachable, so this attempt cannot be recorded. Deny it
       rather than letting an uncounted guess through: a wrong code is refused
       either way, and the correct code never reaches this branch. */
    return { ok: false, response: denied(401, "unauthorized", "A valid access code is required.") };
  }

  return { ok: false, response: denied(401, "unauthorized", "A valid access code is required.") };
}

/* The form every admin route uses: null means proceed. A route that must set or
   clear the cookie (unlock, logout) calls checkGate directly instead. */
export async function requireCode(request: Request): Promise<Response | null> {
  const gate = await checkGate(request);
  return gate.ok ? null : gate.response;
}

/* The address a request is counted against. Vercel sets x-vercel-forwarded-for
   and overwrites x-forwarded-for, so a visitor cannot forge either one there.
   Behind a proxy that appends to the chain, the address it saw is the last
   entry, which is what clientAddress reads. */
export function clientKey(request: Request): string {
  return attemptKey(request.headers);
}
