export type AccessRole = "kmlabs" | "eddyb";
export type CalculatorKind = "3d" | "cricut" | "laser";
export type InventoryViewId = "overview" | "history";
export type CustomerViewId = "all" | "new";
/** Add Customer either starts a quote or says why it did not. */
/** Add Customer's duplicate guard: the customer the typed fields already name. */
export type CustomerMatch = {
  key: string;
  /**
   * Empty when this is a by-name row the shop never filed: the form then offers
   * to add the buyer as a customer, never to open one of that row's quotes.
   */
  customerId: string;
  name: string;
  quoteCount: number;
  matchedBy: "contact" | "name";
  /** That customer's newest quote — what the form offers to open instead. */
  quoteId: string;

};
export type CustomerWriteResult =
  | { ok: true; duplicate?: CustomerMatch }
  | { ok: false; message: string };
/** A stock write either lands or says why it did not; the panel shows the message. */
export type InventoryWriteResult = { ok: true } | { ok: false; message: string };
/** Issuing an invoice either lands with its number or says why it did not. The id
    is the bill this page minted and `quoteId` the quote it billed, so a note can
    name the bill the list really holds when a race replaced this one. */
export type InvoiceWriteResult =
  | { ok: true; number: string; id?: string; quoteId?: string }
  | { ok: false; message: string };
/** A void either lands (it was already set, or is now) or says why it did not. It
    names the quote the bill froze, so the page can offer the replacement. */
export type InvoiceVoidResult =
  | { ok: true; quoteId?: string }
  | { ok: false; message: string };

/** Bridge the React shell uses to talk to the vanilla shop blob. */
export type KmlabsShopBridge = {
  requestSection: (id: string, trigger?: Element | null) => void;
  getSection: () => string | undefined;
  subscribe: (listener: (section: string) => void) => () => void;
  getRole: () => AccessRole;
  subscribeRole: (listener: (role: AccessRole) => void) => () => void;
  getCalculatorKind: () => CalculatorKind;
  subscribeCalculatorKind: (listener: (kind: CalculatorKind) => void) => () => void;
  requestCalculatorKind: (kind: string, trigger?: Element | null) => void;
  getInventoryView: () => InventoryViewId;
  subscribeInventoryView: (listener: (view: InventoryViewId) => void) => () => void;
  requestInventoryView: (view: string, trigger?: Element | null) => void;
  getCustomerView: () => CustomerViewId;
  subscribeCustomerView: (listener: (view: CustomerViewId) => void) => () => void;
  requestCustomerView: (view: string, trigger?: Element | null) => void;
  /** True once the access gate has revealed #appRoot. */
  isUnlocked: () => boolean;
  subscribeUnlocked: (listener: (unlocked: boolean) => void) => () => void;
  getView: (sectionId: string) => unknown | null;
  subscribeView: (sectionId: string, listener: (snap: unknown) => void) => () => void;
  /** The shop's one confirm dialog, so a panel asks a question the same way. */
  openConfirm?: (opts: Record<string, unknown>) => void;
  customers: {
    setSearch: (text: string) => void;
    /** The directory column the shop pressed: `name`, `balance` or `activity`.
     *  The blob owns the toggle, so neither table decides what a second press does. */
    sortBy: (key: string) => void;
    /** Open that buyer's quotes: switches to Orders with the row filter on. */
    showCustomer: (key: string) => void;
    /** Open the Add Customer submenu. */
    openAdd: () => void;
    /** Start a quote for a new buyer; mints the customer id and opens Quotation. */
    addCustomer: (fields: {
      buyer: string;
      contact?: string;
      address?: string;
      /** Skip the duplicate guard: the shop chose to add a second customer. */
      force?: boolean;
    }) => CustomerWriteResult;
    /** Open a saved quote on the Quotation tab (the duplicate guard's way out). */
    openCustomerQuote: (id: string) => CustomerWriteResult;
    /**
     * File a name-only buyer under a customer that already exists: one map entry,
     * no stored quote rewritten (a completed order cannot take an id).
     */
    file: (key: string, id: string) => CustomerWriteResult;
    /** Undo one join: the row comes back, no stored quote is rewritten. */
    unfile: (key: string) => CustomerWriteResult;
    /**
     * Merge one filed customer into another: every quote of `from` groups under
     * `to` through the alias map, and `to` keeps its name.
     */
    merge: (from: string, to: string) => CustomerWriteResult;
    /** Rename one customer: the id and its quotes stay, only the name changes. */
    rename: (id: string, name: string) => CustomerWriteResult;
  };
  invoices: {
    /** The one write: freeze a saved quote into a bill with the next INV number. */
    issue: (quoteId: string) => InvoiceWriteResult;
    /** Cancel a bill. The record stays; the quote can be billed again. */
    void: (invoiceId: string, reason?: string) => InvoiceVoidResult;
    setSearch: (text: string) => void;
  };
  orders: {
    clearCustomerFilter: () => void;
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
    setColorsInStock: (materialId: string, inStock: boolean) => void;
    removeColor: (materialId: string, colorId: string) => void;
    clearSelectName: () => void;
  };
  inventory: {
    setSearch: (text: string) => void;
    setStatus: (status: string) => void;
    setHistSearch: (text: string) => void;
    setHistSpool: (id: string) => void;
    setHistKind: (kind: string) => void;
    setHistFrom: (day: string) => void;
    setHistTo: (day: string) => void;
    clearHistFilters: () => void;
    setNotDeductedOpen?: (open: boolean) => void;
    receive: (materialId: string, colorId: string, grams: string) => InventoryWriteResult;
    adjust: (materialId: string, colorId: string, nextGrams: string) => InventoryWriteResult;
    /* What Adjust would save for this text (a sum like "500-25" is evaluated), or
       null where it refuses. Absent on a blob older than this panel. */
    previewGrams?: (raw: string) => number | null;
    setWarnGrams: (raw: string) => InventoryWriteResult;
    deductSkipped?: (rowId: string) => InventoryWriteResult;
    dismissSkipped?: (rowId: string) => InventoryWriteResult;
  };
  products: {
    setSearch: (text: string) => void;
    filterCategory: (id: string) => void;
    addCategory: (name: string) => boolean;
    renameCategory: (id: string, name: string) => boolean;
    removeCategory: (id: string) => boolean;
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
    removeText: (id: string, trigger?: Element | null) => void;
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
    /** One ad week, starting today and running seven days, at zero. */
    addAdWeek: () => void;
    setAdWeekField: (id: string, field: string, raw: string) => void;
    removeAdWeek: (id: string) => void;
  };
  calendar: {
    prevMonth: () => void;
    nextMonth: () => void;
    goToday: () => void;
    peek: (quoteId: string, kind: string, trigger?: Element | null) => void;
  };
  quotation: {
    refresh: () => void;
    newQuote: () => void;
    saveQuote: () => void;
    setRateSet: (id: string) => void;
    previewImage: () => void;
    copyImage: () => void;
    downloadPng: () => void;
    setField: (key: string, raw: string) => void;
    /** File this quote under one customer directory row: id and name in one write. */
    pickCustomer: (key: string) => void;
    setFold: (name: string, open: boolean) => void;
    setStatus: (kind: string, value: string) => void;
    setStatusDate: (kind: string, value: string) => void;
    /** Leaves this draft for another section (Inventory, Calendar). */
    openSection: (id: string) => void;
    setDownPaymentDue: (raw: string) => void;
    addPayment: () => void;
    removePayment: (id: string) => void;
    setPayment: (id: string, field: string, raw: string) => void;
    setPaymentFocus: (on: boolean) => void;
    setSocial: (index: number, field: string, raw: string) => void;
    addSocial: () => void;
    removeSocial: (index: number) => void;
    openSavedPicker: () => void;
    closeSavedPicker: (restore?: boolean) => void;
    setSavedSearch: (text: string) => void;
    moveSavedPick: (delta: number) => void;
    pickSaved: (id?: string) => void;
    deleteSaved: () => void;
    addLine: () => void;
    removeLine: (id: string) => void;
    setLineOpen: (id: string, open: boolean) => void;
    setLineField: (id: string, field: string, raw: string) => void;
    openProductPick: (lineId: string) => void;
    setProductSearch: (lineId: string, text: string) => void;
    moveProductPick: (delta: number) => void;
    pickProduct: (lineId: string, productId?: string) => void;
    setProductPickFocus: (on: boolean) => void;
    setLineColorsOpen: (lineId: string, open: boolean) => void;
    setLinePrintOpen: (lineId: string, open: boolean) => void;
    setPrintText: (lineId: string, partName: string, raw: string) => void;
    setPrintPreset: (lineId: string, partName: string, presetId: string) => void;
    setPrintFee: (lineId: string, partName: string, fee: string) => void;
    openLineColor: (
      lineId: string,
      partKey: string,
      wayId?: string,
      trigger?: Element | null,
    ) => void;
    openLineColors: (lineId: string, trigger?: Element | null) => void;
    addColorway: (lineId: string) => void;
    removeColorway: (lineId: string, wayId: string) => void;
    setColorwayQty: (lineId: string, wayId: string, raw: string) => void;
    addSpecial: () => void;
    removeSpecial: (id: string) => void;
    setSpecial: (id: string, field: string, raw: string) => void;
    setPreviewFlag: (key: string, on: boolean) => void;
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
