"use client";

import * as React from "react";
import { createPortal } from "react-dom";

import {
  ColorDot,
  TonePill,
  useInventoryHost,
  useInventorySnapshot,
  type InventoryRow,
  type NotDeductedRow,
  type OverviewSnapshot,
  type ReceiveSpool,
} from "@/components/shop/inventory-shared";
import { getKmlabsShop } from "@/components/shop/kmlabs-shop";
import { fieldLabelClass } from "@/components/shop/quotation-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "cn";

const selectClass =
  "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-sm";

const WHOLE = /^\d+$/;

function gramsText(n: number): string {
  return Math.round(n).toLocaleString("en-US") + " g";
}

function signedText(n: number): string {
  if (n === 0) return "0 g";
  return (n > 0 ? "+" : "-") + Math.abs(Math.round(n)).toLocaleString("en-US") + " g";
}

function MetricTile({ label, count }: { label: string; count: number }) {
  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <div className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
        {label}
      </div>
      <div className="mt-1 text-lg font-semibold tabular-nums">{count}</div>
    </div>
  );
}

/** Low-weight threshold. Typing changes nothing; only Set writes. */
function ThresholdField({ warnGrams }: { warnGrams: number }) {
  const [draft, setDraft] = React.useState(String(warnGrams));
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    setDraft(String(warnGrams));
    setError("");
  }, [warnGrams]);

  const text = draft.trim();
  const valid = WHOLE.test(text) && Number(text) >= 1;
  const unchanged = valid && Number(text) === warnGrams;

  return (
    <div className="flex flex-col gap-1">
      <label className={fieldLabelClass} htmlFor="invWarnGrams">
        Low weight at (g)
      </label>
      <div className="flex items-center gap-2">
        <Input
          id="invWarnGrams"
          inputMode="numeric"
          className="w-28"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setError("");
          }}
        />
        <Button
          type="button"
          variant="outline"
          disabled={!valid || unchanged}
          onClick={() => {
            const res = getKmlabsShop()?.inventory.setWarnGrams(text);
            if (res && !res.ok) setError(res.message);
          }}
        >
          Set
        </Button>
      </div>
      {error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function ReceiveSheet({
  open,
  spools,
  onOpenChange,
}: {
  open: boolean;
  spools: ReceiveSpool[];
  onOpenChange: (open: boolean) => void;
}) {
  const firstWithColors = spools.find((s) => !s.noColors) ?? spools[0];
  const [spoolId, setSpoolId] = React.useState(firstWithColors?.id ?? "");
  const [colorId, setColorId] = React.useState(firstWithColors?.colors[0]?.id ?? "");
  const [grams, setGrams] = React.useState(
    firstWithColors && firstWithColors.netGrams ? String(firstWithColors.netGrams) : "",
  );
  const [error, setError] = React.useState("");

  /* Every time the sheet opens it starts from the first spool that has a color. */
  React.useEffect(() => {
    if (!open) return;
    const first = spools.find((s) => !s.noColors) ?? spools[0];
    setSpoolId(first?.id ?? "");
    setColorId(first?.colors[0]?.id ?? "");
    setGrams(first && first.netGrams ? String(first.netGrams) : "");
    setError("");
    // Only on open: a snapshot refresh while typing must not rewrite the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const spool = spools.find((s) => s.id === spoolId);
  const text = grams.trim();
  const validGrams = WHOLE.test(text) && Number(text) >= 1;
  const canSubmit = !!spool && !spool.noColors && !!colorId && validGrams;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Add weight</SheetTitle>
          <SheetDescription>
            Add the weight of a new spool to a color. Only colors in the Materials
            library can be received.
          </SheetDescription>
        </SheetHeader>
        <form
          className="flex flex-col gap-4 px-6 pb-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (!canSubmit) return;
            const res = getKmlabsShop()?.inventory.receive(spoolId, colorId, text);
            if (!res) return;
            if (res.ok) onOpenChange(false);
            else setError(res.message);
          }}
        >
          <div>
            <label className={fieldLabelClass} htmlFor="invReceiveSpool">
              Spool
            </label>
            <select
              id="invReceiveSpool"
              className={selectClass}
              value={spoolId}
              onChange={(e) => {
                const next = spools.find((s) => s.id === e.target.value);
                setSpoolId(e.target.value);
                setColorId(next?.colors[0]?.id ?? "");
                setGrams(next && next.netGrams ? String(next.netGrams) : "");
                setError("");
              }}
            >
              {spools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          {spool && spool.noColors ? (
            <p className="text-sm text-muted-foreground">
              This spool has no colors yet. Add colors in Materials first, then add
              weight here.
            </p>
          ) : (
            <div>
              <label className={fieldLabelClass} htmlFor="invReceiveColor">
                Color
              </label>
              <select
                id="invReceiveColor"
                className={selectClass}
                value={colorId}
                onChange={(e) => {
                  setColorId(e.target.value);
                  setError("");
                }}
              >
                {(spool?.colors ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className={fieldLabelClass} htmlFor="invReceiveGrams">
              Weight (g)
            </label>
            <Input
              id="invReceiveGrams"
              inputMode="numeric"
              value={grams}
              onChange={(e) => {
                setGrams(e.target.value);
                setError("");
              }}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Whole grams. Starts at the spool&apos;s net weight from Materials.
            </p>
          </div>
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <Button type="submit" disabled={!canSubmit}>
            Add
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}

/** One row's count editor: the scale weight, and what it changes. */
function AdjustRow({ row, onClose }: { row: InventoryRow; onClose: () => void }) {
  const [draft, setDraft] = React.useState(String(row.onHandGrams > 0 ? row.onHandGrams : 0));
  const [error, setError] = React.useState("");
  const text = draft.trim();
  /* The blob owns the arithmetic ("500-25" is 475) so the preview and the save
     cannot disagree; a blob older than this panel only knows plain digits. */
  const preview = getKmlabsShop()?.inventory.previewGrams;
  const next = preview ? preview(text) : WHOLE.test(text) ? Number(text) : null;
  const valid = next !== null;
  const delta = next === null ? null : next - row.onHandGrams;

  return (
    <tr className="border-b border-border bg-muted/20">
      <td colSpan={4} className="py-3 text-left">
        <form
          className="flex flex-wrap items-end gap-3 px-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid) return;
            const res = getKmlabsShop()?.inventory.adjust(row.materialId, row.colorId, text);
            if (!res) return;
            if (res.ok) onClose();
            else setError(res.message);
          }}
        >
          <div>
            <label className={fieldLabelClass} htmlFor={"invAdjust-" + row.id}>
              Weight on the scale (g)
            </label>
            <Input
              id={"invAdjust-" + row.id}
              inputMode="text"
              autoComplete="off"
              className="w-44"
              autoFocus
              value={draft}
              onChange={(e) => {
                /* Digits, + and - only: anything else typed or pasted is dropped. */
                setDraft(e.target.value.replace(/[^0-9+-]/g, ""));
                setError("");
              }}
            />
          </div>
          <p className="min-w-[12rem] pb-2 text-sm text-muted-foreground" aria-live="polite">
            {next !== null && delta !== null
              ? `${signedText(delta)} · new weight ${gramsText(next)}`
              : "Whole grams, 0 or more. You can add and subtract, like 500-25."}
          </p>
          <div className="flex gap-2 pb-0.5">
            <Button type="submit" disabled={!valid}>
              Save count
            </Button>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
          </div>
          {error ? (
            <p className="w-full text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
        </form>
      </td>
    </tr>
  );
}

function escapeHtml(s: string): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function rowCaption(row: NotDeductedRow): string {
  const order = row.order || "Order no longer saved";
  const piece = row.piece || "Piece not named";
  const count = row.count > 1 ? ` \u00d7${row.count}` : "";
  const grams = row.gramsLabel ? ` \u00b7 ${row.gramsLabel}` : "";
  return `${order} \u00b7 ${piece}${count}${grams}`;
}

function NotDeductedFold({
  count,
  open,
  rows,
}: {
  count: number;
  open: boolean;
  rows: NotDeductedRow[];
}) {
  const inv = getKmlabsShop()?.inventory;

  const confirmDeduct = (row: NotDeductedRow, trigger: HTMLElement) => {
    const shop = getKmlabsShop();
    if (!shop?.inventory?.deductSkipped || !row.canDeduct) return;
    const grams = row.gramsLabel || gramsText(row.grams || 0);
    const after =
      row.afterGrams == null ? "" : ` Shelf after: <strong>${escapeHtml(gramsText(row.afterGrams))}</strong>.`;
    shop.openConfirm?.({
      title: "Deduct from stock?",
      body:
        `Take <strong>${escapeHtml(grams)}</strong> off the shelf for `
        + `<strong>${escapeHtml(row.order || "this order")}</strong>`
        + ` \u00b7 ${escapeHtml(row.piece || "this piece")}.`
        + after,
      confirmLabel: "Deduct",
      trigger,
      onConfirm: () => {
        shop.inventory.deductSkipped?.(row.id);
      },
    });
  };

  const confirmDismiss = (row: NotDeductedRow, trigger: HTMLElement) => {
    const shop = getKmlabsShop();
    if (!shop?.inventory?.dismissSkipped) return;
    shop.openConfirm?.({
      title: "Dismiss this warning?",
      body:
        "It stays ticked in Production and will not change stock. "
        + `Clear <strong>${escapeHtml(row.order || "this order")}</strong>`
        + ` \u00b7 ${escapeHtml(row.piece || "this piece")}?`,
      confirmLabel: "Dismiss",
      trigger,
      onConfirm: () => {
        shop.inventory.dismissSkipped?.(row.id);
      },
    });
  };

  return (
    <div
      className="rounded-xl border border-amber-500/35 bg-amber-500/10 text-sm text-amber-800 dark:text-amber-400"
      data-inventory-not-deducted
    >
      <button
        type="button"
        className="flex w-full items-center gap-2 px-3 py-2 text-left font-medium"
        aria-expanded={open}
        data-inventory-not-deducted-toggle
        onClick={() => inv?.setNotDeductedOpen?.(!open)}
      >
        <span className="inline-block w-3 shrink-0" aria-hidden>
          {open ? "▾" : "▸"}
        </span>
        <span>
          {count === 1
            ? "1 piece not deducted"
            : `${count} pieces not deducted`}
        </span>
      </button>
      {open ? (
        <ul className="flex flex-col gap-1 border-t border-amber-500/25 px-3 py-2">
          {rows.map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-center gap-2 py-0.5"
              data-inventory-not-deducted-row
            >
              <span className="min-w-0 flex-1 text-sm">
                <span className="font-medium">{row.order || "Order no longer saved"}</span>
                {" \u00b7 "}
                <span>{row.piece || "Piece not named"}</span>
                {row.count > 1 ? ` \u00d7${row.count}` : ""}
                {row.gramsLabel ? (
                  <span className="text-amber-800/80 dark:text-amber-400/80">
                    {" \u00b7 "}
                    {row.gramsLabel}
                  </span>
                ) : null}
              </span>
              <span className="flex shrink-0 items-center gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 border-amber-500/40 bg-transparent"
                  disabled={!row.canDeduct}
                  title={
                    row.canDeduct
                      ? undefined
                      : "Receive this colour first, or the piece cannot be matched"
                  }
                  data-inventory-deduct
                  onClick={(e) => confirmDeduct(row, e.currentTarget)}
                >
                  Deduct
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7"
                  data-inventory-dismiss
                  onClick={(e) => confirmDismiss(row, e.currentTarget)}
                >
                  Dismiss
                </Button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {/* Keep a stable caption for tests that only need the count line when folded. */}
      <span className="sr-only">{rows.map(rowCaption).join("; ")}</span>
    </div>
  );
}

function OverviewBody({ view }: { view: OverviewSnapshot }) {
  const inv = getKmlabsShop()?.inventory;
  const [receiveOpen, setReceiveOpen] = React.useState(false);
  const [adjustId, setAdjustId] = React.useState("");

  const tiles = view.tiles ?? [];
  const rows = view.rows ?? [];
  const notDeductedRows = view.notDeductedRows ?? [];
  const statuses = view.statuses ?? [];
  const spools = view.receive?.spools ?? [];

  return (
    <div className="flex min-w-0 flex-col gap-4" data-inventory-panel>
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0 max-w-3xl">
          <h2 className="text-lg font-semibold tracking-tight">Inventory</h2>
          <p className="text-sm text-muted-foreground">
            Weight on hand for each spool color you have counted, in grams. Ticking a
            piece in Production takes its weight off; unticking puts it back. Receive adds
            a new spool, and a count sets the weight to what the scale says.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <ThresholdField warnGrams={view.warnGrams} />
          <Button type="button" onClick={() => setReceiveOpen(true)}>
            Add
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {tiles.map((t) => (
          <MetricTile key={t.key} label={t.label} count={t.count} />
        ))}
      </div>

      {view.notDeducted > 0 ? (
        <NotDeductedFold
          count={view.notDeducted}
          open={!!view.notDeductedOpen}
          rows={notDeductedRows}
        />
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="search"
          className="w-full min-w-[12rem] md:w-56"
          placeholder="Search colors"
          aria-label="Search colors"
          value={view.search}
          onChange={(e) => inv?.setSearch(e.target.value)}
        />
        <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by status">
          {statuses.map((s) => (
            <Button
              key={s.value}
              type="button"
              size="sm"
              variant={view.status === s.value ? "default" : "outline"}
              aria-pressed={view.status === s.value}
              onClick={() => inv?.setStatus(s.value)}
            >
              {s.label}
            </Button>
          ))}
        </div>
      </div>

      {rows.length > 0 ? (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[32rem] border-collapse text-left text-sm [&_td]:px-2.5 [&_th]:px-2.5 [&_th]:normal-case">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-xs font-semibold text-muted-foreground">
                <th className="py-2 text-left">Color</th>
                <th className="py-2 text-right">On hand</th>
                <th className="py-2 text-left">Status</th>
                <th className="py-2 text-right">Count</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <React.Fragment key={row.id}>
                  <tr className="border-b border-border last:border-0" data-inventory-row={row.id}>
                    <td className="py-2 text-left">
                      <span className="inline-flex flex-wrap items-center gap-2">
                        <ColorDot hex={row.hex} />
                        <span className="font-medium">{row.colorName}</span>
                        <span className="text-muted-foreground">{row.materialName}</span>
                        {row.badge ? (
                          <span className="rounded-full border border-border px-1.5 py-0.5 text-[10px] font-semibold uppercase text-muted-foreground">
                            {row.badge}
                          </span>
                        ) : null}
                      </span>
                    </td>
                    <td className="py-2 text-right tabular-nums">{row.weightLabel}</td>
                    <td className="py-2 text-left">
                      <TonePill tone={row.tone}>{row.status}</TonePill>
                    </td>
                    <td className="py-2 text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-expanded={adjustId === row.id}
                        aria-label={`Adjust ${row.colorName} ${row.materialName}`}
                        onClick={() => setAdjustId(adjustId === row.id ? "" : row.id)}
                      >
                        Adjust
                      </Button>
                    </td>
                  </tr>
                  {adjustId === row.id ? (
                    <AdjustRow row={row} onClose={() => setAdjustId("")} />
                  ) : null}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          className={cn("rounded-xl border border-dashed border-border px-4 py-10 text-center")}
          data-inventory-empty={view.empty?.kind ?? "untracked"}
        >
          {view.empty?.kind === "no-match" ? (
            <>
              <div className="text-base font-semibold">No colors match</div>
              <p className="mt-1 text-sm text-muted-foreground">
                Try a different name or status, or clear the search.
              </p>
            </>
          ) : (
            <>
              <div className="text-base font-semibold">Nothing counted yet</div>
              <p className="mt-1 text-sm text-muted-foreground">
                Receive a spool to start tracking a color. Colors you have not received
                are not listed.
              </p>
            </>
          )}
        </div>
      )}

      <ReceiveSheet open={receiveOpen} spools={spools} onOpenChange={setReceiveOpen} />
    </div>
  );
}

/** Inventory Stock: snapshot and writes come from the shop bridge. */
export function InventoryPanel() {
  const host = useInventoryHost();
  const snap = useInventorySnapshot();
  if (!host || !snap || snap.view !== "overview" || !snap.overview) return null;
  return createPortal(<OverviewBody view={snap.overview} />, host);
}
