import { notFound, redirect } from "next/navigation";
import { isInventoryView } from "../../../../lib/section-path.mjs";

export const dynamic = "force-dynamic";

/* `/inventory` is Overview and `/inventory/history` is History, for both roles.
   `/inventory/overview` is the same page as `/inventory`, so it redirects there;
   any other child, or a third segment, is not a page. The shop itself is the
   layout's ShopUI, so this page renders nothing. */
export default async function InventoryViewPage({
  params,
}: {
  params: Promise<{ view?: string[] }>;
}) {
  const { view: parts } = await params;
  if (!parts || parts.length === 0) return null;
  if (parts.length > 1) notFound();

  const raw = parts[0];
  if (!isInventoryView(raw)) notFound();
  if (raw === "overview") redirect("/inventory");
  return null;
}
