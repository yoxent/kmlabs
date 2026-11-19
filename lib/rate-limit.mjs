/* Policy for guessing the shared access code. Kept free of database and runtime
   imports so the window arithmetic, the address choice, and the statements
   themselves can be exercised directly by the tests. */

export const WINDOW_MS = 60_000;

/* Wrong codes tolerated per address inside one window. A successful request is
   never counted: the shop polls /api/state/stamp every few seconds with the
   correct code, so counting attempts rather than failures would lock out the
   shop's own devices. */
export const MAX_FAILURES = 12;

/* Vercel overwrites x-forwarded-for, so a visitor cannot forge it, and sets
   x-vercel-forwarded-for to the same address; that one survives a proxy stacked
   on top of Vercel. x-real-ip covers anything self-hosted behind nginx. */
const ADDRESS_HEADERS = ["x-vercel-forwarded-for", "x-forwarded-for", "x-real-ip"];

/* A proxy that appends to the chain (nginx's $proxy_add_x_forwarded_for) leaves
   the address it actually saw at the END, and anything before it came from the
   caller. Reading the first entry would let a client prepend a fake address. */
export function clientAddress(headers) {
  for (const name of ADDRESS_HEADERS) {
    const raw = String(headers.get(name) ?? "").trim();
    if (!raw) continue;
    const parts = raw.split(",");
    for (let i = parts.length - 1; i >= 0; i--) {
      const part = parts[i].trim();
      if (part) return part;
    }
  }
  return "";
}

/* One bucket per address. A request with no address at all shares a single
   bucket, which is only reachable on a local run where there is no proxy. */
export function attemptKey(headers) {
  const address = clientAddress(headers);
  return address ? "ip:" + address : "ip:unknown";
}

export function isBlocked(failures) {
  return Number(failures) >= MAX_FAILURES;
}

/* Retry-After must be a positive whole number of seconds. */
export function retryAfterSeconds(value) {
  const seconds = Math.ceil(Number(value) || 0);
  return seconds > 0 ? seconds : 1;
}

/* Counted by the database clock, so a skewed server clock cannot shorten or
   lengthen a window, and one instance cannot disagree with another. */
const RETRY_AFTER = "greatest(1, ceil(extract(epoch from (reset_at - now()))))::int as retry_after";

/* Expired rows are ignored, so a window that has run out never blocks anyone. */
export const ATTEMPT_STATE_SQL = `select failures, ${RETRY_AFTER}
  from auth_attempts
 where key = $1 and reset_at > now()`;

/* One statement, so concurrent instances cannot lose an increment. An expired
   row is replaced by a fresh window instead of being added to. */
export const RECORD_FAILURE_SQL = `insert into auth_attempts (key, failures, reset_at)
values ($1, 1, now() + make_interval(secs => $2))
on conflict (key) do update
   set failures = case when auth_attempts.reset_at <= now() then 1
                       else auth_attempts.failures + 1 end,
       reset_at = case when auth_attempts.reset_at <= now() then excluded.reset_at
                       else auth_attempts.reset_at end
returning failures, ${RETRY_AFTER}`;

/* Windows older than the grace period are dropped as they are noticed, so the
   table cannot grow without bound and no scheduler is needed. */
export const SWEEP_SQL = "delete from auth_attempts where reset_at < now() - interval '1 hour'";

/**
 * Record one failed attempt and report whether the caller is now out of
 * allowance. `retryAfter` is only meaningful when `blocked` is true.
 *
 * The database is passed in rather than imported so this stays runnable without
 * a TypeScript build, and the caller keeps the only connection to the app's
 * data layer. Statements return rows of `{ failures, retry_after }`.
 *
 * The read and the increment are separate statements on purpose: the read is
 * what reports a meaningful wait for an address already blocked, and the
 * increment is one atomic statement, so concurrent instances cannot lose a
 * count. An expired window reads as absent and restarts at one.
 *
 * @param {(text: string, params?: unknown[]) => Promise<any[]>} run
 * @param {string} key
 * @returns {Promise<{ blocked: boolean, retryAfter: number }>}
 */
export async function recordAttempt(run, key) {
  const seen = (await run(ATTEMPT_STATE_SQL, [key]))[0];
  if (seen && isBlocked(seen.failures)) {
    return { blocked: true, retryAfter: retryAfterSeconds(seen.retry_after) };
  }

  const counted = (await run(RECORD_FAILURE_SQL, [key, WINDOW_MS / 1000]))[0];
  if (counted && isBlocked(counted.failures)) {
    return { blocked: true, retryAfter: retryAfterSeconds(counted.retry_after) };
  }

  // Housekeeping is best effort: a failure here must not change the verdict.
  try { await run(SWEEP_SQL); } catch { /* ignore */ }

  return { blocked: false, retryAfter: 0 };
}
