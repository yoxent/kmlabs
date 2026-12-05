/* Policy for the access-code session. Free of database and runtime imports so
   the token rules, the cookie attributes, and the statements themselves can be
   exercised directly by the tests. */

export const SESSION_COOKIE = "kmlabs_session";

/* A shift, not a week: the cookie is a convenience so the code is typed once,
   not a second permanent secret. Twelve hours covers a working day and expires
   overnight; a device that keeps going simply unlocks again. */
export const SESSION_MS = 12 * 60 * 60 * 1000;

/* "Trust this device" on the unlock form. Thirty days is long enough that a
   shop laptop does not ask for the code every morning, and short enough that a
   forgotten shared machine does not hold a permanent key. The row can still be
   deleted; this only changes when the cookie and the row expire on their own. */
export const TRUSTED_SESSION_MS = 30 * 24 * 60 * 60 * 1000;

export function sessionLifetimeMs(trusted) {
  return trusted ? TRUSTED_SESSION_MS : SESSION_MS;
}

/* Long enough that guessing is hopeless (32 random bytes), and the value carries
   no information: it is a row key, not a signed claim. */
export const SESSION_BYTES = 32;

/* The cookie is the whole of the browser's copy, so it must not be readable by a
   script (HttpOnly), must not travel on a cross-site request (Strict), and must
   not cross an insecure link (Secure). Path=/ because every API route needs it.

   Strict rather than Lax is deliberate. Lax still sends the cookie on a cross-site
   POST if it was set within the last two minutes, which is exactly the window a
   forged form submission aims at. */
export function sessionCookie(token, maxAgeMs) {
  var seconds = Math.max(0, Math.floor((Number(maxAgeMs) || 0) / 1000));
  return [
    SESSION_COOKIE + "=" + token,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    "Secure",
    "Max-Age=" + seconds
  ].join("; ");
}

/* Clearing means an empty value with no remaining life. The attributes must match
   the ones it was set with or the browser keeps the original cookie. */
export function clearedSessionCookie() {
  return sessionCookie("", 0);
}

/* A cookie header is a semicolon-separated list. The token is compared verbatim,
   so nothing here decodes or normalizes it. */
export function readSessionToken(cookieHeader) {
  var raw = String(cookieHeader || "");
  if (!raw) return "";
  var parts = raw.split(";");
  for (var i = 0; i < parts.length; i++) {
    var part = parts[i];
    var eq = part.indexOf("=");
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() !== SESSION_COOKIE) continue;
    return part.slice(eq + 1).trim();
  }
  return "";
}

/* Sessions are only sent by the browser on a same-origin request anyway, but the
   server checks for itself rather than trusting that. A request carrying no
   Origin at all (a same-origin form post, curl during setup) is allowed through:
   the cookie is the authentication, and Strict already blocks the cross-site case.

   The check exists because SameSite is a browser guarantee, and this app also
   answers requests from clients that are not browsers. */
export function originAllowed(origin, host, secFetchSite) {
  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") return false;
  var o = String(origin || "").trim();
  if (!o) return true;
  var h = String(host || "").trim();
  if (!h) return false;
  try {
    return new URL(o).host === h;
  } catch (e) {
    return false;
  }
}

/* Expired rows read as absent, so a session cannot outlive its window even if the
   sweep has not run yet. */
export const SESSION_LOOKUP_SQL = `select last_seen_at, role from auth_sessions
 where token_hash = $1 and expires_at > now()`;

/* Written once on unlock. The conflict clause makes a repeated unlock with the
   same token refresh rather than fail, which keeps a double submit harmless. */
export const SESSION_INSERT_SQL = `insert into auth_sessions (token_hash, expires_at, role)
values ($1, now() + make_interval(secs => $2), $3)
on conflict (token_hash) do update
   set expires_at = excluded.expires_at,
       last_seen_at = now(),
       role = excluded.role`;

export const SESSION_DELETE_SQL = "delete from auth_sessions where token_hash = $1";

/* Touch at most once a minute. The stamp poll runs every eight seconds per
   device, and a write per poll would turn a read-only heartbeat into constant
   table churn for no gain: the value is only used to show activity. */
export const SESSION_TOUCH_SQL = `update auth_sessions set last_seen_at = now()
 where token_hash = $1 and last_seen_at < now() - interval '1 minute'`;

export const SESSION_SWEEP_SQL = "delete from auth_sessions where expires_at < now()";
