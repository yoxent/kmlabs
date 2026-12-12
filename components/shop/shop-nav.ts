import type { RemixiconComponentType } from "@remixicon/react";
import {
  RiBillLine,
  RiBox3Line,
  RiCalculatorLine,
  RiCalendarLine,
  RiDashboard3Line,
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
  { id: "overview", title: "Stock" },
  { id: "history", title: "History" },
];

/** Customers views under the nested sidebar parent (ids = `CUSTOMER_VIEWS`); both roles see both. */
export const CUSTOMER_NAV_CHILDREN: ShopNavChild[] = [
  { id: "all", title: "All Customers" },
  { id: "new", title: "Add Customer" },
];

/** Labels match `TABS` in webapp/index.html; ids match Stage A section-path. */
export const SHOP_NAV: ShopNavItem[] = [
  { id: "overview", title: "Overview", icon: RiDashboard3Line },
  { id: "products", title: "Products", icon: RiBox3Line },
  { id: "materials", title: "Materials", icon: RiDropLine },
  { id: "inventory", title: "Inventory", icon: RiStackLine },
  { id: "calculator", title: "Calculator", icon: RiCalculatorLine },
  { id: "quotation", title: "Quotation", icon: RiFileList3Line },
  { id: "orders", title: "Orders", icon: RiShoppingBagLine },
  { id: "customers", title: "Customers", icon: RiGroupLine },
  /* Issued bills. The section is its own list (no nested view): the paper stays
     beside the Quotation editor, so there is no second place to write one. */
  { id: "invoices", title: "Invoices", icon: RiBillLine },
  { id: "production", title: "Production", icon: RiPrinterLine },
  { id: "calendar", title: "Calendar", icon: RiCalendarLine },
];

export function shopNavTitle(id: string): string {
  const hit = SHOP_NAV.find((item) => item.id === id);
  return hit ? hit.title : id;
}
