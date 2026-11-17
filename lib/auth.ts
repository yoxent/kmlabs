import { timingSafeEqual } from "node:crypto";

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

/* Returns null when the caller may proceed, or a Response to send back.
   A missing server-side code means the deployment is not configured: refuse
   everything rather than silently allowing open access. */
export function requireCode(request: Request): Response | null {
  const expected = configuredCode();
  const noStore = { "cache-control": "no-store" };
  if (expected === "") {
    return Response.json(
      { error: "not_configured", message: "Shared access code is not set on the server." },
      { status: 503, headers: noStore },
    );
  }
  const supplied = (request.headers.get(CODE_HEADER) ?? "").trim();
  if (supplied === "" || !safeEqual(supplied, expected)) {
    return Response.json(
      { error: "unauthorized", message: "A valid access code is required." },
      { status: 401, headers: noStore },
    );
  }
  return null;
}

/* A small fixed-window limiter so a public endpoint cannot be brute-forced for
   the access code. Per-process, which is sufficient for a single shared code. */
const buckets = new Map<string, { count: number; reset: number }>();
const WINDOW_MS = 60_000;
const MAX_FAILURES = 12;

export function tooManyFailures(key: string): boolean {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || now > b.reset) return false;
  return b.count >= MAX_FAILURES;
}

export function recordFailure(key: string): void {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || now > b.reset) {
    buckets.set(key, { count: 1, reset: now + WINDOW_MS });
    return;
  }
  b.count += 1;
  if (buckets.size > 5000) buckets.clear();
}

export function clientKey(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for") ?? "";
  return fwd.split(",")[0]!.trim() || "unknown";
}
