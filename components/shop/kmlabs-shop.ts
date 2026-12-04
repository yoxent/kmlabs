/** Bridge the React shell uses to talk to the vanilla shop blob. */
export type KmlabsShopBridge = {
  requestSection: (id: string, trigger?: Element | null) => void;
  getSection: () => string | undefined;
  subscribe: (listener: (section: string) => void) => () => void;
  /** True once the access gate has revealed #appRoot. */
  isUnlocked: () => boolean;
  subscribeUnlocked: (listener: (unlocked: boolean) => void) => () => void;
  getView: (sectionId: string) => unknown | null;
  subscribeView: (sectionId: string, listener: (snap: unknown) => void) => () => void;
  customers: {
    setSearch: (text: string) => void;
    setSort: (key: string) => void;
    setShowCompleted: (on: boolean) => void;
    setMonth: (key: string) => void;
    refresh: () => void;
    load: (id: string) => void;
    delete: (id: string) => void;
    openDemand: (trigger?: Element | null) => void;
    openCost: (trigger?: Element | null) => void;
  };
  production: {
    setSearch: (text: string) => void;
    setView: (view: string) => void;
    setGroup: (group: string) => void;
    setShowCompleted: (on: boolean) => void;
    setSoonDays: (n: number) => void;
    setSort: (key: string) => void;
    setFold: (kind: string, key: string, open: boolean) => void;
    setPrints: (printKeys: string[], ownerIds: string[], checked: boolean) => void;
    setSetDate: (quoteId: string, printKeys: string[], value: string) => void;
    setEntryDate: (quoteId: string, entryId: string, value: string) => void;
    addLegacyDate: (quoteId: string) => void;
    removeLegacyDate: (quoteId: string, entryId: string) => void;
    setMinutes: (quoteId: string, entryId: string, value: string | number) => void;
    setProdStatus: (quoteId: string, status: string) => void;
    clearFocus: () => void;
  };
  materials: {
    setSearch: (text: string) => void;
    setSort: (key: string) => void;
    add: () => void;
    setField: (id: string, field: string, raw: string) => void;
    blurField: (id: string, field: string) => void;
    setEditing: (id: string) => void;
    setOpen: (id: string, open: boolean) => void;
    remove: (id: string, trigger?: Element | null) => void;
    openColor: (materialId: string, colorId: string, trigger?: Element | null) => void;
    removeColor: (materialId: string, colorId: string) => void;
    clearSelectName: () => void;
  };
  products: {
    setSearch: (text: string) => void;
    toggleSort: () => void;
    toggleFoldAll: () => void;
    setOpen: (id: string, open: boolean) => void;
    add: () => void;
    duplicate: (id: string) => void;
    remove: (id: string, trigger?: Element | null) => void;
    copyQuote: (id: string) => void;
    setField: (path: string, raw: string) => void;
    addOther: (productId: string) => void;
    removeOther: (productId: string, lineId: string) => void;
    addLine: (productId: string) => void;
    removeLine: (
      productId: string,
      reqId: string | null,
      partId: string | null,
      index: number,
      trigger?: Element | null,
    ) => void;
    moveLine: (productId: string, index: number, dir: number) => void;
    clearSelectName: () => void;
    setTextsOpen: (open: boolean) => void;
    setTextDraft: (text: string) => void;
    addText: () => void;
    setText: (id: string, text: string) => void;
    removeText: (id: string) => void;
  };
  calculator: {
    setPanelOpen: (id: string, open: boolean) => void;
    setField: (key: string, raw: string) => void;
    blurField: (key: string) => void;
    setPrinterOpen: (id: string, open: boolean) => void;
    setPrinterField: (id: string, field: string, raw: string) => void;
    blurPrinterField: (id: string, field: string) => void;
    addPrinter: () => void;
    removePrinter: (id: string, trigger?: Element | null) => void;
    clearSelectPrinterName: () => void;
  };
  calendar: {
    prevMonth: () => void;
    nextMonth: () => void;
    goToday: () => void;
    peek: (quoteId: string, kind: string, trigger?: Element | null) => void;
  };
};

declare global {
  interface Window {
    __kmlabsShop?: KmlabsShopBridge;
  }
}

export function getKmlabsShop(): KmlabsShopBridge | undefined {
  if (typeof window === "undefined") return undefined;
  return window.__kmlabsShop;
}
