export const ACCESS_ROLES = Object.freeze(["kmlabs", "eddyb"]);
export const DEFAULT_ACCESS_ROLE = "kmlabs";

function norm(s) {
  return typeof s === "string" ? s.trim() : "";
}

/* Single matcher used by auth.ts and unit tests. timingSafeEqual so the HTTP
   gate does not grow a second string-compare path. */
import { timingSafeEqual } from "node:crypto";

function safeEqual(a, b) {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) {
    const len = Math.max(ab.length, bb.length, 1);
    const pa = Buffer.alloc(len);
    const pb = Buffer.alloc(len);
    ab.copy(pa);
    bb.copy(pb);
    timingSafeEqual(pa, pb);
    return false;
  }
  return timingSafeEqual(ab, bb);
}

export function matchAccessRole(supplied, kmlabsCode, eddybCode) {
  const got = norm(supplied);
  const km = norm(kmlabsCode);
  const ed = norm(eddybCode);
  if (!got || !km) return null;
  /* EddyB first so identical configured secrets unlock as the superset. */
  if (ed && safeEqual(got, ed)) return "eddyb";
  if (safeEqual(got, km)) return "kmlabs";
  return null;
}

export function canAccessCalculatorKind(role, kind) {
  const r = role === "eddyb" ? "eddyb" : DEFAULT_ACCESS_ROLE;
  if (kind === "3d") return true;
  if (kind === "cricut" || kind === "laser") return r === "eddyb";
  return false;
}