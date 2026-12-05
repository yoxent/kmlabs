import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  SESSION_BYTES,
  SESSION_COOKIE,
  SESSION_INSERT_SQL,
  SESSION_LOOKUP_SQL,
  SESSION_MS,
  TRUSTED_SESSION_MS,
  clearedSessionCookie,
  originAllowed,
  readSessionToken,
  sessionCookie,
  sessionLifetimeMs,
} from "../lib/session.mjs";

/* The cookie is the whole of the browser's copy of the session, so its attributes
   are the security. These pin them: a quiet change from Strict to Lax, or a lost
   HttpOnly, would reopen the cross-site hole this design is careful about. */
const cookie = sessionCookie("tok123", SESSION_MS);

test("the session cookie cannot be read by script", () => {
  assert.match(cookie, /HttpOnly/);
});

test("the session cookie is not sent on a cross-site request", () => {
  /* Lax still sends it on a cross-site POST within two minutes of being set,
     which is exactly what a forged form aims at. Strict is required. */
  assert.match(cookie, /SameSite=Strict/);
  assert.doesNotMatch(cookie, /SameSite=Lax/);
});

test("the session cookie never crosses an insecure link", () => {
  assert.match(cookie, /Secure/);
});

test("the session cookie is scoped to the whole origin", () => {
  assert.match(cookie, /Path=\//);
});

test("the cookie carries the token verbatim and nothing else", () => {
  assert.ok(cookie.startsWith(`${SESSION_COOKIE}=tok123;`), cookie);
  /* The token is the only secret; no code, name, or claim is attached. */
  assert.equal(cookie.split(";").length, 6);
});

test("the lifetime is a shift, not a permanent key", () => {
  assert.equal(SESSION_MS, 12 * 60 * 60 * 1000);
  assert.match(cookie, /Max-Age=43200/);
});

test("trusting a device stretches the lifetime without making it permanent", () => {
  /* Thirty days covers a shop laptop that stays put; it is still finite so a
     forgotten shared machine does not hold a second secret forever. */
  assert.equal(TRUSTED_SESSION_MS, 30 * 24 * 60 * 60 * 1000);
  assert.equal(sessionLifetimeMs(false), SESSION_MS);
  assert.equal(sessionLifetimeMs(true), TRUSTED_SESSION_MS);
  assert.equal(sessionLifetimeMs(undefined), SESSION_MS);
  const trusted = sessionCookie("tok123", TRUSTED_SESSION_MS);
  assert.match(trusted, /Max-Age=2592000/);
});

test("clearing matches the attributes it was set with", () => {
  /* A cookie is only replaced when path, domain, and SameSite agree, so a bare
     "=;" would leave the original in place. */
  const cleared = clearedSessionCookie();
  assert.match(cleared, new RegExp(`^${SESSION_COOKIE}=;`));
  assert.match(cleared, /Max-Age=0/);
  assert.match(cleared, /Path=\//);
  assert.match(cleared, /HttpOnly/);
  assert.match(cleared, /SameSite=Strict/);
});

test("the token is long enough that guessing is hopeless", () => {
  assert.equal(SESSION_BYTES, 32);
  /* 32 bytes of entropy is the minimum that makes an online guess meaningless. */
  assert.ok(SESSION_BYTES * 8 >= 256);
});

test("a token is read out of a cookie header alongside others", () => {
  const header = `kmlabs-theme=dark; ${SESSION_COOKIE}=abcDEF123; other=1`;
  assert.equal(readSessionToken(header), "abcDEF123");
});

test("a missing or malformed cookie header yields no token", () => {
  assert.equal(readSessionToken(""), "");
  assert.equal(readSessionToken(undefined), "");
  assert.equal(readSessionToken("kmlabs-theme=dark"), "");
  assert.equal(readSessionToken("kmlabs_session"), "");
  /* A cookie whose name merely starts the same must not match. */
  assert.equal(readSessionToken("kmlabs_session_backup=nope"), "");
});

/* The origin check backstops SameSite, which is a browser promise the server
   cannot verify for a non-browser client. */
test("a same-origin request is allowed and a foreign one is not", () => {
  assert.equal(originAllowed("https://shop.example", "shop.example"), true);
  assert.equal(originAllowed("https://evil.example", "shop.example"), false);
});

test("the browser's own hint is honoured when present", () => {
  assert.equal(originAllowed("https://shop.example", "shop.example", "same-origin"), true);
  assert.equal(originAllowed("", "shop.example", "cross-site"), false);
  assert.equal(originAllowed("", "shop.example", "same-site"), false);
});

test("a request with no Origin is allowed, because the cookie is the credential", () => {
  /* A same-origin form post and a setup curl both look like this. Strict has
     already excluded the cross-site browser case. */
  assert.equal(originAllowed("", "shop.example"), true);
  assert.equal(originAllowed(undefined, "shop.example"), true);
});

test("a missing host or an unparseable origin is refused", () => {
  assert.equal(originAllowed("https://shop.example", ""), false);
  assert.equal(originAllowed("not a url", "shop.example"), false);
});

test("an expired session is invisible to the lookup", () => {
  /* The row must be filtered by time, not merely swept later, or a session would
     outlive its window whenever the sweep had not run. */
  assert.match(SESSION_LOOKUP_SQL, /expires_at > now\(\)/);
});

test("the session migration applies and stores only a hash", async () => {
  const sqlText = await readFile("migrations/005_create_auth_sessions.sql", "utf8");
  assert.match(sqlText, /create table if not exists auth_sessions/);
  /* The primary key is the hash, so the table cannot be replayed. */
  assert.match(sqlText, /token_hash text primary key/);
  assert.doesNotMatch(sqlText, /\btoken text\b/, "the raw token must never be stored");
  assert.match(sqlText, /enable row level security/);
});

test("auth_sessions role column migration exists", async () => {
  const sqlText = await readFile("migrations/008_auth_sessions_role.sql", "utf8");
  assert.match(sqlText, /alter table.*auth_sessions/i);
  assert.match(sqlText, /\brole\b/);
  assert.match(sqlText, /kmlabs/);
  assert.match(sqlText, /eddyb/);
});

test("session SQL reads and writes role", async () => {
  assert.match(SESSION_LOOKUP_SQL, /\brole\b/);
  assert.match(SESSION_INSERT_SQL, /\brole\b/);
});
