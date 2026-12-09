"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { RiArrowDownSLine } from "@remixicon/react";

import { getKmlabsShop } from "@/components/shop/kmlabs-shop";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "cn";

type Opt = { value: string; label: string };

type OtherCost = { id: string; name: string; amount: number; canRemove: boolean };

type PairLine = {
  index: number;
  label: string;
  reqId: string | null;
  partId: string | null;
  materialId: string;
  grams: number | null;
  gramBasis: string | null;
  minutes: number | null;
  timeBasis: string | null;
  assemblyMin: number | null;
  assemblyBasis: string | null;
  isPrintText: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
};

type ProductCard = {
  id: string;
  open: boolean;
  name: string;
  categoryId: string;
  nameDuplicate: boolean;
  showInOrderForm: boolean;
  roundPrice: boolean;
  laborFree: boolean;
  batchQuantity: number;
  successfulQuantity: number;
  laborCost: number;
  laborBasis: string;
  design: number;
  hardware: number;
  finishing: number;
  packaging: number;
  printerId: string;
  otherCosts: OtherCost[];
  lines: PairLine[];
  meta: {
    gramsLabel: string;
    minutesLabel: string;
    costLabel: string;
    /** Electricity as a quantity: the batch's kWh and the per-piece share. */
    energyLabel: string;
    priceLabel: string;
  };
  totals: {
    batchGramsLabel: string;
    batchMinutesLabel: string;
    batchCostLabel: string;
    unitCostLabel: string;
    priceLabel: string;
    totalLoss: boolean;
    breakdown: { label: string; amountLabel: string; sum?: boolean }[];
  };
  materialOptions: Opt[];
  printerOptions: Opt[];
};

export type ProductsSnapshot = {
  search: string;
  sortAz: boolean;
  categoryFilter: string;
  categoryFilterName: string;
  categories: { id: string; name: string; count: number }[];
  expandAll: boolean;
  foldDisabled: boolean;
  empty: null | { kind: "none" | "no-match" };
  selectNameId: string;
  cards: ProductCard[];
  texts: {
    open: boolean;
    summary: string;
    draft: string;
    draftBad: boolean;
    items: { id: string; text: string }[];
  };
};

function useProductsSnapshot(): ProductsSnapshot | null {
  const [snap, setSnap] = React.useState<ProductsSnapshot | null>(null);

  React.useEffect(() => {
    let unsub: (() => void) | undefined;
    let timer: number | undefined;
    let delay = 50;
    const attach = () => {
      const shop = getKmlabsShop();
      if (!shop?.subscribeView) return false;
      const initial = shop.getView("products");
      if (initial) setSnap(initial as ProductsSnapshot);
      unsub = shop.subscribeView("products", (next) => {
        setSnap(next as ProductsSnapshot | null);
      });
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

function LiveField({
  value,
  onValue,
  onSettle,
  id,
  label,
  className,
  ...rest
}: {
  value: string;
  onValue: (next: string) => void;
  onSettle?: () => void;
  id?: string;
  label: string;
  className?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "defaultValue">) {
  const ref = React.useRef<HTMLInputElement>(null);
  const focused = React.useRef(false);

  React.useEffect(() => {
    const el = ref.current;
    if (!el || focused.current) return;
    if (el.value !== value) el.value = value;
  }, [value]);

  return (
    <input
      ref={ref}
      id={id}
      aria-label={label}
      defaultValue={value}
      className={className}
      onFocus={() => {
        focused.current = true;
      }}
      onBlur={() => {
        focused.current = false;
        onSettle?.();
      }}
      onInput={(e) => onValue(e.currentTarget.value)}
      {...rest}
    />
  );
}

const fieldClass =
  "h-8 w-full rounded-md border border-input bg-transparent px-2 text-sm";
/** Money fields carry the ₱ inside the box; `.ctl.money .pre` draws it there. */
const moneyFieldClass =
  "h-8 w-full min-w-0 rounded-md border border-input bg-transparent text-sm pl-[22px] pr-2.5";

function Tip({ label, tip }: { label: string; tip: string }) {
  return (
    <span className="inline-flex items-center gap-1" title={tip}>
      {label}
    </span>
  );
}

function ProductEditor({
  card,
  categories,
}: {
  card: ProductCard;
  categories: { id: string; name: string }[];
}) {
  const products = getKmlabsShop()?.products;
  const pid = card.id;

  return (
    <div className="space-y-4 border-t border-border px-3 py-4">
      <div className="grid gap-3 md:grid-cols-2">
        <div className={cn(card.nameDuplicate && "rounded-md ring-1 ring-destructive")}>
          <label className="mb-1 block text-xs font-medium" htmlFor={"pn-" + pid}>
            Product name
          </label>
          <LiveField
            id={"pn-" + pid}
            label="Product name"
            value={card.name}
            className={fieldClass}
            aria-invalid={card.nameDuplicate || undefined}
            onValue={(v) => products?.setField("product:" + pid + ":name", v)}
          />
          {card.nameDuplicate ? (
            <p className="mt-1 text-xs text-destructive">Another product already uses this name.</p>
          ) : null}
          <div className="mt-3">
            <label className="mb-1 block text-xs font-medium" htmlFor={"pc-" + pid}>
              Category
            </label>
            {/* A pick from the shop's own list, so a product cannot be filed under
                a spelling the chips do not know. Empty is a real choice: unfiled. */}
            <select
              id={"pc-" + pid}
              aria-label="Category"
              className={cn(fieldClass, "h-8")}
              value={card.categoryId}
              onChange={(e) =>
                products?.setField("product:" + pid + ":categoryId", e.target.value)
              }
            >
              <option value="">Not filed</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={card.showInOrderForm}
              onChange={(e) =>
                products?.setField("product:" + pid + ":showInOrderForm", e.target.checked ? "1" : "")
              }
            />
            <Tip
              label="Show on order form"
              tip="When checked, this product can be offered on the public order form."
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => products?.duplicate(pid)}>
              Duplicate
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => products?.copyQuote(pid)}>
              Copy quote
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={(e) => products?.remove(pid, e.currentTarget)}
            >
              Delete
            </Button>
          </div>
        </div>
      </div>

      <div>
        <p className="mb-1 text-sm font-semibold">Batch</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs" htmlFor={"pb-" + pid}>
              Quantity per batch
            </label>
            <LiveField
              id={"pb-" + pid}
              label="Quantity per batch"
              value={String(card.batchQuantity)}
              type="number"
              className={fieldClass}
              onValue={(v) => products?.setField("product:" + pid + ":batchQuantity", v)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs" htmlFor={"psq-" + pid}>
              Successful pieces
            </label>
            <LiveField
              id={"psq-" + pid}
              label="Successful pieces"
              value={String(card.successfulQuantity)}
              type="number"
              className={fieldClass}
              onValue={(v) => products?.setField("product:" + pid + ":successfulQuantity", v)}
            />
          </div>
          <div className={cn(card.laborFree && "rounded-md ring-1 ring-amber-500/60")}>
            <label className="mb-1 block text-xs" htmlFor={"pl-" + pid}>
              Labor
            </label>
            <div className="ctl money">
              <span className="pre">₱</span>
              <LiveField
                id={"pl-" + pid}
                label="Labor cost"
                value={String(card.laborCost)}
                type="number"
                className={moneyFieldClass}
                aria-invalid={card.laborFree || undefined}
                onValue={(v) => products?.setField("product:" + pid + ":laborCost", v)}
              />
            </div>
            {card.laborFree ? (
              <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                This product has no labor cost, so it prices as if the work were free.
              </p>
            ) : null}
          </div>
          <div>
            <label className="mb-1 block text-xs" htmlFor={"plb-" + pid}>
              Basis
            </label>
            <select
              id={"plb-" + pid}
              className={fieldClass}
              aria-label="Labor basis"
              value={card.laborBasis}
              onChange={(e) => products?.setField("product:" + pid + ":laborBasis", e.target.value)}
            >
              <option value="per_unit">Per piece</option>
              <option value="per_batch">This batch</option>
            </select>
            <label className="mt-2 inline-flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={card.roundPrice}
                onChange={(e) =>
                  products?.setField("product:" + pid + ":roundPrice", e.target.checked ? "1" : "")
                }
              />
              Round price
            </label>
          </div>
        </div>
      </div>

      <div>
        <p className="mb-1 text-sm font-semibold">Per piece</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(
            [
              ["design", "Design / setup", card.design],
              ["hardware", "Hardware / inserts", card.hardware],
              ["finishing", "Finishing / consumables", card.finishing],
              ["packaging", "Packaging", card.packaging],
            ] as const
          ).map(([key, label, val]) => (
            <div key={key}>
              <label className="mb-1 block text-xs">{label}</label>
              <div className="ctl money">
                <span className="pre">₱</span>
                <LiveField
                  label={label}
                  value={String(val)}
                  type="number"
                  className={moneyFieldClass}
                  onValue={(v) => products?.setField("product:" + pid + ":" + key, v)}
                />
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 space-y-2 rounded-lg border border-border p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              Other
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label="Add other cost"
              onClick={() => products?.addOther(pid)}
            >
              +
            </Button>
          </div>
          {card.otherCosts.map((line) => (
            <div key={line.id} className="grid grid-cols-[1fr_7rem_2rem] items-center gap-2">
              <LiveField
                label="Other cost name"
                value={line.name}
                placeholder="Name"
                className={fieldClass}
                onValue={(v) => products?.setField("other:" + pid + ":" + line.id + ":name", v)}
              />
              <div className="ctl money">
                <span className="pre">₱</span>
                <LiveField
                  label="Other cost"
                  value={String(line.amount)}
                  type="number"
                  className={moneyFieldClass}
                  onValue={(v) => products?.setField("other:" + pid + ":" + line.id + ":amount", v)}
                />
              </div>
              {line.canRemove ? (
                <Button
                  type="button"
                  size="icon"
                  variant="destructive"
                  className="size-8"
                  aria-label="Remove other cost"
                  onClick={() => products?.removeOther(pid, line.id)}
                >
                  ×
                </Button>
              ) : (
                <span />
              )}
            </div>
          ))}
        </div>
      </div>

      <div>
        <label className="mb-1 block text-xs" htmlFor={"pp-" + pid}>
          Printer
        </label>
        <select
          id={"pp-" + pid}
          className={cn(fieldClass, "max-w-sm")}
          aria-label="Printer"
          value={card.printerId}
          onChange={(e) => products?.setField("product:" + pid + ":printerId", e.target.value)}
        >
          {card.printerOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border">
        {/* Fixed shares: grams, minutes and offset hold four digits, so they get
            a narrow column instead of an equal cut of the leftover width. The
            label and material columns take the space those numbers do not need. */}
        <table className="w-full min-w-[60rem] table-fixed border-collapse text-left text-sm [&_td]:px-2 [&_th]:px-2">
          <colgroup>
            <col className="w-[12%]" />
            <col className="w-[13%]" />
            <col className="w-[6%]" />
            <col className="w-[12%]" />
            <col className="w-[6%]" />
            <col className="w-[12%]" />
            <col className="w-[6%]" />
            <col className="w-[12%]" />
            <col className="w-[9%]" />
            <col className="w-[12%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
              <th>Label</th>
              <th>Material</th>
              <th>Grams</th>
              <th>Basis</th>
              <th>Minutes</th>
              <th>Basis</th>
              <th>Offset</th>
              <th>Basis</th>
              <th>Print</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {card.lines.map((line) => (
              <tr key={line.index} className="border-b border-border last:border-0">
                <td className="py-1.5">
                  {line.reqId ? (
                    <LiveField
                      label="Label"
                      value={line.label}
                      className={fieldClass}
                      onValue={(v) =>
                        products?.setField("material:" + pid + ":" + line.reqId + ":label", v)
                      }
                    />
                  ) : line.partId ? (
                    <LiveField
                      label="Label"
                      value={line.label}
                      className={fieldClass}
                      onValue={(v) =>
                        products?.setField("part:" + pid + ":" + line.partId + ":name", v)
                      }
                    />
                  ) : (
                    "—"
                  )}
                </td>
                <td className="py-1.5">
                  {line.reqId ? (
                    <select
                      className={fieldClass}
                      aria-label="Material"
                      value={line.materialId}
                      onChange={(e) =>
                        products?.setField(
                          "material:" + pid + ":" + line.reqId + ":material",
                          e.target.value,
                        )
                      }
                    >
                      {card.materialOptions.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="py-1.5">
                  {line.reqId != null && line.grams != null ? (
                    <LiveField
                      label="Grams"
                      value={String(line.grams)}
                      type="number"
                      className={fieldClass}
                      onValue={(v) =>
                        products?.setField("material:" + pid + ":" + line.reqId + ":grams", v)
                      }
                    />
                  ) : (
                    "—"
                  )}
                </td>
                <td className="py-1.5">
                  {line.reqId && line.gramBasis ? (
                    <select
                      className={fieldClass}
                      aria-label="Gram basis"
                      value={line.gramBasis}
                      onChange={(e) =>
                        products?.setField(
                          "material:" + pid + ":" + line.reqId + ":basis",
                          e.target.value,
                        )
                      }
                    >
                      <option value="per_unit">Per piece</option>
                      <option value="per_batch">This batch</option>
                    </select>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="py-1.5">
                  {line.partId != null && line.minutes != null ? (
                    <LiveField
                      label="Minutes"
                      value={String(line.minutes)}
                      type="number"
                      className={fieldClass}
                      onValue={(v) =>
                        products?.setField("part:" + pid + ":" + line.partId + ":minutes", v)
                      }
                    />
                  ) : (
                    "—"
                  )}
                </td>
                <td className="py-1.5">
                  {line.partId && line.timeBasis ? (
                    <select
                      className={fieldClass}
                      aria-label="Time basis"
                      value={line.timeBasis}
                      onChange={(e) =>
                        products?.setField("part:" + pid + ":" + line.partId + ":basis", e.target.value)
                      }
                    >
                      <option value="per_unit">Per piece</option>
                      <option value="per_batch">This batch</option>
                    </select>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="py-1.5">
                  {line.partId != null && line.assemblyMin != null ? (
                    <LiveField
                      label="Assembly minutes"
                      value={String(line.assemblyMin)}
                      type="number"
                      className={fieldClass}
                      onValue={(v) =>
                        products?.setField("part:" + pid + ":" + line.partId + ":assemblyMin", v)
                      }
                    />
                  ) : (
                    "—"
                  )}
                </td>
                <td className="py-1.5">
                  {line.partId && line.assemblyBasis ? (
                    <select
                      className={fieldClass}
                      aria-label="Assembly basis"
                      value={line.assemblyBasis}
                      onChange={(e) =>
                        products?.setField(
                          "part:" + pid + ":" + line.partId + ":assemblyBasis",
                          e.target.value,
                        )
                      }
                    >
                      <option value="per_unit">Per piece</option>
                      <option value="per_batch">This batch</option>
                    </select>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="py-1.5">
                  {line.partId ? (
                    <div>
                      <label className="inline-flex items-center gap-1 text-xs">
                        <input
                          type="checkbox"
                          checked={line.isPrintText}
                          onChange={(e) =>
                            products?.setField(
                              "part:" + pid + ":" + line.partId + ":isPrintText",
                              e.target.checked ? "1" : "",
                            )
                          }
                        />
                        Print text
                      </label>
                      {/* The consequence lives where the switch is flipped: a
                          quotation for this product cannot be saved with this
                          part's words blank. */}
                      {line.isPrintText ? (
                        <span className="mt-1 block max-w-[16rem] text-xs leading-snug text-muted-foreground">
                          Quotes will require text on this part before Save.
                        </span>
                      ) : null}
                    </div>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="py-1.5">
                  <div className="flex items-center gap-1">
                    {line.canMoveUp ? (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        aria-label="Move line up"
                        onClick={() => products?.moveLine(pid, line.index, -1)}
                      >
                        ↑
                      </Button>
                    ) : null}
                    {line.canMoveDown ? (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="size-7"
                        aria-label="Move line down"
                        onClick={() => products?.moveLine(pid, line.index, 1)}
                      >
                        ↓
                      </Button>
                    ) : null}
                    {line.reqId || line.partId ? (
                      <Button
                        type="button"
                        size="icon"
                        variant="destructive"
                        className="size-7"
                        aria-label="Delete line"
                        onClick={(e) =>
                          products?.removeLine(
                            pid,
                            line.reqId,
                            line.partId,
                            line.index,
                            e.currentTarget,
                          )
                        }
                      >
                        ×
                      </Button>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="border-t border-border p-2">
          <Button type="button" size="sm" variant="outline" onClick={() => products?.addLine(pid)}>
            Add line
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-border p-3 text-sm">
          <p className="mb-2 font-semibold">Totals</p>
          <dl className="space-y-1">
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Batch filament</dt>
              <dd className="tabular-nums">{card.totals.batchGramsLabel}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Batch print time</dt>
              <dd className="tabular-nums">{card.totals.batchMinutesLabel}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Batch cost</dt>
              <dd className="tabular-nums">{card.totals.batchCostLabel}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Manufacturing cost</dt>
              <dd className="tabular-nums">{card.totals.unitCostLabel}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Suggested selling price</dt>
              <dd className="tabular-nums font-medium">{card.totals.priceLabel}</dd>
            </div>
          </dl>
        </div>
        <div className="overflow-x-auto rounded-xl border border-border p-3 text-sm">
          <p className="mb-2 font-semibold">Cost breakdown</p>
          <table className="w-full border-collapse [&_td]:px-2 [&_td]:py-1">
            <tbody>
              {card.totals.breakdown.map((row, i) => (
                <tr
                  key={i}
                  className={cn(row.sum && "border-t border-border font-semibold")}
                >
                  <td>{row.label}</td>
                  <td className="text-right tabular-nums">{row.amountLabel}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/** Presentational Products tab; snapshot and intents come from the shop bridge. */
/* The list the shop manages: rename in place, add at the bottom, delete after a
   second press. Deleting leaves its products in the catalog, unfiled. */
function CategoryManager({
  categories,
}: {
  categories: { id: string; name: string; count: number }[];
}) {
  const products = getKmlabsShop()?.products;
  const [draft, setDraft] = React.useState("");
  const [pending, setPending] = React.useState("");
  const [refused, setRefused] = React.useState(false);

  const add = () => {
    if (!draft.trim()) return;
    /* The model refuses a label the list already holds in any case. Say so — the
       box keeps the text so the owner can edit it instead of retyping. */
    if (products?.addCategory(draft)) {
      setDraft("");
      setRefused(false);
    } else {
      setRefused(true);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-card p-3" data-category-manager>
      {categories.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          No categories yet. Add one here, then file products under it.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {categories.map((cat) => (
            <li key={cat.id} className="flex flex-wrap items-center gap-2" data-category-row={cat.id}>
              <Input
                defaultValue={cat.name}
                aria-label="Category name"
                className="h-8 w-full max-w-xs"
                onBlur={(e) => {
                  if (!products?.renameCategory(cat.id, e.target.value)) e.target.value = cat.name;
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                  if (e.key === "Escape") {
                    e.currentTarget.value = cat.name;
                    e.currentTarget.blur();
                  }
                }}
              />
              <span className="text-xs text-muted-foreground tabular-nums">
                {cat.count === 1 ? "1 product" : cat.count + " products"}
              </span>
              {pending === cat.id ? (
                <span className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={() => {
                      products?.removeCategory(cat.id);
                      setPending("");
                    }}
                  >
                    Delete
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setPending("")}>
                    Keep
                  </Button>
                </span>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPending(cat.id)}
                  title={
                    cat.count > 0
                      ? `Delete ${cat.name}; its ${cat.count} product${cat.count === 1 ? " becomes" : "s become"} unfiled`
                      : `Delete ${cat.name}`
                  }
                >
                  Delete
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Input
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            if (refused) setRefused(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") add();
          }}
          placeholder="New category"
          aria-label="New category"
          aria-invalid={refused || undefined}
          className="h-8 w-full max-w-xs"
        />
        <Button type="button" variant="outline" size="sm" onClick={add} disabled={!draft.trim()}>
          Add
        </Button>
      </div>
      {refused ? (
        <p className="mt-1 text-xs text-destructive" role="alert">
          That name is already a category. Type a different one.
        </p>
      ) : null}
      <p className="mt-2 text-xs text-muted-foreground">
        Renaming keeps every product filed. Deleting a category unfiles its products; it
        never deletes them.
      </p>
    </div>
  );
}

/** Slot under the rate bar, inside the products section. */
function useProductsHost() {
  const [host, setHost] = React.useState<HTMLElement | null>(null);
  React.useEffect(() => {
    setHost(document.getElementById("productsReactHost"));
  }, []);
  return host;
}

export function ProductsPanel() {
  const host = useProductsHost();
  const snap = useProductsSnapshot();
  const [manage, setManage] = React.useState(false);

  React.useEffect(() => {
    if (!snap?.selectNameId) return;
    const el = document.getElementById("pn-" + snap.selectNameId);
    if (el instanceof HTMLInputElement) {
      el.focus();
      el.select();
      el.closest("[data-product-card]")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
    getKmlabsShop()?.products.clearSelectName();
  }, [snap?.selectNameId]);

  if (!snap || !host) return null;
  const products = getKmlabsShop()?.products;

  return createPortal(
    <div className="flex min-w-0 flex-col gap-6" data-products-panel>
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0 max-w-3xl">
          <h2 className="text-lg font-semibold tracking-tight">Products</h2>
          <p className="text-sm text-muted-foreground">
            Each product is one sellable item and can use more than one material. Materials
            supplies the spool prices. The Calculator supplies the shop rates. The quotation
            repeats the production and the calculated price.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={snap.foldDisabled}
            aria-label={snap.expandAll ? "Expand all products" : "Collapse all products"}
            onClick={() => products?.toggleFoldAll()}
          >
            {snap.expandAll ? "Expand all" : "Collapse all"}
          </Button>
          <Button
            type="button"
            variant="outline"
            aria-label={
              snap.sortAz
                ? "Sorted by product name, A to Z"
                : "Sorted by product name, Z to A"
            }
            onClick={() => products?.toggleSort()}
          >
            {snap.sortAz ? "A → Z" : "Z → A"}
          </Button>
          <Input
            type="search"
            className="w-full min-w-[12rem] md:w-56"
            placeholder="Search products"
            aria-label="Search products"
            value={snap.search}
            onChange={(e) => products?.setSearch(e.target.value)}
          />
          <Button type="button" onClick={() => products?.add()}>
            Add product
          </Button>
        </div>
      </div>

      {/* The overview above the list: one chip per category the shop keeps, with
          its product count, and pressing one narrows the list to those products.
          Counts come from every product, so a picked chip still shows how many it
          holds; a category with nothing filed yet still gets a chip. */}
      <div
        className="flex flex-wrap items-center gap-1.5"
        role="group"
        aria-label="Filter by category"
      >
        <span className="text-xs text-muted-foreground">Categories</span>
        {snap.categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            data-category-chip={cat.id}
            aria-pressed={snap.categoryFilter === cat.id}
            className={cn(
              "rounded-full border border-border px-2.5 py-0.5 text-xs",
              snap.categoryFilter === cat.id
                ? "bg-secondary text-secondary-foreground"
                : "text-muted-foreground hover:bg-muted/60",
            )}
            title={
              snap.categoryFilter === cat.id
                ? "Show every product again"
                : `Show only the ${cat.name} products`
            }
            onClick={() =>
              products?.filterCategory(snap.categoryFilter === cat.id ? "" : cat.id)
            }
          >
            {cat.name} <span className="tabular-nums">{cat.count}</span>
          </button>
        ))}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="ml-auto text-xs text-muted-foreground"
          aria-expanded={manage}
          onClick={() => setManage(!manage)}
        >
          {manage ? "Done" : "Manage categories"}
        </Button>
      </div>

      {manage ? <CategoryManager categories={snap.categories} /> : null}

      {snap.empty ? (
        <p className="text-sm text-muted-foreground">
          {snap.empty.kind === "no-match"
            ? snap.categoryFilter
              ? `No products in ${snap.categoryFilterName || "that category"} match this view.`
              : "No products match this view."
            : "No products yet. Add a product to start the catalog."}
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {snap.cards.map((card) => (
            <article
              key={card.id}
              data-product-card={card.id}
              className="overflow-hidden rounded-xl border border-border bg-card"
            >
              <button
                type="button"
                className="flex w-full items-center gap-2 px-3 py-3 text-left hover:bg-muted/40"
                aria-expanded={card.open}
                onClick={() => products?.setOpen(card.id, !card.open)}
              >
                <RiArrowDownSLine
                  className={cn("size-4 shrink-0 transition-transform", card.open && "rotate-180")}
                  aria-hidden
                />
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate font-medium",
                    card.nameDuplicate && "text-destructive",
                  )}
                  title={card.nameDuplicate ? "Another product already uses this name" : undefined}
                >
                  {card.name}
                </span>
                <span className="hidden items-center gap-3 text-xs text-muted-foreground sm:flex">
                  <span title="Filament per piece">{card.meta.gramsLabel}</span>
                  <span title="Print time per piece">{card.meta.minutesLabel}</span>
                  <span title="Manufacturing cost">{card.meta.costLabel}</span>
                  {card.meta.energyLabel ? (
                    <span title="Electricity used by the print" data-product-energy>
                      {card.meta.energyLabel}
                    </span>
                  ) : null}
                  <span className="font-medium text-foreground" title="Suggested selling price">
                    {card.meta.priceLabel}
                  </span>
                </span>
              </button>
              {card.open ? (
                <ProductEditor card={card} categories={snap.categories} />
              ) : null}
            </article>
          ))}
        </div>
      )}

      <section className="rounded-xl border border-border">
        <button
          type="button"
          className="flex w-full items-center justify-between gap-2 px-3 py-3 text-left"
          aria-expanded={snap.texts.open}
          onClick={() => products?.setTextsOpen(!snap.texts.open)}
        >
          <span className="font-semibold">Texts</span>
          <span className="text-sm text-muted-foreground">{snap.texts.summary}</span>
        </button>
        {snap.texts.open ? (
          <div className="space-y-3 border-t border-border px-3 py-3">
            <p className="text-sm text-muted-foreground">
              Words this shop prints often. On a quotation, a part marked Print text offers these
              as a dropdown, with Custom text for anything not listed.
            </p>
            <div className="flex flex-wrap gap-2">
              <Input
                type="text"
                maxLength={200}
                placeholder="Add a phrase, then press Enter"
                aria-label="New preset text"
                aria-invalid={snap.texts.draftBad || undefined}
                className={cn("max-w-md", snap.texts.draftBad && "border-destructive")}
                value={snap.texts.draft}
                onChange={(e) => products?.setTextDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    products?.addText();
                  }
                }}
              />
              <Button type="button" variant="outline" onClick={() => products?.addText()}>
                Add
              </Button>
            </div>
            {snap.texts.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No presets yet. Add a phrase above and it appears in the dropdown on a quotation
                line.
              </p>
            ) : (
              <ul className="space-y-2">
                {snap.texts.items.map((item) => (
                  <li key={item.id} className="flex items-center gap-2">
                    <LiveField
                      label="Preset text"
                      value={item.text}
                      maxLength={200}
                      className={cn(fieldClass, "max-w-md")}
                      onValue={(v) => products?.setText(item.id, v)}
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="destructive"
                      className="size-8"
                      aria-label={"Remove " + item.text}
                      onClick={(e) => products?.removeText(item.id, e.currentTarget)}
                    >
                      ×
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
      </section>
    </div>,
    host,
  );
}
