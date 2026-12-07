import type { RemixiconComponentType } from "@remixicon/react";
import {
  RiBox3Line,
  RiCalculatorLine,
  RiCalendarLine,
  RiDropLine,
  RiFileList3Line,
  RiGroupLine,
  RiPrinterLine,
  RiShoppingBagLine,
  RiStackLine,
} from "@remixicon/react";

export type ShopNavItem = {
  id: string;
  title: string;
  icon: RemixiconComponentType;
};

export type ShopNavChild = {
  id: string;
  title: string;
};

/** Calculator craft rows under the nested sidebar parent (ids = calculator kinds). */
export const CALCULATOR_NAV_CHILDREN: ShopNavChild[] = [
  { id: "3d", title: "3D Printing" },
  { id: "cricut", title: "Cricut" },
  { id: "laser", title: "Laser" },
];

/** Inventory views under the nested sidebar parent (ids = `INVENTORY_VIEWS`); both roles see both. */
export const INVENTORY_NAV_CHILDREN: ShopNavChild[] = [
  { id: "overview", title: "Overview" },
  { id: "history", title: "History" },
];

/** Labels match `TABS` in webapp/index.html; ids match Stage A section-path. */
export const SHOP_NAV: ShopNavItem[] = [
  { id: "products", title: "Products", icon: RiBox3Line },
  { id: "materials", title: "Materials", icon: RiDropLine },
  { id: "inventory", title: "Inventory", icon: RiStackLine },
  { id: "calculator", title: "Calculator", icon: RiCalculatorLine },
  { id: "quotation", title: "Quotation", icon: RiFileList3Line },
  { id: "orders", title: "Orders", icon: RiShoppingBagLine },
  { id: "production", title: "Production", icon: RiPrinterLine },
  { id: "calendar", title: "Calendar", icon: RiCalendarLine },
];

export function shopNavTitle(id: string): string {
  const hit = SHOP_NAV.find((item) => item.id === id);
  return hit ? hit.title : id;
}
