import { notFound } from "next/navigation";
import { isShopSection } from "../../../lib/section-path.mjs";

export const dynamic = "force-dynamic";

export default async function SectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!isShopSection(section)) notFound();
  return null;
}
