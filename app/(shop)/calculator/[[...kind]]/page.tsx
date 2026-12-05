import { notFound, redirect } from "next/navigation";
import { cookies } from "next/headers";
import { readSessionRoleFromToken } from "../../../../lib/auth";
import { canAccessCalculatorKind } from "../../../../lib/access-role.mjs";
import { isCalculatorKind } from "../../../../lib/section-path.mjs";
import { SESSION_COOKIE } from "../../../../lib/session.mjs";

export const dynamic = "force-dynamic";

export default async function CalculatorKindPage({
  params,
}: {
  params: Promise<{ kind?: string[] }>;
}) {
  const { kind: parts } = await params;
  if (!parts || parts.length === 0) return null;
  if (parts.length > 1) notFound();

  const raw = parts[0];
  if (!isCalculatorKind(raw)) notFound();
  if (raw === "3d") redirect("/calculator");

  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value ?? "";
  const role = (await readSessionRoleFromToken(token)) ?? "kmlabs";
  if (!canAccessCalculatorKind(role, raw)) redirect("/calculator");
  return null;
}