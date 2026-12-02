import type { RemixiconComponentType } from "@remixicon/react";
import {
  RiBox3Line,
  RiCalculatorLine,
  RiCalendarLine,
  RiDropLine,
  RiFileList3Line,
  RiGroupLine,
  RiPrinterLine,
} from "@remixicon/react";

export type ShopNavItem = {
  id: string;
  title: string;
  icon: RemixiconComponentType;
};

/** Labels match `TABS` in webapp/index.html; ids match Stage A section-path. */
export const SHOP_NAV: ShopNavItem[] = [
  { id: "products", title: "Products", icon: RiBox3Line },
  { id: "materials", title: "Materials", icon: RiDropLine },
  { id: "calculator", title: "Calculator", icon: RiCalculatorLine },
  { id: "quotation", title: "Quotation", icon: RiFileList3Line },
  { id: "customers", title: "Customers", icon: RiGroupLine },
  { id: "production", title: "Production", icon: RiPrinterLine },
  { id: "calendar", title: "Calendar", icon: RiCalendarLine },
];

export function shopNavTitle(id: string): string {
  const hit = SHOP_NAV.find((item) => item.id === id);
  return hit ? hit.title : id;
}
