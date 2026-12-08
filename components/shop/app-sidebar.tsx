"use client";

import * as React from "react";
import { RiArrowDownSLine } from "@remixicon/react";

import {
  CALCULATOR_NAV_CHILDREN,
  CUSTOMER_NAV_CHILDREN,
  INVENTORY_NAV_CHILDREN,
  SHOP_NAV,
  type ShopNavItem,
} from "@/components/shop/shop-nav";
import { useAppearance } from "@/components/shop/use-appearance";
import {
  getKmlabsShop,
  type AccessRole,
  type CalculatorKind,
  type CustomerViewId,
  type InventoryViewId,
} from "@/components/shop/kmlabs-shop";
import { useCustomerView } from "@/components/shop/use-customer-view";
import { useInventoryView } from "@/components/shop/use-inventory-view";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { canAccessCalculatorKind } from "@/lib/calculator-access.mjs";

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

function FlatNavItem({
  item,
  active,
  onNavigate,
}: {
  item: ShopNavItem;
  active: boolean;
  onNavigate: () => void;
}) {
  const Icon = item.icon;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        type="button"
        isActive={active}
        tooltip={item.title}
        onClick={onNavigate}
      >
        <Icon className="size-4" />
        <span>{item.title}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

/** Nested crafts: 3D Printing, Cricut, Laser (see CALCULATOR_NAV_CHILDREN). */
function CalculatorNavItem({
  item,
  section,
  calculatorKind,
  role,
  closeMobile,
}: {
  item: ShopNavItem;
  section: string;
  calculatorKind: CalculatorKind;
  role: AccessRole;
  closeMobile: () => void;
}) {
  const Icon = item.icon;
  const onCalculator = section === "calculator";
  const children = CALCULATOR_NAV_CHILDREN.filter((child) =>
    canAccessCalculatorKind(role, child.id),
  );
  const [open, setOpen] = React.useState(onCalculator);

  React.useEffect(() => {
    if (onCalculator) setOpen(true);
  }, [onCalculator]);

  const openCalculator = React.useCallback(
    (kind: string) => {
      const shop = getKmlabsShop();
      if (shop?.requestCalculatorKind) {
        shop.requestCalculatorKind(kind);
      } else {
        shop?.requestSection("calculator");
      }
      closeMobile();
    },
    [closeMobile],
  );

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="group/collapsible"
    >
      <SidebarMenuItem>
        <CollapsibleTrigger
          render={
            <SidebarMenuButton
              type="button"
              isActive={onCalculator}
              tooltip={item.title}
              className="w-full"
            />
          }
          onClick={() => openCalculator("3d")}
        >
          <Icon className="size-4" />
          <span>{item.title}</span>
          <RiArrowDownSLine className="ml-auto size-4 transition-transform group-data-[open]/collapsible:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <SidebarMenuSub>
            {children.map((child) => (
              <SidebarMenuSubItem key={child.id}>
                <SidebarMenuSubButton
                  render={<button type="button" />}
                  isActive={onCalculator && calculatorKind === child.id}
                  onClick={() => openCalculator(child.id)}
                >
                  <span>{child.title}</span>
                </SidebarMenuSubButton>
              </SidebarMenuSubItem>
            ))}
          </SidebarMenuSub>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  );
}

/** Nested views: Overview and History (see INVENTORY_NAV_CHILDREN). Both roles see both. */
function InventoryNavItem({
  item,
  section,
  inventoryView,
  closeMobile,
}: {
  item: ShopNavItem;
  section: string;
  inventoryView: InventoryViewId;
  closeMobile: () => void;
}) {
  const Icon = item.icon;
  const onInventory = section === "inventory";
  const [open, setOpen] = React.useState(onInventory);

  React.useEffect(() => {
    if (onInventory) setOpen(true);
  }, [onInventory]);

  const openInventory = React.useCallback(
    (view: string) => {
      const shop = getKmlabsShop();
      if (shop?.requestInventoryView) {
        shop.requestInventoryView(view);
      } else {
        shop?.requestSection("inventory");
      }
      closeMobile();
    },
    [closeMobile],
  );

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="group/collapsible">
      <SidebarMenuItem>
        <CollapsibleTrigger
          render={
            <SidebarMenuButton
              type="button"
              isActive={onInventory}
              tooltip={item.title}
              className="w-full"
            />
          }
          onClick={() => openInventory("overview")}
        >
          <Icon className="size-4" />
          <span>{item.title}</span>
          <RiArrowDownSLine className="ml-auto size-4 transition-transform group-data-[open]/collapsible:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <SidebarMenuSub>
            {INVENTORY_NAV_CHILDREN.map((child) => (
              <SidebarMenuSubItem key={child.id}>
                <SidebarMenuSubButton
                  render={<button type="button" />}
                  isActive={onInventory && inventoryView === child.id}
                  onClick={() => openInventory(child.id)}
                >
                  <span>{child.title}</span>
                </SidebarMenuSubButton>
              </SidebarMenuSubItem>
            ))}
          </SidebarMenuSub>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  );
}

/** Nested views: All Customers and Add Customer (see CUSTOMER_NAV_CHILDREN). */
function CustomersNavItem({
  item,
  section,
  customerView,
  closeMobile,
}: {
  item: ShopNavItem;
  section: string;
  customerView: CustomerViewId;
  closeMobile: () => void;
}) {
  const Icon = item.icon;
  const onCustomers = section === "customers";
  const [open, setOpen] = React.useState(onCustomers);

  React.useEffect(() => {
    if (onCustomers) setOpen(true);
  }, [onCustomers]);

  const openCustomers = React.useCallback(
    (view: string) => {
      const shop = getKmlabsShop();
      if (shop?.requestCustomerView) {
        shop.requestCustomerView(view);
      } else {
        shop?.requestSection("customers");
      }
      closeMobile();
    },
    [closeMobile],
  );

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="group/collapsible">
      <SidebarMenuItem>
        <CollapsibleTrigger
          render={
            <SidebarMenuButton
              type="button"
              isActive={onCustomers}
              tooltip={item.title}
              className="w-full"
            />
          }
          onClick={() => openCustomers("all")}
        >
          <Icon className="size-4" />
          <span>{item.title}</span>
          <RiArrowDownSLine className="ml-auto size-4 transition-transform group-data-[open]/collapsible:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <SidebarMenuSub>
            {CUSTOMER_NAV_CHILDREN.map((child) => (
              <SidebarMenuSubItem key={child.id}>
                <SidebarMenuSubButton
                  render={<button type="button" />}
                  isActive={onCustomers && customerView === child.id}
                  onClick={() => openCustomers(child.id)}
                >
                  <span>{child.title}</span>
                </SidebarMenuSubButton>
              </SidebarMenuSubItem>
            ))}
          </SidebarMenuSub>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  );
}

export function AppSidebar() {
  const section = useShopSection();
  const role = useShopRole();
  const calculatorKind = useCalculatorKind();
  const inventoryView = useInventoryView();
  const customerView = useCustomerView();
  const appearance = useAppearance();
  const { setOpenMobile, isMobile } = useSidebar();

  const closeMobile = React.useCallback(() => {
    if (isMobile) setOpenMobile(false);
  }, [isMobile, setOpenMobile]);

  return (
    <Sidebar
      collapsible={appearance.collapse === "offcanvas" ? "offcanvas" : "icon"}
      variant={
        appearance.sidebar === "inset" || appearance.sidebar === "sidebar"
          ? appearance.sidebar
          : "floating"
      }
    >
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              className="pointer-events-none"
              aria-label="KMLabs"
            >
              <span className="flex aspect-square size-9 items-center justify-center overflow-hidden rounded-lg bg-sidebar-accent">
                <img
                  src="/logo.png"
                  alt=""
                  width={28}
                  height={28}
                  className="size-7 object-contain"
                />
              </span>
              <span className="grid flex-1 text-left leading-tight">
                <span className="truncate font-semibold tracking-tight">
                  KMLabs
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  3D · Laser · Paper
                </span>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent className="overscroll-contain">
        <SidebarGroup>
          <SidebarGroupLabel>Shop</SidebarGroupLabel>
          <SidebarMenu>
            {SHOP_NAV.map((item) =>
              item.id === "calculator" ? (
                <CalculatorNavItem
                  key={item.id}
                  item={item}
                  section={section}
                  calculatorKind={calculatorKind}
                  role={role}
                  closeMobile={closeMobile}
                />
              ) : item.id === "inventory" ? (
                <InventoryNavItem
                  key={item.id}
                  item={item}
                  section={section}
                  inventoryView={inventoryView}
                  closeMobile={closeMobile}
                />
              ) : item.id === "customers" ? (
                <CustomersNavItem
                  key={item.id}
                  item={item}
                  section={section}
                  customerView={customerView}
                  closeMobile={closeMobile}
                />
              ) : (
                <FlatNavItem
                  key={item.id}
                  item={item}
                  active={section === item.id}
                  onNavigate={() => {
                    getKmlabsShop()?.requestSection(item.id);
                    closeMobile();
                  }}
                />
              ),
            )}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}