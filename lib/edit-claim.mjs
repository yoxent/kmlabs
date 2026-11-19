/* Who has a record open. Kept free of database and runtime imports so the rules
   can be exercised directly: which claims count as live, when a stale one stops
   counting, and what the next person is told.

   This is a warning, not a lock. A lock's failure mode is a record nobody can
   open again because one laptop slept mid-edit; a claim that expires on its own
   has no such failure. */

/* A claim older than this is treated as gone. Comfortably longer than the 3s
   poll so a live page never flickers out of the list, and short enough that a
   closed laptop stops worrying anyone within a minute. */
export const CLAIM_TTL_MS = 60_000;

/* Heartbeats are written at most this often per device. The page polls every 3s,
   but recording every poll would be a write every 3s forever for no extra
   accuracy: the claim only needs to be fresher than the TTL. */
export const CLAIM_REFRESH_MS = 15_000;

export function claimIsLive(seenAt, now) {
  var seen = seenAt instanceof Date ? seenAt.getTime() : Date.parse(String(seenAt));
  if (!isFinite(seen)) return false;
  var t = Number(now === undefined ? Date.now() : now);
  return t - seen < CLAIM_TTL_MS;
}

/* Drop claims that went stale. Cheap because the read already knows the time. */
export function liveClaims(rows, now) {
  return (rows || []).filter(function (r) {
    return r && typeof r.device_id === "string" && claimIsLive(r.seen_at, now);
  });
}

/* The devices holding a record, excluding this one. The page needs the others
   only: telling someone they are editing it themselves is noise. */
export function otherDevices(rows, myDeviceId, now) {
  return liveClaims(rows, now)
    .filter(function (r) { return r.device_id !== myDeviceId; })
    .map(function (r) {
      return { deviceId: r.device_id, label: String(r.label || "").trim() };
    });
}

/* What to show the next person. A label is whatever that device called itself;
   when it sent none, the wording still has to make sense. */
export function claimWarning(others) {
  var list = others || [];
  if (!list.length) return "";
  var names = list.map(function (d) { return d.label || "another device"; });
  if (names.length === 1) return names[0] + " has this order open.";
  if (names.length === 2) return names[0] + " and " + names[1] + " have this order open.";
  return names[0] + " and " + (names.length - 1) + " others have this order open.";
}

/* One row per device is enough; re-claiming refreshes it rather than piling up
   history nobody reads. */
export const CLAIM_UPSERT_SQL = `insert into edit_claims (record_id, device_id, label, seen_at)
values ($1, $2, $3, now())
on conflict (record_id, device_id) do update
   set label = excluded.label,
       seen_at = now()`;

/* Only claims this device made are its to release. */
export const CLAIM_RELEASE_SQL = "delete from edit_claims where device_id = $1";

/* Stale rows are removed as they are noticed, so the table cannot grow without
   bound and no scheduler is needed. */
export const CLAIM_SWEEP_SQL = "delete from edit_claims where seen_at < now() - make_interval(secs => $1)";

/* Reading a record's claims. The caller filters by time, so a row that expired a
   moment ago cannot block anyone while the sweep catches up. */
export const CLAIM_LIST_SQL = `select record_id, device_id, label, seen_at
  from edit_claims
 where record_id = $1`;
