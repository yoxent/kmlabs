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

export function matchAccessRole(supplied, kmlabsCode, eddybCode, adminCode) {
  const got = norm(supplied);
  const km = norm(kmlabsCode);
  const ed = norm(eddybCode);
  const ad = norm(adminCode);
  if (!got || !km) return null;
  /* Superset codes first so identical configured secrets unlock as eddyb.
     ADMIN_ACCESS_CODE is a second secret that mints the same role — not a third role. */
  if (ed && safeEqual(got, ed)) return "eddyb";
  if (ad && safeEqual(got, ad)) return "eddyb";
  if (safeEqual(got, km)) return "kmlabs";
  return null;
}

/* Valid session + code header: remint when the code maps to a different role. */
export function gateAfterValidSession(sessionRole, supplied, kmlabsCode, eddybCode, adminCode) {
  const matched = matchAccessRole(supplied, kmlabsCode, eddybCode, adminCode);
  if (matched && matched !== sessionRole) {
    return { usedCode: true, role: matched };
  }
  return { usedCode: false, role: sessionRole };
}

export { canAccessCalculatorKind } from "./calculator-access.mjs";