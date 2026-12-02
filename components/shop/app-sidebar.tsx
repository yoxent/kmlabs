"use client";

import * as React from "react";

import { SHOP_NAV } from "@/components/shop/shop-nav";
import { getKmlabsShop } from "@/components/shop/kmlabs-shop";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";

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

export function AppSidebar() {
  const section = useShopSection();
  const { setOpenMobile, isMobile } = useSidebar();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border px-3 py-3">
        <div className="truncate px-1 text-sm font-semibold tracking-tight">
          KMLabs
        </div>
      </SidebarHeader>
      <SidebarContent className="overscroll-contain">
        <SidebarGroup>
          <SidebarGroupLabel>Shop</SidebarGroupLabel>
          <SidebarMenu>
            {SHOP_NAV.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <SidebarMenuItem key={item.id}>
                  <SidebarMenuButton
                    type="button"
                    isActive={active}
                    tooltip={item.title}
                    onClick={() => {
                      getKmlabsShop()?.requestSection(item.id);
                      if (isMobile) setOpenMobile(false);
                    }}
                  >
                    <Icon className="size-4" />
                    <span>{item.title}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}
