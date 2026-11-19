import { timingSafeEqual } from "node:crypto";
import { sql } from "./db";
import { attemptKey, recordAttempt } from "./rate-limit.mjs";

/* The app is public, so every read and write is gated by one shared access code
   held only in the environment. The value is never logged, returned, or embedded
   in a page; a request either presents the matching code or gets nothing. */
export const CODE_HEADER = "x-kmlabs-code";

export function configuredCode(): string {
  return (process.env.KMLABS_ACCESS_CODE ?? "").trim();
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  // Compare fixed-length digests via buffers of equal length; length differences
  // are folded in rather than leaked by an early return.
  if (ab.length !== bb.length) {
    const len = Math.max(ab.length, bb.length);
    const pa = Buffer.alloc(len);
    const pb = Buffer.alloc(len);
    ab.copy(pa);
    bb.copy(pb);
    timingSafeEqual(pa, pb);
    return false;
  }
  return timingSafeEqual(ab, bb);
}

const noStore = { "cache-control": "no-store" };

function denied(status: number, error: string, message: string, headers: Record<string, string> = {}) {
  return Response.json({ error, message }, { status, headers: { ...noStore, ...headers } });
}

/* Returns null when the caller may proceed, or a Response to send back.

   Only wrong codes touch the database. A correct code is answered from memory,
   so the shop's stamp polling (every few seconds per device) never pays for a
   query, and a blocked address can still get in with the real code. That second
   point matters: an attacker on the shop's own network, or behind the same
   carrier NAT, must not be able to lock the shop out of its own app.

   A missing server-side code means the deployment is not configured: refuse
   everything rather than silently allowing open access. */
export async function requireCode(request: Request): Promise<Response | null> {
  const expected = configuredCode();
  if (expected === "") {
    return denied(503, "not_configured", "Shared access code is not set on the server.");
  }

  const supplied = (request.headers.get(CODE_HEADER) ?? "").trim();
  if (supplied !== "" && safeEqual(supplied, expected)) return null;

  /* From here the request is a failed attempt, and guessing is only possible by
     making failed attempts, so the count below is the whole defense. It lives in
     the database because a per-process Map would allow one full allowance per
     instance and would be erased by every cold start. */
  const key = attemptKey(request.headers);

  try {
    const outcome = await recordAttempt(sql, key);
    if (outcome.blocked) {
      return denied(429, "too_many_attempts", "Too many wrong codes. Try again shortly.", {
        "retry-after": String(outcome.retryAfter),
      });
    }
  } catch {
    /* The counter is unreachable, so this attempt cannot be recorded. Deny it
       rather than letting an uncounted guess through: a wrong code is refused
       either way, and the correct code never reaches this branch. */
    return denied(401, "unauthorized", "A valid access code is required.");
  }

  return denied(401, "unauthorized", "A valid access code is required.");
}

/* The address a request is counted against. Vercel sets x-vercel-forwarded-for
   and overwrites x-forwarded-for, so a visitor cannot forge either one there.
   Behind a proxy that appends to the chain, the address it saw is the last
   entry, which is what clientAddress reads. */
export function clientKey(request: Request): string {
  return attemptKey(request.headers);
}
