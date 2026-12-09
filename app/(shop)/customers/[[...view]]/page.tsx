import { notFound, redirect } from "next/navigation";
import { isCustomerView } from "../../../../lib/section-path.mjs";

export const dynamic = "force-dynamic";

/* `/customers` is All Customers and `/customers/new` is Add Customer, for both
   roles. `/customers/all` is the same page as `/customers`, so it redirects
   there; any other child, or a third segment, is not a page. The shop itself is
   the layout's ShopUI, so this page renders nothing. */
export default async function CustomerViewPage({
  params,
}: {
  params: Promise<{ view?: string[] }>;
}) {
  const { view: parts } = await params;
  if (!parts || parts.length === 0) return null;
  if (parts.length > 1) notFound();

  const raw = parts[0];
  if (!isCustomerView(raw)) notFound();
  if (raw === "all") redirect("/customers");
  return null;
}
