function firstSet(names) {
  for (const name of names) {
    const value = process.env[name]?.trim() ?? "";
    if (value !== "") return value;
  }
  return "";
}

/* App traffic. The Vercel Supabase integration sets POSTGRES_URL to the
   transaction pooler. DATABASE_URL remains a fallback. */
export function resolveDatabaseUrl() {
  return firstSet(["POSTGRES_URL", "POSTGRES_PRISMA_URL", "DATABASE_URL"]);
}

/* Migrations take a session advisory lock. Prefer the non-pooling Supabase
   URL (direct, or session mode on port 5432). */
export function resolveDirectDatabaseUrl() {
  return firstSet([
    "POSTGRES_URL_NON_POOLING",
    "DIRECT_URL",
    "DATABASE_URL_UNPOOLED",
    "POSTGRES_URL",
    "DATABASE_URL",
  ]);
}

/* pg 8.16+ treats sslmode=require as verify-full. Supabase signs with its own
   CA, which Node does not trust, so the Vercel migrate step dies with
   SELF_SIGNED_CERT_IN_CHAIN. uselibpqcompat restores libpq's require: encrypt
   the session, and leave CA checks to verify-full. */
export function pgConfig(connectionString) {
  let mode = "";
  try {
    mode = new URL(connectionString).searchParams.get("sslmode") ?? "";
  } catch {
    mode = "";
  }
  if (mode !== "require" && mode !== "prefer" && mode !== "verify-ca") {
    return { connectionString };
  }
  if (/[?&]uselibpqcompat=true(?:&|$)/.test(connectionString)) {
    return { connectionString };
  }
  const joiner = connectionString.includes("?") ? "&" : "?";
  return { connectionString: `${connectionString}${joiner}uselibpqcompat=true` };
}

/* Transaction-mode poolers drop session advisory locks. Supabase session mode
   uses the pooler host on port 5432 and can hold the lock, so that URL is allowed. */
export function looksLikePooler(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return /:6543\b|pgbouncer=true|pooler/i.test(url);
  }
  if (parsed.searchParams.get("pgbouncer") === "true") return true;
  if (parsed.port === "6543") return true;
  const host = parsed.hostname;
  if (/pooler\.supabase\.com$/i.test(host) && parsed.port === "5432") return false;
  if (/pooler/i.test(host)) return true;
  return false;
}
