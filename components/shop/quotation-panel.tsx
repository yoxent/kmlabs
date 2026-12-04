"use client";

import * as React from "react";
import { createPortal } from "react-dom";

import { getKmlabsShop } from "@/components/shop/kmlabs-shop";
import { Button } from "@/components/ui/button";
import { cn } from "cn";

type RateSet = { id: string; label: string; selected: boolean };
type Social = { platform: string; handle: string };
type Special = { id: string; amount: string; note: string };
type Payment = { id: string; amount: number; amountText: string; date: string };
type ColorPick = {
  partKey: string;
  partLabel: string;
  materialId: string;
  colorId: string;
  swatch: string;
  name: string;
};

type ColorWay = {
  id: string;
  index: number;
  qty: number;
  qtyEditable: boolean;
  qtyMax: number;
  incomplete: boolean;
  missingLabel: string;
  picks: ColorPick[];
};

type LineColors = {
  open: boolean;
  grouped: boolean;
  summary: string;
  empty: string;
  parts: { key: string; label: string; materialId: string }[];
  ways: ColorWay[];
  addLabel: string;
};

type LineSnap = {
  id: string;
  index: number;
  name: string;
  productLabel: string;
  open: boolean;
  qty: number;
  unitPrice: number;
  unitPriceReadOnly: boolean;
  discountMode: string;
  discountScope: string;
  discount: number;
  lineTotalLabel: string;
  productionLabel: string;
  notes: string;
  colors?: LineColors;
};

type SavedPickRow = {
  id: string;
  numberLabel: string;
  buyerLabel: string;
  totalLabel: string;
  isTest: boolean;
  selected: boolean;
  active: boolean;
};

type ProductPickRow = { id: string; name: string; active: boolean };

export type QuotationSnapshot = {
  saveLabel: string;
  numberLabel: string;
  date: string;
  deliveryDate: string;
  isTest: boolean;
  completedLocked: boolean;
  buyerHint: boolean;
  buyer: string;
  deliveryMode: string;
  deliveryModes: string[];
  contact: string;
  address: string;
  socials: Social[];
  socialPlatforms: string[];
  notes: string;
  packing: string;
  rushFee: string;
  shipping: string;
  feeSummary: string;
  specialSummary: string;
  specials: Special[];
  downPaymentDue: string;
  payments: Payment[];
  orderStatus: string;
  payStatus: string;
  deliveryStatus: string;
  productionStatus: string;
  orderStatuses: string[];
  payStatuses: string[];
  deliveryStatuses: string[];
  productionStatuses: string[];
  orderStatusDate: string;
  payStatusDate: string;
  deliveryStatusDate: string;
  productionStatusDate: string;
  folds: {
    quote: boolean;
    buyer: boolean;
    client: boolean;
    special: boolean;
    fee: boolean;
  };
  lines: LineSnap[];
  lineCountLabel: string;
  grandLabel: string;
  previewFlags: Record<string, boolean>;
  previewFlagDefs: { key: string; label: string }[];
  rateSets: RateSet[];
  deleteSavedVisible: boolean;
  savedLabel: string;
  savedSearchText?: string;
  savedPick?: {
    open: boolean;
    query: string;
    active: number;
    emptyLabel: string;
    rows: SavedPickRow[];
  };
  productPick?: {
    lineId: string;
    open: boolean;
    query: string;
    active: number;
    emptyLabel: string;
    rows: ProductPickRow[];
  };
  footNote: string;
};

const fieldClass =
  "h-8 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-sm";
const shopThTd =
  "[&_th]:px-2 [&_td]:px-2 [&_th]:py-1.5 [&_td]:py-1.5 [&_th]:text-sm [&_td]:text-sm";

function useQuotationSnapshot(): QuotationSnapshot | null {
  const [snap, setSnap] = React.useState<QuotationSnapshot | null>(null);

  React.useEffect(() => {
    let unsub: (() => void) | undefined;
    let timer: number | undefined;
    let delay = 50;
    const attach = () => {
      const shop = getKmlabsShop();
      if (!shop?.subscribeView) return false;
      const initial = shop.getView("quotation");
      if (initial) setSnap(initial as QuotationSnapshot);
      unsub = shop.subscribeView("quotation", (next) => {
        setSnap(next as QuotationSnapshot | null);
      });
      /* Peel flag is set in the same React commit as this mount; blob paint may
         have run one tick earlier without it. Ask for a rebuild once. */
      shop.quotation?.refresh?.();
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

  return snap;
}

function useHost(id: string) {
  const [host, setHost] = React.useState<HTMLElement | null>(null);
  React.useEffect(() => {
    setHost(document.getElementById(id));
    const obs = new MutationObserver(() => setHost(document.getElementById(id)));
    obs.observe(document.documentElement, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, [id]);
  return host;
}

function StatusField({
  label,
  statusId,
  status,
  statuses,
  date,
  locked,
  onStatus,
  onDate,
}: {
  label: string;
  statusId: string;
  status: string;
  statuses: string[];
  date: string;
  locked: boolean;
  onStatus: (v: string) => void;
  onDate: (v: string) => void;
}) {
  return (
    <div className="field min-w-0">
      <label className="mb-1 block text-xs text-muted-foreground" htmlFor={statusId}>
        {label}
      </label>
      <div className="status-row flex gap-2">
        <select
          id={statusId}
          className={fieldClass}
          value={status}
          disabled={locked}
          onChange={(e) => onStatus(e.target.value)}
        >
          {statuses.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <input
          type="date"
          className={fieldClass}
          value={date}
          disabled={locked}
          aria-label={label + " date"}
          onChange={(e) => onDate(e.target.value)}
        />
      </div>
    </div>
  );
}

/** Presentational Quotation editor; preview paper + canvas stay blob-owned. */
export function QuotationPanel() {
  const editorHost = useHost("quotationReactHost");
  const settingsHost = useHost("quotationPreviewSettingsHost");
  const snap = useQuotationSnapshot();

  if (!snap || !editorHost) return null;
  const q = getKmlabsShop()?.quotation;

  const editor = (
    <div className={cn("mb-4 flex min-w-0 flex-col gap-3", shopThTd)} data-quotation-panel>
      <div className="quote-toolbar flex flex-wrap items-center justify-between gap-2">
        <div className="quote-actions flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={() => q?.newQuote()}>
            New quote
          </Button>
          <Button type="button" onClick={() => q?.saveQuote()}>
            {snap.saveLabel}
          </Button>
          <div className="rate-set-pick flex items-center gap-2">
            <label htmlFor="qRateSetReact" className="text-xs text-muted-foreground">
              Rate slot
            </label>
            <select
              id="qRateSetReact"
              className={fieldClass}
              aria-label="Which rate slot this order costs at"
              value={snap.rateSets.find((r) => r.selected)?.id || ""}
              onChange={(e) => q?.setRateSet(e.target.value)}
            >
              {snap.rateSets.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="preview-actions flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => q?.previewImage()}>
            Preview image
          </Button>
          <Button type="button" onClick={() => q?.copyImage()}>
            Copy image
          </Button>
          <Button type="button" variant="outline" onClick={() => q?.downloadPng()}>
            Download PNG
          </Button>
          <Button type="button" variant="outline" onClick={() => q?.printPdf()}>
            Save as PDF
          </Button>
        </div>
      </div>

      <div className="qeditor stack flex flex-col gap-3">
        <section className={cn("card rounded-lg border border-border p-3", !snap.folds.quote && "opacity-90")}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Quote</h2>
            <Button type="button" variant="ghost" size="sm" onClick={() => q?.setFold("quote", !snap.folds.quote)}>
              {snap.folds.quote ? "Fold" : "Unfold"}
            </Button>
          </div>
          {snap.folds.quote ? (
            <div className="flex flex-col gap-3">
              <div className="grid gap-3 md:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground">Quote no.</label>
                  <output className="ro-field block rounded-md border border-input px-2 py-1.5 text-sm" aria-live="polite">
                    {snap.numberLabel}
                  </output>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground" htmlFor="qDateReact">
                    Quote date
                  </label>
                  <input
                    id="qDateReact"
                    type="date"
                    className={fieldClass}
                    value={snap.date}
                    disabled={snap.completedLocked}
                    onChange={(e) => q?.setField("date", e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground" htmlFor="qDeliveryDateReact">
                    Delivery date
                  </label>
                  <input
                    id="qDeliveryDateReact"
                    type="date"
                    className={fieldClass}
                    value={snap.deliveryDate}
                    disabled={snap.completedLocked}
                    onChange={(e) => q?.setField("deliveryDate", e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs text-muted-foreground" htmlFor="qSavedSearchReact">
                  Saved quotes
                </label>
                <div className="flex gap-2">
                  <div className="relative min-w-0 flex-1">
                    <input
                      id="qSavedSearchReact"
                      type="text"
                      role="combobox"
                      aria-expanded={!!snap.savedPick?.open}
                      aria-controls="qSavedListReact"
                      aria-autocomplete="list"
                      className={fieldClass}
                      placeholder="Search a quote number, buyer, or amount"
                      value={snap.savedPick?.open ? snap.savedPick.query : snap.savedSearchText || snap.savedLabel || ""}
                      onFocus={() => q?.openSavedPicker()}
                      onChange={(e) => q?.setSavedSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "ArrowDown") {
                          e.preventDefault();
                          q?.moveSavedPick(1);
                        } else if (e.key === "ArrowUp") {
                          e.preventDefault();
                          q?.moveSavedPick(-1);
                        } else if (e.key === "Enter") {
                          e.preventDefault();
                          q?.pickSaved();
                        } else if (e.key === "Escape") {
                          e.preventDefault();
                          q?.closeSavedPicker();
                        }
                      }}
                      onBlur={() => {
                        window.setTimeout(() => q?.closeSavedPicker(), 150);
                      }}
                    />
                    {snap.savedPick?.open ? (
                      <ul
                        id="qSavedListReact"
                        role="listbox"
                        className="absolute left-0 right-0 top-[calc(100%+4px)] z-40 max-h-[min(46vh,320px)] overflow-auto rounded-md border border-border bg-background p-1 shadow-md"
                      >
                        {snap.savedPick.rows.length ? (
                          snap.savedPick.rows.map((row) => (
                            <li key={row.id} role="option" aria-selected={row.selected}>
                              <button
                                type="button"
                                className={cn(
                                  "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm",
                                  row.active && "bg-muted",
                                )}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => q?.pickSaved(row.id)}
                              >
                                <span className="font-medium tabular-nums">{row.numberLabel}</span>
                                <span className="min-w-0 flex-1 truncate">{row.buyerLabel}</span>
                                {row.isTest ? <span className="text-xs text-muted-foreground">Test</span> : null}
                                <span className="tabular-nums text-muted-foreground">{row.totalLabel}</span>
                              </button>
                            </li>
                          ))
                        ) : (
                          <li className="px-2 py-1.5 text-sm text-muted-foreground" role="presentation">
                            {snap.savedPick.emptyLabel}
                          </li>
                        )}
                      </ul>
                    ) : null}
                  </div>
                  {snap.deleteSavedVisible ? (
                    <Button type="button" variant="destructive" size="sm" onClick={() => q?.deleteSaved()}>
                      Delete
                    </Button>
                  ) : null}
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={snap.isTest}
                  disabled={snap.completedLocked}
                  onChange={(e) => q?.setField("isTest", e.target.checked ? "1" : "")}
                />
                Test quote
              </label>
              <div className="grid gap-3 md:grid-cols-2">
                <StatusField
                  label="Order status"
                  statusId="qOrderStatusReact"
                  status={snap.orderStatus}
                  statuses={snap.orderStatuses}
                  date={snap.orderStatusDate}
                  locked={snap.completedLocked}
                  onStatus={(v) => q?.setStatus("order", v)}
                  onDate={(v) => q?.setStatusDate("order", v)}
                />
                <StatusField
                  label="Payment status"
                  statusId="qPayStatusReact"
                  status={snap.payStatus}
                  statuses={snap.payStatuses}
                  date={snap.payStatusDate}
                  locked={snap.completedLocked}
                  onStatus={(v) => q?.setStatus("pay", v)}
                  onDate={(v) => q?.setStatusDate("pay", v)}
                />
                <StatusField
                  label="Delivery status"
                  statusId="qDeliveryStatusReact"
                  status={snap.deliveryStatus}
                  statuses={snap.deliveryStatuses}
                  date={snap.deliveryStatusDate}
                  locked={snap.completedLocked}
                  onStatus={(v) => q?.setStatus("delivery", v)}
                  onDate={(v) => q?.setStatusDate("delivery", v)}
                />
                <StatusField
                  label="Production status"
                  statusId="qProductionStatusReact"
                  status={snap.productionStatus}
                  statuses={snap.productionStatuses}
                  date={snap.productionStatusDate}
                  locked={snap.completedLocked}
                  onStatus={(v) => q?.setStatus("production", v)}
                  onDate={(v) => q?.setStatusDate("production", v)}
                />
              </div>
              <div className="payment-ledger flex flex-col gap-2">
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground" htmlFor="qDownPaymentDueReact">
                    Down payment due
                  </label>
                  <input
                    id="qDownPaymentDueReact"
                    type="number"
                    min={0}
                    step="0.01"
                    className={fieldClass}
                    value={snap.downPaymentDue}
                    disabled={snap.completedLocked}
                    onChange={(e) => q?.setDownPaymentDue(e.target.value)}
                  />
                </div>
                {snap.payments.map((p) => (
                  <div key={p.id} className="flex flex-wrap gap-2">
                    <input
                      type="number"
                      className={fieldClass}
                      value={p.amountText}
                      disabled={snap.completedLocked}
                      aria-label="Payment amount"
                      onFocus={() => q?.setPaymentFocus(true)}
                      onBlur={() => q?.setPaymentFocus(false)}
                      onChange={(e) => q?.setPayment(p.id, "amount", e.target.value)}
                    />
                    <input
                      type="date"
                      className={fieldClass}
                      value={p.date}
                      disabled={snap.completedLocked}
                      aria-label="Payment date"
                      onFocus={() => q?.setPaymentFocus(true)}
                      onBlur={() => q?.setPaymentFocus(false)}
                      onChange={(e) => q?.setPayment(p.id, "date", e.target.value)}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={snap.completedLocked}
                      onClick={() => q?.removePayment(p.id)}
                    >
                      ×
                    </Button>
                  </div>
                ))}
                <Button type="button" variant="outline" size="sm" disabled={snap.completedLocked} onClick={() => q?.addPayment()}>
                  Add payment
                </Button>
              </div>
            </div>
          ) : null}
        </section>

        <section className="card rounded-lg border border-border p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Buyer</h2>
            <Button type="button" variant="ghost" size="sm" onClick={() => q?.setFold("buyer", !snap.folds.buyer)}>
              {snap.folds.buyer ? "Fold" : "Unfold"}
            </Button>
          </div>
          {snap.folds.buyer ? (
            <div className="flex flex-col gap-3">
              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground" htmlFor="qBuyerReact">
                    Buyer name *
                  </label>
                  <input
                    id="qBuyerReact"
                    type="text"
                    className={fieldClass}
                    value={snap.buyer}
                    disabled={snap.completedLocked}
                    onChange={(e) => q?.setField("buyer", e.target.value)}
                  />
                  {snap.buyerHint ? <p className="attn mt-1 text-xs text-amber-700">Add a buyer name first.</p> : null}
                </div>
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground" htmlFor="qDeliveryModeReact">
                    Delivery
                  </label>
                  <select
                    id="qDeliveryModeReact"
                    className={fieldClass}
                    value={snap.deliveryMode}
                    disabled={snap.completedLocked}
                    onChange={(e) => q?.setField("deliveryMode", e.target.value)}
                  >
                    <option value="">—</option>
                    {snap.deliveryModes.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => q?.setFold("client", !snap.folds.client)}>
                Client information
              </Button>
              {snap.folds.client ? (
                <div className="flex flex-col gap-2">
                  <input
                    type="text"
                    className={fieldClass}
                    placeholder="Contact number"
                    value={snap.contact}
                    disabled={snap.completedLocked}
                    onChange={(e) => q?.setField("contact", e.target.value)}
                  />
                  <textarea
                    className={cn(fieldClass, "min-h-16 py-2")}
                    placeholder="Address"
                    value={snap.address}
                    disabled={snap.completedLocked}
                    onChange={(e) => q?.setField("address", e.target.value)}
                  />
                  {snap.socials.map((s, i) => (
                    <div key={i} className="flex gap-2">
                      <input
                        type="text"
                        className={fieldClass}
                        value={s.handle}
                        disabled={snap.completedLocked}
                        aria-label="Social handle"
                        onChange={(e) => q?.setSocial(i, "handle", e.target.value)}
                      />
                      <select
                        className={fieldClass}
                        value={s.platform}
                        disabled={snap.completedLocked}
                        aria-label="Social platform"
                        onChange={(e) => q?.setSocial(i, "platform", e.target.value)}
                      >
                        {snap.socialPlatforms.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                  <Button type="button" variant="outline" size="sm" disabled={snap.completedLocked} onClick={() => q?.addSocial()}>
                    Add social
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
        </section>

        <section className="card rounded-lg border border-border p-3">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-base font-semibold">Line items</h2>
            <span className="text-xs text-muted-foreground">{snap.lineCountLabel}</span>
          </div>
          <div className="lineitems flex flex-col gap-2">
            {snap.lines.map((line) => (
              <div key={line.id} className={cn("litem rounded-md border border-border p-2", !line.open && "is-collapsed")}>
                <div className="litem-head mb-2 flex items-center gap-2">
                  <button
                    type="button"
                    className="litem-toggle flex min-w-0 flex-1 items-center gap-2 text-left text-sm font-medium"
                    aria-expanded={line.open}
                    onClick={() => q?.setLineOpen(line.id, !line.open)}
                  >
                    <span className="text-muted-foreground">{line.index}</span>
                    <span className="truncate">{line.name || "Item"}</span>
                    <span className="text-muted-foreground">×{line.qty}</span>
                  </button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={snap.completedLocked}
                    aria-label="Remove line"
                    onClick={() => q?.removeLine(line.id)}
                  >
                    ×
                  </Button>
                </div>
                {line.open ? (
                  <div className="litem-body grid gap-2 md:grid-cols-4">
                    <div className="relative md:col-span-2">
                      <label className="mb-1 block text-xs text-muted-foreground">Item</label>
                      <input
                        type="text"
                        role="combobox"
                        aria-expanded={snap.productPick?.lineId === line.id && !!snap.productPick.open}
                        aria-controls={"product-list-react-" + line.id}
                        aria-autocomplete="list"
                        className={fieldClass}
                        value={
                          snap.productPick?.lineId === line.id && snap.productPick.open
                            ? snap.productPick.query
                            : line.productLabel
                        }
                        disabled={snap.completedLocked}
                        placeholder="Search a product"
                        onFocus={() => q?.openProductPick(line.id)}
                        onChange={(e) => q?.setProductSearch(line.id, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "ArrowDown") {
                            e.preventDefault();
                            q?.moveProductPick(1);
                          } else if (e.key === "ArrowUp") {
                            e.preventDefault();
                            q?.moveProductPick(-1);
                          } else if (e.key === "Enter") {
                            e.preventDefault();
                            q?.pickProduct(line.id);
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            q?.setProductPickFocus(false);
                          }
                        }}
                        onBlur={() => {
                          window.setTimeout(() => q?.setProductPickFocus(false), 150);
                        }}
                      />
                      {snap.productPick?.lineId === line.id && snap.productPick.open ? (
                        <ul
                          id={"product-list-react-" + line.id}
                          role="listbox"
                          className="absolute left-0 right-0 top-[calc(100%+4px)] z-40 max-h-[min(46vh,320px)] overflow-auto rounded-md border border-border bg-background p-1 shadow-md"
                        >
                          {snap.productPick.rows.length ? (
                            snap.productPick.rows.map((row) => (
                              <li key={row.id} role="option">
                                <button
                                  type="button"
                                  className={cn(
                                    "flex w-full rounded px-2 py-1.5 text-left text-sm",
                                    row.active && "bg-muted",
                                  )}
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => q?.pickProduct(line.id, row.id)}
                                >
                                  {row.name}
                                </button>
                              </li>
                            ))
                          ) : (
                            <li className="px-2 py-1.5 text-sm text-muted-foreground" role="presentation">
                              {snap.productPick.emptyLabel}
                            </li>
                          )}
                        </ul>
                      ) : null}
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-muted-foreground">Qty</label>
                      <input
                        type="number"
                        min={1}
                        className={fieldClass}
                        value={line.qty}
                        disabled={snap.completedLocked}
                        onChange={(e) => q?.setLineField(line.id, "qty", e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-muted-foreground">Unit price</label>
                      <input
                        type="number"
                        min={0}
                        step={line.unitPriceReadOnly ? "0.01" : "1"}
                        className={fieldClass}
                        value={line.unitPrice}
                        readOnly={line.unitPriceReadOnly}
                        disabled={snap.completedLocked}
                        onChange={(e) => q?.setLineField(line.id, "unitPrice", e.target.value)}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="mb-1 block text-xs text-muted-foreground">Discount</label>
                      <div className="flex gap-1">
                        <select
                          className={fieldClass}
                          value={line.discountMode}
                          disabled={snap.completedLocked}
                          onChange={(e) => q?.setLineField(line.id, "discountMode", e.target.value)}
                        >
                          <option value="pct">%</option>
                          <option value="amount">₱</option>
                        </select>
                        <input
                          type="number"
                          min={0}
                          className={fieldClass}
                          value={line.discount}
                          disabled={snap.completedLocked}
                          onChange={(e) => q?.setLineField(line.id, "discount", e.target.value)}
                        />
                        {line.discountMode === "amount" ? (
                          <select
                            className={fieldClass}
                            value={line.discountScope}
                            disabled={snap.completedLocked}
                            onChange={(e) => q?.setLineField(line.id, "discountScope", e.target.value)}
                          >
                            <option value="piece">Per piece</option>
                            <option value="total">Total qty</option>
                          </select>
                        ) : null}
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-muted-foreground">Line total</label>
                      <div className="lt py-1.5 text-sm font-medium">{line.lineTotalLabel}</div>
                    </div>
                    {line.productionLabel ? (
                      <div className="md:col-span-4 text-xs text-muted-foreground">{line.productionLabel}</div>
                    ) : null}
                    <div className="md:col-span-4 rounded-md border border-border p-2">
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-expanded={!!line.colors?.open}
                          onClick={() => q?.setLineColorsOpen(line.id, !line.colors?.open)}
                        >
                          Colors
                        </Button>
                        <span className="text-xs text-muted-foreground">{line.colors?.summary || "No colors"}</span>
                        {line.colors?.open && line.colors.grouped ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={snap.completedLocked}
                            onClick={() => q?.addColorway(line.id)}
                          >
                            {line.colors.addLabel || "+ Add colors"}
                          </Button>
                        ) : null}
                      </div>
                      {line.colors?.open ? (
                        line.colors.empty ? (
                          <p className="text-xs text-muted-foreground">{line.colors.empty}</p>
                        ) : (
                          <div className="flex flex-col gap-2">
                            {line.colors.ways.map((way) => (
                              <div
                                key={way.id || "single"}
                                className={cn(
                                  "rounded border border-border p-2",
                                  way.incomplete && "border-amber-500/60",
                                )}
                              >
                                <div className="flex flex-wrap items-center gap-2">
                                  {line.colors!.grouped && line.colors!.ways.length > 1 ? (
                                    <span className="text-xs text-muted-foreground">{way.index}</span>
                                  ) : null}
                                  {way.picks.map((pick) => (
                                    <button
                                      key={pick.partKey + ":" + (way.id || "")}
                                      type="button"
                                      className="inline-flex items-center gap-1.5 rounded-md border border-input px-2 py-1 text-xs"
                                      disabled={snap.completedLocked}
                                      onClick={(e) =>
                                        q?.openLineColor(line.id, pick.partKey, way.id || "", e.currentTarget)
                                      }
                                    >
                                      <span
                                        className="inline-block h-3 w-3 rounded-sm border border-border"
                                        style={pick.swatch ? { background: pick.swatch } : undefined}
                                        aria-hidden
                                      />
                                      <span className="font-medium">{pick.partLabel}</span>
                                      <span className="text-muted-foreground">{pick.name}</span>
                                    </button>
                                  ))}
                                  {way.qtyEditable ? (
                                    <input
                                      type="number"
                                      min={0}
                                      max={way.qtyMax}
                                      className={cn(fieldClass, "w-20")}
                                      value={way.qty}
                                      disabled={snap.completedLocked}
                                      aria-label={"Quantity for color set " + way.index}
                                      onChange={(e) => q?.setColorwayQty(line.id, way.id, e.target.value)}
                                    />
                                  ) : (
                                    <span className="text-xs text-muted-foreground">Qty {way.qty}</span>
                                  )}
                                  {line.colors!.grouped ? (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      disabled={snap.completedLocked}
                                      aria-label={"Remove color set " + way.index}
                                      onClick={() => q?.removeColorway(line.id, way.id)}
                                    >
                                      ×
                                    </Button>
                                  ) : null}
                                </div>
                                {way.missingLabel ? (
                                  <p className="mt-1 text-xs text-amber-700">{way.missingLabel}</p>
                                ) : null}
                              </div>
                            ))}
                            {line.colors.grouped && !line.colors.ways.length ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={snap.completedLocked}
                                onClick={() => q?.addColorway(line.id)}
                              >
                                {line.colors.addLabel || "+ Add colors"}
                              </Button>
                            ) : null}
                          </div>
                        )
                      ) : null}
                    </div>
                    <div className="md:col-span-4">
                      <label className="mb-1 block text-xs text-muted-foreground">Line notes</label>
                      <textarea
                        className={cn(fieldClass, "min-h-14 py-2")}
                        value={line.notes}
                        disabled={snap.completedLocked}
                        onChange={(e) => q?.setLineField(line.id, "notes", e.target.value)}
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={snap.completedLocked} onClick={() => q?.addLine()}>
              Add line
            </Button>
          </div>
          <div className="mt-3">
            <Button type="button" variant="ghost" size="sm" onClick={() => q?.setFold("special", !snap.folds.special)}>
              Special requests · {snap.specialSummary}
            </Button>
            {snap.folds.special ? (
              <div className="mt-2 flex flex-col gap-2">
                {snap.specials.map((s) => (
                  <div key={s.id} className="flex gap-2">
                    <input
                      type="number"
                      className={fieldClass}
                      value={s.amount}
                      disabled={snap.completedLocked}
                      onChange={(e) => q?.setSpecial(s.id, "amount", e.target.value)}
                    />
                    <input
                      type="text"
                      className={fieldClass}
                      value={s.note}
                      disabled={snap.completedLocked}
                      onChange={(e) => q?.setSpecial(s.id, "note", e.target.value)}
                    />
                  </div>
                ))}
                <Button type="button" variant="outline" size="sm" disabled={snap.completedLocked} onClick={() => q?.addSpecial()}>
                  Add special request
                </Button>
              </div>
            ) : null}
          </div>
          <div className="mt-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => q?.setFold("fee", !snap.folds.fee)}>
              Packing, rush fee & shipping · {snap.feeSummary}
            </Button>
            {snap.folds.fee ? (
              <div className="mt-2 grid gap-2 md:grid-cols-3">
                {(["packing", "rushFee", "shipping"] as const).map((key) => (
                  <div key={key}>
                    <label className="mb-1 block text-xs capitalize text-muted-foreground">{key === "rushFee" ? "Rush fee" : key}</label>
                    <input
                      type="number"
                      min={0}
                      className={fieldClass}
                      value={snap[key]}
                      disabled={snap.completedLocked}
                      onChange={(e) => q?.setField(key, e.target.value)}
                    />
                  </div>
                ))}
              </div>
            ) : null}
          </div>
          <div className="gt mt-3 flex items-center justify-between border-t border-border pt-2">
            <span className="lab text-sm">Grand total</span>
            <span className="val text-base font-semibold">{snap.grandLabel}</span>
          </div>
        </section>

        <section className="card rounded-lg border border-border p-3">
          <h2 className="mb-2 text-base font-semibold">Notes for the buyer</h2>
          <textarea
            className={cn(fieldClass, "min-h-24 py-2")}
            value={snap.notes}
            disabled={snap.completedLocked}
            placeholder="50% down payment on order. Lead time 7–10 working days."
            onChange={(e) => q?.setField("notes", e.target.value)}
          />
        </section>
      </div>
    </div>
  );

  const settings = settingsHost
    ? createPortal(
        <div className="preview-settings flex flex-col gap-2" data-quotation-preview-settings>
          <span className="lab text-xs font-medium text-muted-foreground">Preview</span>
          {snap.previewFlagDefs.map((f) => (
            <label key={f.key} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={!!snap.previewFlags[f.key]}
                onChange={(e) => q?.setPreviewFlag(f.key, e.target.checked)}
              />
              <span>{f.label}</span>
            </label>
          ))}
          <p className="note text-xs text-muted-foreground">{snap.footNote}</p>
        </div>,
        settingsHost,
      )
    : null;

  return (
    <>
      {createPortal(editor, editorHost)}
      {settings}
    </>
  );
}
