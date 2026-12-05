/** Client-safe calculator kind access (no node:crypto). */
export const DEFAULT_ACCESS_ROLE = "kmlabs";

export function canAccessCalculatorKind(role, kind) {
  const r = role === "eddyb" ? "eddyb" : DEFAULT_ACCESS_ROLE;
  if (kind === "3d") return true;
  if (kind === "cricut" || kind === "laser") return r === "eddyb";
  return false;
}