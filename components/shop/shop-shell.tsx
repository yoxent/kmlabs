"use client";

import * as React from "react";

import { AppHeader } from "@/components/shop/app-header";
import { AppSidebar } from "@/components/shop/app-sidebar";
import { AddCustomerPanel } from "@/components/shop/add-customer-panel";
import { CustomersPanel } from "@/components/shop/customers-panel";
import { OrdersPanel } from "@/components/shop/orders-panel";
import { OverviewPanel } from "@/components/shop/overview-panel";
import { MaterialsPanel } from "@/components/shop/materials-panel";
import { InventoryPanel } from "@/components/shop/inventory-panel";
import { InventoryHistoryPanel } from "@/components/shop/inventory-history-panel";
import { InvoicesPanel } from "@/components/shop/invoices-panel";
import { ProductionPanel } from "@/components/shop/production-panel";
import { ProductsPanel } from "@/components/shop/products-panel";
import { CalculatorPanel } from "@/components/shop/calculator-panel";
import { CalculatorPlaceholderPanel } from "@/components/shop/calculator-placeholder-panel";
import {
  getKmlabsShop,
  type AccessRole,
  type CalculatorKind,
} from "@/components/shop/kmlabs-shop";
import { useCustomerView } from "@/components/shop/use-customer-view";
import { useInventoryView } from "@/components/shop/use-inventory-view";
import { canAccessCalculatorKind } from "@/lib/calculator-access.mjs";
import { CalendarPanel } from "@/components/shop/calendar-panel";
import { QuotationPanel } from "@/components/shop/quotation-panel";
import { bindAppearance } from "@/lib/appearance.mjs";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "cn";

/* The order form and access gate are public screens. Shop chrome (sidebar +
   header) only belongs once the gate has opened #appRoot. */
function useShopUnlocked() {
  const [unlocked, setUnlocked] = React.useState(false);

  React.useEffect(() => {
    let unsub: (() => void) | undefined;
    let timer: number | undefined;
    let delay = 50;
    const attach = () => {
      const shop = getKmlabsShop();
      if (!shop?.subscribeUnlocked || !shop.isUnlocked) return false;
      setUnlocked(shop.isUnlocked());
      unsub = shop.subscribeUnlocked(setUnlocked);
      return true;
    };
    const poll = () => {
      if (attach()) return;
      delay = Math.min(Math.round(delay * 1.2), 500);
      timer = window.setTimeout(poll, delay);
    };
    if (!attach()) poll();
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      unsub?.();
    };
  }, []);

  return unlocked;
}

function useShopSection() {
  const [section, setSection] = React.useState("products");

  React.useEffect(() => {
    const shop = getKmlabsShop();
    if (shop?.getSection()) setSection(shop.getSection()!);
    const fromBody = document.body.getAttribute("data-tab");
    if (fromBody) setSection(fromBody);

    const unsub = shop?.subscribe((next) => setSection(next));
    const onAttr = () => {
      const tab = document.body.getAttribute("data-tab");
      if (tab) setSection(tab);
    };
    const obs = new MutationObserver(onAttr);
    obs.observe(document.body, {
      attributes: true,
      attributeFilter: ["data-tab"],
    });
    return () => {
      unsub?.();
      obs.disconnect();
    };
  }, []);

  return section;
}

function useCalculatorKind(): CalculatorKind {
  const [kind, setKind] = React.useState<CalculatorKind>("3d");

  React.useEffect(() => {
    const shop = getKmlabsShop();
    if (!shop?.getCalculatorKind) return;
    setKind(shop.getCalculatorKind());
    return shop.subscribeCalculatorKind?.(setKind);
  }, []);

  return kind;
}

function useShopRole(): AccessRole {
  const [role, setRole] = React.useState<AccessRole>("kmlabs");

  React.useEffect(() => {
    const shop = getKmlabsShop();
    if (!shop?.getRole) return;
    setRole(shop.getRole());
    return shop.subscribeRole?.(setRole);
  }, []);

  return role;
}

export function ShopShell({ children }: { children: React.ReactNode }) {
  const unlocked = useShopUnlocked();
  const section = useShopSection();
  const calculatorKind = useCalculatorKind();
  const role = useShopRole();
  const inventoryView = useInventoryView();
  const customerView = useCustomerView();

  React.useEffect(() => bindAppearance(), []);
  const overviewReact = unlocked && section === "overview";
  const ordersReact = unlocked && section === "orders";
  const customersReact = unlocked && section === "customers";
  const materialsReact = unlocked && section === "materials";
  const inventoryReact = unlocked && section === "inventory";
  const productionReact = unlocked && section === "production";
  const productsReact = unlocked && section === "products";
  const calculatorReact =
    unlocked &&
    section === "calculator" &&
    calculatorKind === "3d" &&
    canAccessCalculatorKind(role, "3d");
  const calculatorPlaceholder =
    unlocked &&
    section === "calculator" &&
    (calculatorKind === "cricut" || calculatorKind === "laser") &&
    canAccessCalculatorKind(role, calculatorKind);
  const invoicesReact = unlocked && section === "invoices";
  const calendarReact = unlocked && section === "calendar";
  const quotationReact = unlocked && section === "quotation";

  React.useEffect(() => {
    if (overviewReact) {
      document.documentElement.dataset.overviewReact = "1";
    } else {
      delete document.documentElement.dataset.overviewReact;
    }
    return () => {
      delete document.documentElement.dataset.overviewReact;
    };
  }, [overviewReact]);

  React.useEffect(() => {
    if (ordersReact) {
      document.documentElement.dataset.ordersReact = "1";
    } else {
      delete document.documentElement.dataset.ordersReact;
    }
    return () => {
      delete document.documentElement.dataset.ordersReact;
    };
  }, [ordersReact]);

  React.useEffect(() => {
    if (customersReact) {
      document.documentElement.dataset.customersReact = "1";
    } else {
      delete document.documentElement.dataset.customersReact;
    }
    return () => {
      delete document.documentElement.dataset.customersReact;
    };
  }, [customersReact]);

  React.useEffect(() => {
    if (materialsReact) {
      document.documentElement.dataset.materialsReact = "1";
    } else {
      delete document.documentElement.dataset.materialsReact;
    }
    return () => {
      delete document.documentElement.dataset.materialsReact;
    };
  }, [materialsReact]);

  React.useEffect(() => {
    if (inventoryReact) {
      document.documentElement.dataset.inventoryReact = "1";
    } else {
      delete document.documentElement.dataset.inventoryReact;
    }
    return () => {
      delete document.documentElement.dataset.inventoryReact;
    };
  }, [inventoryReact]);

  React.useEffect(() => {
    if (productionReact) {
      document.documentElement.dataset.productionReact = "1";
    } else {
      delete document.documentElement.dataset.productionReact;
    }
    return () => {
      delete document.documentElement.dataset.productionReact;
    };
  }, [productionReact]);

  React.useEffect(() => {
    if (productsReact) {
      document.documentElement.dataset.productsReact = "1";
      /* Drop pre-peel `#plist` cards so React alone owns `pn-<id>` (see
         docs/bugs/2026-12-08-products-peel-duplicate-ids.md). Blob
         renderProducts clears again on every paint while the peel is on. */
      const list = document.getElementById("plist");
      if (list) {
        list.innerHTML = "";
        list.removeAttribute("data-sig");
      }
    } else {
      delete document.documentElement.dataset.productsReact;
    }
    return () => {
      delete document.documentElement.dataset.productsReact;
    };
  }, [productsReact]);

  const calculatorReactLayer = calculatorReact || calculatorPlaceholder;

  React.useEffect(() => {
    if (calculatorReactLayer) {
      document.documentElement.dataset.calculatorReact = "1";
    } else {
      delete document.documentElement.dataset.calculatorReact;
    }
    return () => {
      delete document.documentElement.dataset.calculatorReact;
    };
  }, [calculatorReactLayer]);

  React.useEffect(() => {
    if (invoicesReact) {
      document.documentElement.dataset.invoicesReact = "1";
    } else {
      delete document.documentElement.dataset.invoicesReact;
    }
    return () => {
      delete document.documentElement.dataset.invoicesReact;
    };
  }, [invoicesReact]);

  React.useEffect(() => {
    if (quotationReact) {
      document.documentElement.dataset.quotationReact = "1";
    } else {
      delete document.documentElement.dataset.quotationReact;
    }
    return () => {
      delete document.documentElement.dataset.quotationReact;
    };
  }, [quotationReact]);

  return (
    <TooltipProvider delay={0}>
      <SidebarProvider>
        {unlocked ? <AppSidebar /> : null}
        <SidebarInset className="min-w-0">
          {unlocked ? <AppHeader /> : null}
          {/* Orders carries the widest table: eleven columns, most of them a
              status pill. Its panel takes a tighter gutter at md so the cells
              keep their 10px and the row still fits without a sideways scroll,
              while every other section keeps the roomier edge. */}
          <div className={cn("app-main min-w-0 flex-1 p-3 md:p-4", ordersReact && "md:p-3")}>
            {overviewReact ? <OverviewPanel /> : null}
            {ordersReact ? <OrdersPanel /> : null}
            {customersReact && customerView === "all" ? <CustomersPanel /> : null}
            {customersReact && customerView === "new" ? <AddCustomerPanel /> : null}
            {materialsReact ? <MaterialsPanel /> : null}
            {inventoryReact && inventoryView === "overview" ? <InventoryPanel /> : null}
            {inventoryReact && inventoryView === "history" ? <InventoryHistoryPanel /> : null}
            {invoicesReact ? <InvoicesPanel /> : null}
            {productionReact ? <ProductionPanel /> : null}
            {productsReact ? <ProductsPanel /> : null}
            {calculatorReact ? <CalculatorPanel /> : null}
            {calculatorPlaceholder ? (
              <CalculatorPlaceholderPanel
                title={calculatorKind === "cricut" ? "Cricut" : "Laser"}
              />
            ) : null}
            {calendarReact ? <CalendarPanel /> : null}
            {quotationReact ? <QuotationPanel /> : null}
            {children}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
