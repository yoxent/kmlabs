"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { RiArrowDownSLine } from "@remixicon/react";

import { getKmlabsShop } from "@/components/shop/kmlabs-shop";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "cn";

type FieldSnap = {
  key: string;
  label: string;
  tip: string;
  step: string;
  min?: number;
  max?: number;
  money: boolean;
  suf: string;
  value: string;
};

type PrinterField = {
  key: string;
  label: string;
  step: string;
  min?: number;
  money: boolean;
  suf: string;
  value: string;
};

type PrinterCard = {
  id: string;
  name: string;
  open: boolean;
  canRemove: boolean;
  fields: PrinterField[];
  rateValueLabel: string;
  rateSuffix: string;
};

type PanelSnap = {
  id: string;
  title: string;
  sub: string;
  tipLines: string[];
  note: string;
  open: boolean;
  fields: FieldSnap[];
  printers?: PrinterCard[];
  addPrinterLabel?: string;
  warning?: null | { kind: "impossible" | "thinTake"; title: string; body: string };
};

type AdsWeek = {
  id: string;
  start: string;
  end: string;
  amount: number;
  amountLabel: string;
  startLabel: string;
};

type AdsMonth = {
  month: string;
  label: string;
  total: number;
  totalLabel: string;
  weeksLabel: string;
  /** That month's sales, the same figure the Orders header shows. */
  salesLabel: string;
  /** Ads as a share of those sales, or "no sales yet" when there are none. */
  shareLabel: string;
};

type AdsSnap = {
  title: string;
  sub: string;
  note: string;
  addLabel: string;
  emptyLabel: string;
  totalLabel: string;
  weeks: AdsWeek[];
  months: AdsMonth[];
};

export type CalculatorSnapshot = {
  intro: string;
  strip: {
    materialsCount: number;
    materialsLabel: string;
    machineLabel: string;
  };
  panels: PanelSnap[];
  ads: AdsSnap;
  selectPrinterNameId: string;
};

const fieldClass =
  "h-8 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-sm tabular-nums";

function useCalculatorSnapshot(): CalculatorSnapshot | null {
  const [snap, setSnap] = React.useState<CalculatorSnapshot | null>(null);

  React.useEffect(() => {
    let unsub: (() => void) | undefined;
    let timer: number | undefined;
    let delay = 50;
    const attach = () => {
      const shop = getKmlabsShop();
      if (!shop?.subscribeView) return false;
      const initial = shop.getView("calculator");
      if (initial) setSnap(initial as CalculatorSnapshot);
      unsub = shop.subscribeView("calculator", (next) => {
        setSnap(next as CalculatorSnapshot | null);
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

function RateField({
  field,
  onValue,
  onSettle,
}: {
  field: FieldSnap;
  onValue: (raw: string) => void;
  onSettle: () => void;
}) {
  const id = "calc-" + field.key;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="flex items-center gap-1 text-sm font-medium text-muted-foreground">
        <span>{field.label}</span>
        {field.tip ? <span className="font-normal text-muted-foreground/80">({field.tip})</span> : null}
      </label>
      <div
        className={cn(
          "relative flex items-center",
          field.money && "[&_input]:pl-6",
          field.suf && "[&_input]:pr-10",
        )}
      >
        {field.money ? (
          <span className="pointer-events-none absolute left-2 text-sm text-muted-foreground">₱</span>
        ) : null}
        <LiveField
          id={id}
          label={field.label}
          type="number"
          inputMode="decimal"
          step={field.step}
          min={field.min}
          max={field.max}
          value={field.value}
          className={fieldClass}
          onValue={onValue}
          onSettle={onSettle}
        />
        {field.suf ? (
          <span className="pointer-events-none absolute right-2 text-sm text-muted-foreground">
            {field.suf}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function PrinterBlock({ printer }: { printer: PrinterCard }) {
  const calc = getKmlabsShop()?.calculator;
  return (
    <div
      className={cn(
        "rounded-lg bg-muted/10 p-2.5 shadow-[inset_0_0_0_1px] shadow-border/40",
        !printer.open && "[&_.printer-body]:hidden",
      )}
      data-printer={printer.id}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="grid size-7 shrink-0 place-items-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground"
          aria-expanded={printer.open}
          aria-controls={"prn-body-" + printer.id}
          aria-label={printer.open ? "Collapse printer" : "Expand printer"}
          onClick={() => calc?.setPrinterOpen(printer.id, !printer.open)}
        >
          <RiArrowDownSLine
            className={cn("size-4 transition-transform", !printer.open && "-rotate-90")}
            aria-hidden
          />
        </button>
        <LiveField
          id={"prn-name-" + printer.id}
          label="Printer name"
          value={printer.name}
          className={fieldClass}
          onValue={(v) => calc?.setPrinterField(printer.id, "name", v)}
          onSettle={() => calc?.blurPrinterField(printer.id, "name")}
        />
        {printer.canRemove ? (
          <Button
            type="button"
            size="sm"
            variant="destructive"
            onClick={(e) => calc?.removePrinter(printer.id, e.currentTarget)}
          >
            Remove
          </Button>
        ) : null}
      </div>
      <div className="printer-body mt-2.5" id={"prn-body-" + printer.id} hidden={!printer.open}>
        <div className="grid gap-3 sm:grid-cols-2">
          {printer.fields.map((field) => (
            <div key={field.key} className="flex min-w-0 flex-col gap-1">
              <label
                htmlFor={"prn-" + printer.id + "-" + field.key}
                className="text-sm font-medium text-muted-foreground"
              >
                {field.label}
              </label>
              <div
                className={cn(
                  "relative flex items-center",
                  field.money && "[&_input]:pl-6",
                  field.suf && "[&_input]:pr-8",
                )}
              >
                {field.money ? (
                  <span className="pointer-events-none absolute left-2 text-sm text-muted-foreground">
                    ₱
                  </span>
                ) : null}
                <LiveField
                  id={"prn-" + printer.id + "-" + field.key}
                  label={field.label}
                  type="number"
                  inputMode="decimal"
                  step={field.step}
                  min={field.min}
                  value={field.value}
                  className={fieldClass}
                  onValue={(v) => calc?.setPrinterField(printer.id, field.key, v)}
                  onSettle={() => calc?.blurPrinterField(printer.id, field.key)}
                />
                {field.suf ? (
                  <span className="pointer-events-none absolute right-2 text-sm text-muted-foreground">
                    {field.suf}
                  </span>
                ) : null}
              </div>
            </div>
          ))}
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          <b className="font-semibold text-foreground">{printer.rateValueLabel}</b>{" "}
          {printer.rateSuffix}
        </p>
      </div>
    </div>
  );
}

function SectTip({ title, tipLines }: { title: string; tipLines: string[] }) {
  if (!tipLines.length) {
    return <span className="text-sm font-semibold tracking-tight">{title}</span>;
  }
  /* Span (not a nested button) so the fold header stays one control; hover/focus
     still opens the tip like vanilla .sect-tip. */
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            tabIndex={0}
            className="cursor-help text-sm font-semibold tracking-tight underline decoration-dotted underline-offset-[3px]"
          >
            {title}
          </span>
        }
      />
      <TooltipContent
        side="bottom"
        align="start"
        sideOffset={8}
        className="flex max-w-sm flex-col gap-1.5 whitespace-normal rounded-md px-2.5 py-2 text-left text-xs leading-snug"
      >
        {tipLines.map((line, i) => (
          <p key={i} className="m-0">
            {line}
          </p>
        ))}
      </TooltipContent>
    </Tooltip>
  );
}

/* Ads are bought by the week and billed to the day they are paid, so the rows
   keep both ends of the week while the money is read by the month of `start`.
   Both are shown: a shop that has just paid wants to see the month it landed in,
   and the range is what the money actually bought. */
function AdsCard({ ads }: { ads: AdsSnap }) {
  const calc = getKmlabsShop()?.calculator;
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card" data-calculator-ads>
      <div className="px-4 py-3">
        <h2 className="text-sm font-semibold">{ads.title}</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">{ads.sub}</p>
      </div>
      <div className="space-y-3 border-t border-border px-4 py-3">
        {ads.months.length ? (
          <ul className="flex flex-wrap gap-2" data-ads-months>
            {ads.months.map((month) => (
              <li
                key={month.month}
                className="inline-flex flex-col gap-0.5 rounded-lg border border-border px-2.5 py-1.5 text-xs"
                data-ads-month={month.month}
              >
                <span className="inline-flex items-baseline gap-1">
                  <span className="text-muted-foreground">{month.label}</span>
                  <b className="font-semibold tabular-nums">{month.totalLabel}</b>
                  <span className="text-muted-foreground">· {month.weeksLabel}</span>
                </span>
                {/* Sales are read from the quotes at render; only the weeks are
                    stored. A month with no sales says so rather than printing a
                    percentage of nothing. */}
                <span className="text-muted-foreground" data-ads-share>
                  {month.salesLabel} sales · {month.shareLabel}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{ads.emptyLabel}</p>
        )}
        <div className="flex flex-col gap-2">
          {ads.weeks.map((week) => (
            <div key={week.id} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_7rem_auto]" data-ads-week={week.id}>
              <label className="text-xs text-muted-foreground">
                Week starts
                <input
                  type="date"
                  className={fieldClass}
                  value={week.start}
                  aria-label="Week starts"
                  onChange={(e) => calc?.setAdWeekField(week.id, "start", e.target.value)}
                />
              </label>
              <label className="text-xs text-muted-foreground">
                Week ends
                <input
                  type="date"
                  className={fieldClass}
                  value={week.end}
                  aria-label="Week ends"
                  onChange={(e) => calc?.setAdWeekField(week.id, "end", e.target.value)}
                />
              </label>
              <label className="text-xs text-muted-foreground">
                Amount
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  className={fieldClass}
                  value={week.amount}
                  aria-label="Ad amount"
                  onChange={(e) => calc?.setAdWeekField(week.id, "amount", e.target.value)}
                />
              </label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-label={"Remove the week of " + week.start}
                onClick={() => calc?.removeAdWeek(week.id)}
              >
                Remove
              </Button>
              <p className="text-xs text-muted-foreground sm:col-span-4">{week.startLabel}</p>
            </div>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">{ads.note}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => calc?.addAdWeek()}>
            {ads.addLabel}
          </Button>
          {ads.weeks.length ? (
            <span className="text-xs text-muted-foreground">
              All weeks <b className="font-semibold tabular-nums">{ads.totalLabel}</b>
            </span>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function CalcPanelCard({ panel }: { panel: PanelSnap }) {
  const calc = getKmlabsShop()?.calculator;
  const bodyId = "calc-panel-" + panel.id;
  const foldLabel = (panel.open ? "Collapse " : "Expand ") + panel.title;
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="p-0">
        <h2 className="m-0">
          <button
            type="button"
            className="flex w-full items-center gap-2 px-4 py-3 text-left hover:bg-accent/40"
            aria-label={foldLabel}
            aria-expanded={panel.open}
            aria-controls={bodyId}
            onClick={() => calc?.setPanelOpen(panel.id, !panel.open)}
          >
            <span className="min-w-0 flex-1">
              <SectTip title={panel.title} tipLines={panel.tipLines} />
              <span className="mt-0.5 block text-xs font-normal text-muted-foreground" aria-hidden="true">
                {panel.sub}
              </span>
            </span>
            <RiArrowDownSLine
              className={cn("size-4 shrink-0 text-muted-foreground transition-transform", !panel.open && "-rotate-90")}
              aria-hidden
            />
          </button>
        </h2>
      </div>
      <div id={bodyId} className={cn("space-y-3 border-t border-border px-4 py-3", !panel.open && "hidden")} hidden={!panel.open}>
        {panel.warning ? (
          <div
            role="alert"
            className={cn(
              "rounded-md border px-3 py-2 text-sm",
              panel.warning.kind === "impossible"
                ? "border-destructive/40 bg-destructive/10 text-destructive"
                : "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-100",
            )}
          >
            <b className="font-semibold">{panel.warning.title}</b> {panel.warning.body}
          </div>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2">
          {panel.fields.map((field) => (
            <RateField
              key={field.key}
              field={field}
              onValue={(raw) => calc?.setField(field.key, raw)}
              onSettle={() => calc?.blurField(field.key)}
            />
          ))}
        </div>
        {panel.id === "machine" ? (
          <>
            {panel.note ? <p className="text-sm text-muted-foreground">{panel.note}</p> : null}
            <div className="flex flex-col gap-2">
              {(panel.printers || []).map((printer) => (
                <PrinterBlock key={printer.id} printer={printer} />
              ))}
            </div>
            <div className="pt-1">
              <Button type="button" size="sm" variant="outline" onClick={() => calc?.addPrinter()}>
                {panel.addPrinterLabel || "Add printer"}
              </Button>
            </div>
          </>
        ) : null}
        {panel.id !== "machine" && panel.note ? (
          <p className="text-sm text-muted-foreground">{panel.note}</p>
        ) : null}
      </div>
    </section>
  );
}

/** Slot under the rate bar, inside the calculator section. */
function useCalculatorHost() {
  const [host, setHost] = React.useState<HTMLElement | null>(null);
  React.useEffect(() => {
    setHost(document.getElementById("calculatorReactHost"));
  }, []);
  return host;
}

/** Presentational Calculator tab; snapshot and intents come from the shop bridge. */
export function CalculatorPanel() {
  const host = useCalculatorHost();
  const snap = useCalculatorSnapshot();

  React.useEffect(() => {
    if (!snap?.selectPrinterNameId) return;
    const el = document.getElementById("prn-name-" + snap.selectPrinterNameId);
    if (el instanceof HTMLInputElement) {
      el.focus();
      el.select();
    }
    getKmlabsShop()?.calculator.clearSelectPrinterName();
  }, [snap?.selectPrinterNameId]);

  if (!snap || !host) return null;

  const machine = snap.panels.find((p) => p.id === "machine");
  const loss = snap.panels.find((p) => p.id === "loss");
  const pricing = snap.panels.find((p) => p.id === "pricing");

  return createPortal(
    <div className="flex min-w-0 flex-col gap-4" data-calculator-panel>
      <p className="max-w-3xl text-sm text-muted-foreground">{snap.intro}</p>
      <div className="flex flex-wrap gap-2">
        <span className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs">
          Materials <b className="font-semibold">{snap.strip.materialsLabel}</b>
        </span>
        <span className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1 text-xs">
          Machine <b className="font-semibold">{snap.strip.machineLabel}</b>
        </span>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          {machine ? <CalcPanelCard panel={machine} /> : null}
          {loss ? <CalcPanelCard panel={loss} /> : null}
        </div>
        <div className="flex flex-col gap-4">
          {pricing ? <CalcPanelCard panel={pricing} /> : null}
          {/* An older blob's snapshot has no ads block; the card waits for one. */}
          {snap.ads ? <AdsCard ads={snap.ads} /> : null}
        </div>
      </div>
    </div>,
    host,
  );
}
