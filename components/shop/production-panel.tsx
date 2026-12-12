"use client";

import * as React from "react";

import { getKmlabsShop } from "@/components/shop/kmlabs-shop";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "cn";
import { TonePill } from "@/components/shop/inventory-shared";

type ProdEmpty =
  | { kind: "none" }
  | { kind: "all-scheduled" }
  | { kind: "no-match" };

type LatestInfo = {
  text: string;
  tone?: string;
  tip?: string;
};

type StatusNode = {
  kind: "status";
  quoteId: string;
  value: string;
  options: string[];
  scope?: string;
  /* A completed order is closed; absent on a snapshot from an older blob. */
  disabled?: boolean;
};

type CheckNode = {
  kind: "check";
  printKeys: string[];
  ownerIds: string[];
  checked: boolean;
  partial: boolean;
  label: string;
  disabled?: boolean;
};

type SetDateNode = {
  kind: "set-date";
  quoteId: string;
  printKeys: string[];
  value: string;
  min: string;
  max: string;
  stale: boolean;
  disabled: boolean;
  /** Why the box is shut, or "" while it is open. Older snapshots omit it. */
  title?: string;
};

type LegacyDateNode = {
  kind: "legacy-date";
  quoteId: string;
  entryId: string;
  value: string;
  minutes: number;
  minutesLabel: string;
  /* A completed order is closed, so the old row is shut; absent on a snapshot
     from an older blob. */
  disabled?: boolean;
  /** Why the row is shut, or "" while it is open. */
  title?: string;
};

type ColorBit = {
  hex: string;
  name: string;
  partLabel?: string;
  done?: boolean;
};

type MeterInfo = { over: boolean; text: string };

type ProdNode = {
  kind: string;
  children?: ProdNode[];
  key?: string;
  open?: boolean;
  quoteId?: string;
  buyer?: string;
  numberLabel?: string;
  payTone?: string;
  payLabel?: string;
  finished?: boolean;
  deliveryLabel?: string;
  needLabel?: string;
  latest?: LatestInfo;
  status?: StatusNode;
  dateHints?: string[];
  meter?: MeterInfo | null;
  title?: string;
  qty?: number;
  qtyLabel?: string;
  productCount?: number;
  orderCount?: number;
  colorCount?: number;
  runCount?: number;
  minutesLabel?: string;
  materialId?: string;
  /* Grams on hand for this spool colour; null or absent when the ledger has never
     tracked it (an older blob's snapshot has no key at all). */
  onHandGrams?: number | null;
  /* The grams printed beside the colour name, and the Low/Out pill. Both are absent
     when the ledger has never tracked the colour — an older blob's snapshot has
     neither key at all. */
  gramLabel?: string;
  lowStock?: { label: string; tone: string } | null;
  productId?: string;
  material?: string;
  hex?: string;
  done?: boolean;
  name?: string;
  printText?: string;
  printDone?: boolean;
  text?: string;
  part?: string;
  owners?: { quoteId: string; buyer: string; qty: number; done: boolean }[];
  bits?: ColorBit[];
  piecesLabel?: string;
  printKeys?: string[];
  ownerIds?: string[];
  checked?: boolean;
  partial?: boolean;
  label?: string;
  value?: string;
  options?: string[];
  scope?: string;
  entryId?: string;
  minutes?: number;
  min?: string;
  max?: string;
  stale?: boolean;
  disabled?: boolean;
};

export type ProductionSnapshot = {
  metrics: {
    waiting: number;
    scheduled: number;
    loadLabel: string;
    loadOk: boolean;
  };
  toolbar: {
    group: string;
    view: string;
    showCompleted: boolean;
    soonDays: number;
    search: string;
    sortKey: string;
    sortDir: string;
  };
  empty: ProdEmpty | null;
  focusQuoteId: string | null;
  /** Monotonic; remounts date inputs so refuse snaps DOM to stored value. */
  paintToken?: number;
  board: null | {
    group: string;
    open: ProdNode[];
    done: ProdNode[];
  };
};

/* The sentence a shut control carries, in one copy: the blob keeps the same words
   in `CLOSED_PRESS_WORDS`, so a wording change is one edit in each place. */
const CLOSED_PRESS_TITLE = "Completed orders cannot be changed";

function useProductionSnapshot(): ProductionSnapshot | null {
  const [snap, setSnap] = React.useState<ProductionSnapshot | null>(null);

  React.useEffect(() => {
    let unsub: (() => void) | undefined;
    let timer: number | undefined;
    let delay = 50;
    const attach = () => {
      const shop = getKmlabsShop();
      if (!shop?.subscribeView) return false;
      const initial = shop.getView("production");
      if (initial) setSnap(initial as ProductionSnapshot);
      unsub = shop.subscribeView("production", (next) => {
        setSnap(next as ProductionSnapshot | null);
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

function payToneBorder(tone: string | undefined): string {
  if (tone === "k-paid") return "border-l-emerald-500";
  if (tone === "k-dp") return "border-l-amber-500";
  return "border-l-border";
}

function payToneClass(tone: string | undefined): string {
  if (tone === "k-paid") {
    return "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
  }
  if (tone === "k-dp") {
    return "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-400";
  }
  return "border-border bg-muted text-muted-foreground";
}

function latestToneClass(tone: string | undefined): string {
  if (tone === "late") return "font-semibold text-destructive";
  if (tone === "today") return "font-semibold text-amber-700 dark:text-amber-400";
  if (tone === "soon") return "font-semibold text-amber-700 dark:text-amber-400";
  return "";
}

function foldKindFor(node: ProdNode): string | null {
  if (node.kind === "card") return "card";
  if (node.kind === "mat-panel") return "mat";
  if (node.kind === "product-panel") return "product";
  if (node.kind === "colors") return "colors";
  if (node.kind === "color-panel") return "colorPanel";
  if (node.kind === "color-product") return "colorProduct";
  return null;
}

function foldKeyFor(node: ProdNode): string | null {
  if (node.kind === "card") return node.quoteId || null;
  if (node.key != null && node.key !== "") return String(node.key);
  return null;
}

/** Quote id briefly ring-highlighted after calendar/jump focus. */
const FocusTargetContext = React.createContext<string | null>(null);
const PaintTokenContext = React.createContext<number>(0);

function PartialCheck({
  checked,
  partial,
  label,
  disabled,
  onChange,
}: {
  checked: boolean;
  partial: boolean;
  label: string;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  const ref = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    if (ref.current) ref.current.indeterminate = !!partial;
  }, [partial, checked]);
  return (
    <label className="inline-flex items-center gap-2">
      <input
        ref={ref}
        type="checkbox"
        className="size-4 accent-primary"
        checked={checked}
        disabled={!!disabled}
        title={disabled ? CLOSED_PRESS_TITLE : undefined}
        aria-label={label || "Mark print complete"}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

function TipText({
  text,
  tip,
  className,
}: {
  text: string;
  tip?: string;
  className?: string;
}) {
  if (!tip) {
    return <span className={className}>{text}</span>;
  }
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            className={cn(
              "cursor-help border-0 bg-transparent p-0 text-left underline decoration-dotted underline-offset-2",
              className,
            )}
          >
            {text}
          </button>
        }
      />
      <TooltipContent>{tip}</TooltipContent>
    </Tooltip>
  );
}

function StatusSelect({ node }: { node: StatusNode }) {
  const production = getKmlabsShop()?.production;
  return (
    <div className="flex flex-col gap-1">
      <label
        className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase"
        htmlFor={`ps-${node.scope || "x"}-${node.quoteId}`}
      >
        Production
      </label>
      <select
        id={`ps-${node.scope || "x"}-${node.quoteId}`}
        className="h-8 max-w-full rounded-lg border border-input bg-input/30 px-2 text-sm"
        aria-label="Production status"
        value={node.value}
        disabled={!!node.disabled}
        title={node.disabled ? CLOSED_PRESS_TITLE : undefined}
        onChange={(e) => production?.setProdStatus(node.quoteId, e.target.value)}
      >
        {(node.options || []).map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    </div>
  );
}

function ColorBits({ bits }: { bits: ColorBit[] }) {
  if (!bits.length) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {bits.map((bit, i) => (
        <React.Fragment key={`${bit.hex}-${bit.name}-${i}`}>
          {i > 0 ? (
            <span className="text-muted-foreground" aria-hidden>
              ·
            </span>
          ) : null}
          <span
            className={cn(
              "inline-flex items-center gap-1",
              bit.done && "opacity-55 line-through",
            )}
          >
            <i
              aria-hidden
              className={cn(
                "inline-block size-3.5 rounded-full border border-border",
                !bit.hex && "bg-muted",
              )}
              style={bit.hex ? { background: bit.hex } : undefined}
            />
            <span className="text-sm">{bit.name || bit.hex || "No color"}</span>
            {bit.partLabel ? (
              <span className="text-xs text-muted-foreground">
                ({bit.partLabel})
              </span>
            ) : null}
          </span>
        </React.Fragment>
      ))}
    </span>
  );
}

function DatesAside({
  hints,
  meter,
  legacy,
}: {
  hints?: string[];
  meter?: MeterInfo | null;
  legacy: LegacyDateNode[];
}) {
  const production = getKmlabsShop()?.production;
  const paintToken = React.useContext(PaintTokenContext);
  return (
    <div className="flex flex-col gap-2">
      {(hints || []).map((hint) => (
        <span key={hint} className="text-xs text-muted-foreground">
          {hint}
        </span>
      ))}
      {legacy.map((entry) => (
        <div key={entry.entryId} className="flex flex-wrap items-center gap-2">
          <input
            key={`${entry.quoteId}-${entry.entryId}-${entry.value || ""}-${paintToken}`}
            type="date"
            className="h-8 rounded-lg border border-input bg-input/30 px-2 text-sm"
            value={entry.value || ""}
            disabled={!!entry.disabled}
            title={entry.title || undefined}
            aria-label="Legacy production date"
            onChange={(e) =>
              production?.setEntryDate(entry.quoteId, entry.entryId, e.target.value)
            }
          />
          <input
            type="number"
            className="h-8 w-20 rounded-lg border border-input bg-input/30 px-2 text-sm tabular-nums"
            min={0}
            step={1}
            value={entry.minutes}
            disabled={!!entry.disabled}
            title={entry.title || undefined}
            aria-label="Legacy production minutes"
            onChange={(e) =>
              production?.setMinutes(entry.quoteId, entry.entryId, e.target.value)
            }
          />
          <span className="text-xs text-muted-foreground">{entry.minutesLabel}</span>
          <Button
            type="button"
            size="icon-xs"
            variant="destructive"
            disabled={!!entry.disabled}
            title={entry.title || undefined}
            aria-label="Remove legacy production date"
            onClick={() =>
              production?.removeLegacyDate(entry.quoteId, entry.entryId)
            }
          >
            ×
          </Button>
        </div>
      ))}
      {meter ? (
        <div
          className={cn(
            "text-xs font-medium",
            meter.over ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {meter.text}
        </div>
      ) : null}
    </div>
  );
}

function FoldDetails({
  node,
  className,
  summary,
  children,
  dataAttrs,
}: {
  node: ProdNode;
  className?: string;
  summary: React.ReactNode;
  children: React.ReactNode;
  dataAttrs?: Record<string, string | undefined>;
}) {
  const production = getKmlabsShop()?.production;
  const foldKind = foldKindFor(node);
  const foldKey = foldKeyFor(node);
  const open = node.open !== false;
  const bar =
    node.kind === "card" ||
    node.kind === "color-panel" ||
    node.kind === "color-product" ||
    node.kind === "mat-panel" ||
    node.kind === "product-panel";

  return (
    <details
      className={className}
      open={open}
      {...Object.fromEntries(
        Object.entries(dataAttrs || {}).filter(([, v]) => v != null),
      )}
      onToggle={(e) => {
        const el = e.currentTarget;
        if (!foldKind || !foldKey || !production) return;
        /* Browser already flipped open; sync fold map without fighting controlled open. */
        production.setFold(foldKind, foldKey, el.open);
      }}
    >
      <summary
        className={cn(
          "flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden",
          bar && "min-h-9",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "inline-block text-muted-foreground transition-transform",
            open && "rotate-90",
          )}
        >
          ▸
        </span>
        <div className="min-w-0 flex-1">{summary}</div>
      </summary>
      <div className="mt-2 pl-5">{children}</div>
    </details>
  );
}

function renderChildren(
  nodes: ProdNode[] | undefined,
  opts?: { skipLegacy?: boolean },
): React.ReactNode {
  return (nodes || [])
    .filter((n) => !(opts?.skipLegacy && n.kind === "legacy-date"))
    .map((node, i) => (
      <ProdNodeView key={`${node.kind}-${node.key || node.quoteId || node.entryId || i}`} node={node} />
    ));
}

function collectLegacy(nodes: ProdNode[] | undefined): LegacyDateNode[] {
  return (nodes || []).filter((n): n is LegacyDateNode => n.kind === "legacy-date");
}

function ProdNodeView({ node }: { node: ProdNode }) {
  const production = getKmlabsShop()?.production;
  const focusTargetId = React.useContext(FocusTargetContext);

  if (node.kind === "check") {
    const check = node as CheckNode;
    return (
      <PartialCheck
        checked={!!check.checked}
        partial={!!check.partial}
        label={check.label || ""}
        disabled={!!check.disabled}
        onChange={(next) =>
          production?.setPrints(check.printKeys || [], check.ownerIds || [], next)
        }
      />
    );
  }

  if (node.kind === "set-date") {
    const sd = node as SetDateNode;
    const paintToken = React.useContext(PaintTokenContext);
    const keys = (sd.printKeys || []).join(",");
    return (
      <input
        key={`${sd.quoteId}-${keys}-${sd.value || ""}-${paintToken}`}
        type="date"
        className={cn(
          "h-8 rounded-lg border border-input bg-input/30 px-2 text-sm",
          sd.stale && "border-destructive text-destructive",
        )}
        value={sd.value || ""}
        min={sd.min || undefined}
        max={sd.max || undefined}
        disabled={!!sd.disabled}
        aria-label="Production date for this colour set"
        title={sd.title || undefined}
        onChange={(e) =>
          production?.setSetDate(sd.quoteId, sd.printKeys || [], e.target.value)
        }
      />
    );
  }

  if (node.kind === "status") {
    return <StatusSelect node={node as StatusNode} />;
  }

  if (node.kind === "legacy-date") {
    /* Painted via DatesAside on the parent card/owner. */
    return null;
  }

  if (node.kind === "empty-items") {
    return (
      <div className="text-sm text-muted-foreground">
        {node.text || "No items yet — quote this order first"}
      </div>
    );
  }

  if (node.kind === "hint") {
    return (
      <div className="text-xs text-muted-foreground">{node.text}</div>
    );
  }

  if (node.kind === "item") {
    return (
      <div
        className={cn(
          "rounded-lg border border-border/60 px-3 py-2",
          node.finished && "opacity-60",
        )}
      >
        <div className="flex items-baseline justify-between gap-2">
          <span className={cn("font-medium", node.finished && "line-through")}>
            {node.name || "Item"} × {node.qty ?? 1}
          </span>
          <span className="text-xs tabular-nums text-muted-foreground">
            {node.minutesLabel}
          </span>
        </div>
        {node.printText ? (
          <div
            className={cn(
              "mt-1 text-sm",
              node.printDone && "opacity-55 line-through",
            )}
          >
            <span className="mr-1 text-xs font-medium text-muted-foreground uppercase">
              Text
            </span>
            {node.printText}
          </div>
        ) : null}
        <div className="mt-1 space-y-1">{renderChildren(node.children)}</div>
      </div>
    );
  }

  if (node.kind === "line-group") {
    return (
      <div className="space-y-1">
        {node.printText ? (
          <div
            className={cn(
              "text-sm",
              node.printDone && "opacity-55 line-through",
            )}
          >
            <span className="mr-1 text-xs font-medium text-muted-foreground uppercase">
              Text
            </span>
            {node.printText}
          </div>
        ) : null}
        {renderChildren(node.children)}
      </div>
    );
  }

  if (node.kind === "colors") {
    return (
      <FoldDetails
        node={node}
        className="rounded-md border border-border/50 px-2 py-1.5"
        summary={
          <span className="text-sm font-medium text-muted-foreground">Colors</span>
        }
      >
        <div className="space-y-1.5">{renderChildren(node.children)}</div>
      </FoldDetails>
    );
  }

  if (node.kind === "color-set") {
    const kids = node.children || [];
    const check = kids.find((c) => c.kind === "check");
    const setDate = kids.find((c) => c.kind === "set-date");
    return (
      <div
        className={cn(
          "flex flex-wrap items-center gap-2 py-1",
          node.done && "opacity-60",
        )}
      >
        {check ? <ProdNodeView node={check} /> : null}
        <ColorBits bits={node.bits || []} />
        <span className="text-xs text-muted-foreground">×{node.qty ?? 1}</span>
        {setDate ? <ProdNodeView node={setDate} /> : null}
      </div>
    );
  }

  if (node.kind === "color-run") {
    const check = (node.children || []).find((c) => c.kind === "check");
    const label = node.part || (node.text ? "Text" : "Piece");
    return (
      <div
        className={cn(
          "flex items-start gap-2 border-t border-border/40 py-2 first:border-t-0",
          node.done && "opacity-60",
        )}
      >
        {check ? <ProdNodeView node={check} /> : null}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
            <span className={cn(node.done && "line-through")}>{label}</span>
            <span className="text-muted-foreground">×{node.qty ?? 1}</span>
          </div>
          {node.text ? (
            <div
              className={cn(
                "mt-0.5 text-sm",
                node.done && "line-through opacity-55",
              )}
            >
              <span className="mr-1 text-xs font-medium text-muted-foreground uppercase">
                Text
              </span>
              {node.text}
            </div>
          ) : null}
          {(node.owners || []).length ? (
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
              {node.owners!.map((o) => (
                <span
                  key={o.quoteId}
                  className={cn(o.done && "line-through opacity-55")}
                >
                  {o.buyer} × {o.qty}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  if (node.kind === "color-panel") {
    return (
      <FoldDetails
        node={node}
        className={cn(
          "rounded-xl border border-border bg-card p-1",
          node.done && "opacity-80",
        )}
        summary={
          <div className="flex flex-wrap items-center gap-2 pr-2">
            <span className="inline-flex items-center gap-2 font-semibold">
              <i
                aria-hidden
                className={cn(
                  "inline-block size-3.5 rounded-full border border-border",
                  !node.hex && "bg-muted",
                )}
                style={node.hex ? { background: node.hex } : undefined}
              />
              {node.title || "No color"}
              {node.gramLabel ? (
                <span
                  className="text-xs font-normal tabular-nums text-muted-foreground"
                  title={`${node.gramLabel} on hand on this spool colour`}
                >
                  {node.gramLabel}
                </span>
              ) : null}
              {node.lowStock ? (
                <TonePill tone={node.lowStock.tone}>{node.lowStock.label}</TonePill>
              ) : null}
            </span>
            <span className="text-xs text-muted-foreground">
              {node.material}
              {node.runCount != null
                ? ` · ${node.runCount} ${node.runCount === 1 ? "run" : "runs"}`
                : ""}
              {node.minutesLabel ? ` · ${node.minutesLabel}` : ""}
            </span>
            <span className="ml-auto text-sm font-medium tabular-nums">
              {node.qtyLabel}
            </span>
          </div>
        }
      >
        {renderChildren(node.children)}
      </FoldDetails>
    );
  }

  if (node.kind === "color-product") {
    return (
      <FoldDetails
        node={node}
        className="rounded-xl border border-border bg-card p-1"
        summary={
          <div className="flex flex-wrap items-center justify-between gap-2 pr-2">
            <div>
              <div className="font-semibold">{node.title}</div>
              <div className="text-xs text-muted-foreground">
                {node.colorCount === 1
                  ? "1 colour"
                  : `${node.colorCount ?? 0} colours`}
                {node.minutesLabel ? ` · ${node.minutesLabel}` : ""}
              </div>
            </div>
            <div className="text-sm font-medium tabular-nums">{node.qtyLabel}</div>
          </div>
        }
        dataAttrs={{ "data-product-id": node.productId }}
      >
        <div className="space-y-2">{renderChildren(node.children)}</div>
      </FoldDetails>
    );
  }

  if (node.kind === "mat-panel") {
    return (
      <FoldDetails
        node={node}
        className="rounded-xl border border-border bg-card p-1"
        summary={
          <div className="flex flex-wrap items-center justify-between gap-2 pr-2">
            <div>
              <div className="font-semibold">{node.title}</div>
              <div className="text-xs text-muted-foreground">
                {node.productCount === 1
                  ? "1 product"
                  : `${node.productCount ?? 0} products`}
                {` · ${node.minutesLabel || "time unknown"}`}
              </div>
            </div>
            <div className="text-sm font-medium tabular-nums">{node.qtyLabel}</div>
          </div>
        }
        dataAttrs={{ "data-material-id": node.materialId }}
      >
        <div className="space-y-2">{renderChildren(node.children)}</div>
      </FoldDetails>
    );
  }

  if (node.kind === "product-panel") {
    return (
      <FoldDetails
        node={node}
        className="rounded-lg border border-border/70 bg-muted/20 p-1"
        summary={
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="font-semibold">{node.title}</span>
            <span className="text-sm text-muted-foreground">
              × {node.qty ?? 0}
              {node.orderCount != null
                ? ` · ${node.orderCount === 1 ? "1 order" : `${node.orderCount} orders`}`
                : ""}
              {node.minutesLabel ? ` · ${node.minutesLabel}` : ""}
            </span>
          </div>
        }
        dataAttrs={{ "data-product-id": node.productId }}
      >
        <div className="space-y-3">{renderChildren(node.children)}</div>
      </FoldDetails>
    );
  }

  if (node.kind === "owner") {
    const legacy = collectLegacy(node.children);
    return (
      <div
        className={cn(
          "rounded-lg border border-border border-l-4 bg-card p-3",
          payToneBorder(node.payTone),
          node.finished && "opacity-70",
        )}
        data-prod-owner={node.quoteId}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="font-semibold">{node.buyer}</div>
            <div className="text-xs text-muted-foreground">
              {node.numberLabel}
              {node.deliveryLabel ? ` · due ${node.deliveryLabel}` : ""}
            </div>
          </div>
          {node.payLabel ? (
            <span
              className={cn(
                "inline-block rounded-full border px-2 py-0.5 text-xs font-semibold",
                payToneClass(node.payTone),
              )}
            >
              {node.payLabel}
            </span>
          ) : null}
        </div>
        <div className="mt-2 space-y-2">
          {renderChildren(node.children, { skipLegacy: true })}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {node.piecesLabel ? (
            <span>
              <span className="mr-1 text-xs font-medium text-muted-foreground uppercase">
                Pieces
              </span>
              {node.piecesLabel}
            </span>
          ) : null}
          <span>
            <span className="mr-1 text-xs font-medium text-muted-foreground uppercase">
              Needs
            </span>
            {node.needLabel || "—"}
          </span>
          <span>
            <span className="mr-1 text-xs font-medium text-muted-foreground uppercase">
              Latest
            </span>
            <TipText
              text={node.latest?.text || "—"}
              tip={node.latest?.tip}
              className={latestToneClass(node.latest?.tone)}
            />
          </span>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {node.status ? <StatusSelect node={node.status} /> : null}
          {node.quoteId ? (
            <DatesAside
              hints={node.dateHints}
              meter={node.meter}
              legacy={legacy}
            />
          ) : null}
        </div>
      </div>
    );
  }

  if (node.kind === "card") {
    const legacy = collectLegacy(node.children);
    return (
      <FoldDetails
        node={node}
        className={cn(
          "rounded-xl border border-border border-l-4 bg-card p-1",
          payToneBorder(node.payTone),
          node.finished && "opacity-70",
          focusTargetId === node.quoteId && "ring-2 ring-ring ring-offset-2",
        )}
        dataAttrs={{ "data-prod-row": node.quoteId }}
        summary={
          <div className="flex flex-wrap items-center justify-between gap-2 pr-2">
            <div>
              <div className="font-semibold">{node.buyer}</div>
              <div className="font-mono text-xs text-muted-foreground">
                {node.numberLabel}
              </div>
            </div>
            {node.payLabel ? (
              <span
                className={cn(
                  "inline-block rounded-full border px-2 py-0.5 text-xs font-semibold",
                  payToneClass(node.payTone),
                )}
              >
                {node.payLabel}
              </span>
            ) : null}
          </div>
        }
      >
        <div className="grid gap-3 md:grid-cols-[1fr_auto]">
          <div className="space-y-2">
            {renderChildren(node.children, { skipLegacy: true })}
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <span>
                <span className="mr-1 text-xs font-medium text-muted-foreground uppercase">
                  Delivery
                </span>
                {node.deliveryLabel || "Not set"}
              </span>
              <span>
                <span className="mr-1 text-xs font-medium text-muted-foreground uppercase">
                  Needs
                </span>
                {node.needLabel || "—"}
              </span>
              <span>
                <span className="mr-1 text-xs font-medium text-muted-foreground uppercase">
                  Latest
                </span>
                <TipText
                  text={node.latest?.text || "—"}
                  tip={node.latest?.tip}
                  className={latestToneClass(node.latest?.tone)}
                />
              </span>
            </div>
          </div>
          <div className="flex min-w-[12rem] flex-col gap-3">
            {node.status ? <StatusSelect node={node.status} /> : null}
            {node.quoteId ? (
              <DatesAside
                hints={node.dateHints}
                meter={node.meter}
                legacy={legacy}
              />
            ) : null}
          </div>
        </div>
      </FoldDetails>
    );
  }

  /* Unknown descriptor — still walk children so extras stay visible. */
  return (
    <div className="space-y-1" data-prod-kind={node.kind}>
      {node.title || node.name || node.text ? (
        <div className="text-sm font-medium">
          {node.title || node.name || node.text}
        </div>
      ) : null}
      {renderChildren(node.children)}
    </div>
  );
}

function EmptyState({ empty }: { empty: ProdEmpty }) {
  if (empty.kind === "none") {
    return (
      <div className="rounded-xl border border-dashed border-border bg-muted/30 px-6 py-12 text-center">
        <div className="text-lg font-semibold">Nothing to make yet</div>
        <p className="mt-2 text-sm text-muted-foreground">
          Save a quote and it will appear here with the time it needs and its
          latest start date.
        </p>
      </div>
    );
  }
  if (empty.kind === "all-scheduled") {
    return (
      <div className="rounded-xl border border-dashed border-border bg-muted/30 px-6 py-12 text-center">
        <div className="text-lg font-semibold">Everything is scheduled</div>
        <p className="mt-2 text-sm text-muted-foreground">
          Every order still to be made already has a production date.
        </p>
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-dashed border-border bg-muted/30 px-6 py-12 text-center">
      <div className="text-lg font-semibold">Nothing here</div>
      <p className="mt-2 text-sm text-muted-foreground">
        No order matches that view or search.
      </p>
    </div>
  );
}

function SegGroup({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className="inline-flex flex-wrap rounded-4xl border border-border p-0.5"
      role="group"
      aria-label={label}
    >
      {children}
    </div>
  );
}

function SegBtn({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant={pressed ? "secondary" : "ghost"}
      aria-pressed={pressed}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function MetricCard({
  label,
  value,
  valueClassName,
}: {
  label: string;
  value: string;
  valueClassName?: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
        {label}
      </div>
      <div className={cn("mt-1 text-lg font-semibold tabular-nums", valueClassName)}>
        {value}
      </div>
    </div>
  );
}

/** Presentational Production tab; snapshot and intents come from the shop bridge. */
export function ProductionPanel() {
  const snap = useProductionSnapshot();
  const [targetId, setTargetId] = React.useState<string | null>(null);
  const boardRef = React.useRef<HTMLDivElement>(null);

  /* Empty / missing board: drop stuck focus so Calendar jump does not hang. */
  React.useEffect(() => {
    if (!snap) return;
    if ((snap.empty || !snap.board) && snap.focusQuoteId) {
      getKmlabsShop()?.production?.clearFocus();
    }
  }, [snap, snap?.empty, snap?.board, snap?.focusQuoteId]);

  /* Open + scroll + set highlight, then clearFocus. Highlight lives in targetId
     so the clearFocus rebuild must not cancel the 2.2s ring timeout. */
  React.useEffect(() => {
    if (!snap?.focusQuoteId) return;
    if (snap.empty || !snap.board) return;
    const id = snap.focusQuoteId;
    const production = getKmlabsShop()?.production;
    const root = boardRef.current;
    const card = root?.querySelector(
      `[data-prod-row="${CSS.escape(id)}"]`,
    ) as HTMLElement | null;

    if (!card) {
      /* Board may still be mounting; only clear when board nodes exist. */
      if (root && root.childElementCount > 0) production?.clearFocus();
      return;
    }

    if (card instanceof HTMLDetailsElement && !card.open) {
      production?.setFold("card", id, true);
      return;
    }

    setTargetId(id);
    card.scrollIntoView({ block: "center", behavior: "smooth" });
    production?.clearFocus();
  }, [snap?.focusQuoteId, snap?.board, snap?.empty]);

  React.useEffect(() => {
    if (!targetId) return;
    const t = window.setTimeout(() => setTargetId(null), 2200);
    return () => window.clearTimeout(t);
  }, [targetId]);

  if (!snap) return null;

  const production = getKmlabsShop()?.production;
  const tb = snap.toolbar;
  const hasBoard =
    !!snap.board &&
    ((snap.board.open && snap.board.open.length > 0) ||
      (snap.board.done && snap.board.done.length > 0));

  return (
    <FocusTargetContext.Provider value={targetId}>
    <PaintTokenContext.Provider value={snap.paintToken || 0}>
    <div className="flex min-w-0 flex-col gap-4" data-production-panel>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <MetricCard label="Waiting" value={String(snap.metrics.waiting)} />
        <MetricCard label="Scheduled" value={String(snap.metrics.scheduled)} />
        <MetricCard
          label="Booked next 7 days"
          value={snap.metrics.loadLabel}
          valueClassName={
            snap.metrics.loadOk ? "text-emerald-700 dark:text-emerald-400" : undefined
          }
        />
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold tracking-tight">Production line</h2>
          <p className="text-sm text-muted-foreground">
            By Color, each product is a panel and its colours nest under it. Paid
            work is listed first so an unpaid order does not jump the queue.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SegGroup label="Group the production line">
            <SegBtn
              pressed={tb.group === "color"}
              onClick={() => production?.setGroup("color")}
            >
              By Color
            </SegBtn>
            <SegBtn
              pressed={tb.group === "owner"}
              onClick={() => production?.setGroup("owner")}
            >
              By Customer
            </SegBtn>
            <SegBtn
              pressed={tb.group === "material"}
              onClick={() => production?.setGroup("material")}
            >
              By Product
            </SegBtn>
          </SegGroup>
          <SegGroup label="Which orders to show">
            <SegBtn
              pressed={tb.view === "waiting"}
              onClick={() => production?.setView("waiting")}
            >
              Waiting
            </SegBtn>
            <SegBtn
              pressed={tb.view === "scheduled"}
              onClick={() => production?.setView("scheduled")}
            >
              Scheduled
            </SegBtn>
            <SegBtn
              pressed={tb.view === "all"}
              onClick={() => production?.setView("all")}
            >
              All
            </SegBtn>
          </SegGroup>
          <SegGroup label="Completed orders">
            <SegBtn
              pressed={tb.showCompleted}
              onClick={() => production?.setShowCompleted(true)}
            >
              Show completed
            </SegBtn>
            <SegBtn
              pressed={!tb.showCompleted}
              onClick={() => production?.setShowCompleted(false)}
            >
              Hide completed
            </SegBtn>
          </SegGroup>
          <label className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
            <span>Flag a start within</span>
            <Input
              type="number"
              className="h-8 w-16"
              min={0}
              max={60}
              step={1}
              inputMode="numeric"
              aria-label="Flag latest starts within this many days"
              value={tb.soonDays}
              onChange={(e) =>
                production?.setSoonDays(Number(e.target.value) || 0)
              }
            />
            <span>days</span>
          </label>
          <Input
            type="search"
            className="w-full min-w-[12rem] md:w-64"
            placeholder="Search customer, product, or material"
            aria-label="Search production orders"
            value={tb.search}
            onChange={(e) => production?.setSearch(e.target.value)}
          />
        </div>
      </div>

      {hasBoard && snap.board ? (
        <div ref={boardRef} className="flex flex-col gap-3" data-prod-board>
          <div className="flex flex-col gap-2.5">
            {snap.board.open.map((node, i) => (
              <ProdNodeView
                key={`open-${node.kind}-${node.key || node.quoteId || i}`}
                node={node}
              />
            ))}
          </div>
          {snap.board.done.length > 0 ? (
            <section className="rounded-xl border border-border bg-muted/20 p-3">
              <header className="mb-3">
                <h3 className="text-base font-semibold">Completed</h3>
                <p className="text-xs text-muted-foreground">
                  {snap.board.done.length === 1
                    ? "1 order"
                    : `${snap.board.done.length} orders`}
                </p>
              </header>
              <div className="flex flex-col gap-2.5 opacity-80">
                {snap.board.done.map((node, i) => (
                  <ProdNodeView
                    key={`done-${node.kind}-${node.key || node.quoteId || i}`}
                    node={node}
                  />
                ))}
              </div>
            </section>
          ) : null}
        </div>
      ) : snap.empty ? (
        <EmptyState empty={snap.empty} />
      ) : null}
    </div>
    </PaintTokenContext.Provider>
    </FocusTargetContext.Provider>
  );
}
