import ShopUI from "../shop-ui";
import { ShopShell } from "@/components/shop/shop-shell";

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return (
    <ShopShell>
      <ShopUI />
      {children}
    </ShopShell>
  );
}
