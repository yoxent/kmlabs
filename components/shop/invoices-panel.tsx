"use client";

import * as React from "react";

import { getKmlabsShop } from "@/components/shop/kmlabs-shop";
import { contactGrouped } from "@/lib/contact-digits.mjs";
import { invoiceIssueNote } from "@/lib/shop-model.mjs";
import { RowActionsMenu, type RowActionItem } from "@/components/shop/row-actions-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "cn";

/* One issued bill, as the blob froze it. Amounts arrive already formatted in the
   shop's peso wording, so this panel never re-implements the money helper. */
type InvoiceLine = { title: string; qty: number; amountLabel: string };

type InvoiceRow = {
  id: string;
  number: string;
  /** The quote it bills, so a note can find the bill a race adopted. */
  quoteId: string;
  quoteNumber: string;
  buyer: string;
  contact: string;
  address: string;
  deliveryMode: string;
  issuedLabel: string;
  lines: InvoiceLine[];
  specials: { note: string; amountLabel: string }[];
  fees: { label: string; amountLabel: string }[];
  goodsLabel: string;
  /** The total in cents, so a comparison never depends on the peso wording. */
  totalCents: number;
  totalLabel: string;
  paidLabel: string;
  /** Chosen by the blob from the cents, so the panel never compares a money label. */
  hasPaid: boolean;
  balanceLabel: string;
  /** Cancelled. The record stays; the quote can be billed again. */
  voided: boolean;
  voidedAtLabel: string;
  /** The shop's optional word on why it was voided; "" when none was typed. */
  voidReason: string;
};

/* The void's offer: the quote the cancelled bill freed, and the bill's number and
   total, in cents and in words. The cents decide whether to ask; the words are
   only there to say the figure. */
type ReplaceOffer = { quoteId: string; number: string; totalCents: number; totalLabel: string };

type InvoicesSnapshot = {
  search: string;
  rows: InvoiceRow[];
  /** Saved quotes that are not billed yet: what Issue invoice can pick. */
  candidates: { id: string; label: string; totalCents: number }[];
};

function useInvoicesSnapshot(): InvoicesSnapshot | null {
  const [snap, setSnap] = React.useState<InvoicesSnapshot | null>(null);

  React.useEffect(() => {
    let unsub: (() => void) | undefined;
    let timer: number | undefined;
    let delay = 50;
    const attach = () => {
      const shop = getKmlabsShop();
      if (!shop?.subscribeView) return false;
      const initial = shop.getView("invoices");
      if (initial) setSnap(initial as InvoicesSnapshot);
      unsub = shop.subscribeView("invoices", (next) => {
        setSnap(next as InvoicesSnapshot | null);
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

function escapeHtml(text: string) {
  return String(text == null ? "" : text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/* The bill prints from the snapshot, in its own window, so the shop chrome and
   the theme cannot repaint a document the buyer already holds. */
function invoiceHtml(row: InvoiceRow) {
  const lines = row.lines
    .map(
      (l) =>
        `<tr><td>${escapeHtml(l.title)}</td><td class="num">${l.qty}</td><td class="num">${escapeHtml(
          l.amountLabel,
        )}</td></tr>`,
    )
    .join("");
  const specials = row.specials.length
    ? `<h3>Special requests</h3><table><tbody>${row.specials
        .map(
          (s) =>
            `<tr><td>${escapeHtml(s.note)}</td><td class="num">${escapeHtml(s.amountLabel)}</td></tr>`,
        )
        .join("")}</tbody></table>`
    : "";
  const fees = row.fees.length
    ? `<h3>Miscellaneous</h3><table><tbody>${row.fees
        .map(
          (f) =>
            `<tr><td>${escapeHtml(f.label)}</td><td class="num">${escapeHtml(f.amountLabel)}</td></tr>`,
        )
        .join("")}</tbody></table>`
    : "";
  /* The printed bill carries the same mark as the screen: `VOID` and the day it
     was voided, under the invoice number. A printout must not pass as a live bill,
     and the day is the one fact the shop needs beside the number. */
  const voidLine = row.voided
    ? `<p class="void">VOID${row.voidedAtLabel ? " · " + escapeHtml(row.voidedAtLabel) : ""}${
        row.voidReason ? " · " + escapeHtml(row.voidReason) : ""
      }</p>`
    : "";
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(
    row.number,
  )}</title><style>
  body{font-family:Inter,system-ui,sans-serif;margin:32px;color:#1b1b1b}
  h1{font-size:20px;margin:0 0 4px}
  h3{font-size:12px;text-transform:uppercase;letter-spacing:.08em;margin:20px 0 6px;color:#666}
  p{margin:2px 0;font-size:12px}
  .head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:1px solid #ddd;padding-bottom:12px}
  .meta{text-align:right;font-size:12px}
  table{width:100%;border-collapse:collapse;margin-top:8px;font-size:12px}
  th,td{text-align:left;padding:6px 4px;border-bottom:1px solid #eee}
  .num{text-align:right;white-space:nowrap}
  .totals{margin-top:16px;margin-left:auto;width:260px;font-size:12px}
  .totals div{display:flex;justify-content:space-between;padding:4px 0}
  .totals .grand{border-top:1px solid #999;font-weight:600}
  .void{color:#b00020;letter-spacing:.2em;font-weight:600;margin-top:4px}
  </style></head><body>
  <div class="head">
    <div>
      <h1>KMLabs</h1>
      <p>Invoice ${escapeHtml(row.number)}</p>
      ${voidLine}
      <p>For quote ${escapeHtml(row.quoteNumber || "—")}</p>
    </div>
    <div class="meta">
      <p>Issued ${escapeHtml(row.issuedLabel || "—")}</p>
      <p>${escapeHtml(row.buyer)}</p>
      ${row.contact ? `<p>${escapeHtml(contactGrouped(row.contact))}</p>` : ""}
      ${row.address ? `<p>${escapeHtml(row.address)}</p>` : ""}
      ${row.deliveryMode ? `<p>${escapeHtml(row.deliveryMode)}</p>` : ""}
    </div>
  </div>
  <table><thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Amount</th></tr></thead><tbody>${lines}</tbody></table>
  ${specials}
  ${fees}
  <div class="totals">
    <div><span>Goods</span><span>${escapeHtml(row.goodsLabel)}</span></div>
    <div class="grand"><span>Total</span><span>${escapeHtml(row.totalLabel)}</span></div>
    <div><span>Paid</span><span>${escapeHtml(row.paidLabel)}</span></div>
    <div><span>Balance</span><span>${escapeHtml(row.balanceLabel)}</span></div>
  </div>
  </body></html>`;
}

/* Printing writes the bill into a window of its own, because the shop chrome and
   the theme must not repaint a document the buyer holds. A popup blocker can refuse
   that window, and `window.open` then returns null (or throws): silence would look
   like a dead button, so the caller is told and says so on the panel.

   A window that opens but is never painted cannot be told apart from one the shop
   closed before printing; that case stays undetectable from here. */
function printInvoice(row: InvoiceRow): { ok: true } | { ok: false; message: string } {
  let win: Window | null = null;
  try {
    win = window.open("", "_blank");
  } catch {
    win = null;
  }
  if (!win) {
    return {
      ok: false,
      message:
        "The browser blocked the print window. Allow pop-ups for this site, then press Print again.",
    };
  }
  try {
    win.document.write(invoiceHtml(row));
    win.document.close();
    win.focus();
    win.print();
  } catch {
    /* The window exists but its document is closed to this page. */
    try {
      win.close();
    } catch {
      /* nothing left to close */
    }
    return {
      ok: false,
      message: "The browser closed the print window before the bill could be written. Try Print again.",
    };
  }
  return { ok: true };
}

function InvoiceDocument({ row }: { row: InvoiceRow }) {
  return (
    <div
      className="min-w-0 rounded-md border border-border bg-card p-4 text-[13px]"
      data-invoice-doc={row.id}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
        <div className="min-w-0">
          <div className="text-[11px] uppercase tracking-[0.08em] text-muted-foreground">Invoice</div>
          <div className="text-lg font-semibold" data-invoice-number>
            {row.number}
          </div>
          {row.voided ? (
            <div
              className="text-xs font-semibold tracking-[0.2em] text-destructive"
              title="This bill was cancelled. The quote can be billed again."
              data-invoice-void
            >
              VOID
              {row.voidedAtLabel ? ` · ${row.voidedAtLabel}` : ""}
              {row.voidReason ? ` · ${row.voidReason}` : ""}
            </div>
          ) : null}
          <div className="text-xs text-muted-foreground">
            For quote {row.quoteNumber || "—"}
          </div>
        </div>
        <div className="text-right text-xs">
          <div>Issued {row.issuedLabel || "—"}</div>
          <div className="font-medium" data-invoice-buyer>
            {row.buyer}
          </div>
          {row.contact ? <div className="text-muted-foreground">{contactGrouped(row.contact)}</div> : null}
          {row.address ? <div className="text-muted-foreground">{row.address}</div> : null}
          {row.deliveryMode ? <div className="text-muted-foreground">{row.deliveryMode}</div> : null}
        </div>
      </div>

      <table className="mt-3 w-full">
        <thead>
          <tr className="text-[11px] uppercase tracking-[0.06em] text-muted-foreground">
            <th className="text-left font-medium">Item</th>
            <th className="text-right font-medium">Qty</th>
            <th className="text-right font-medium">Amount</th>
          </tr>
        </thead>
        <tbody>
          {row.lines.map((l, i) => (
            <tr key={`${l.title}-${i}`} className="border-b border-border/60">
              <td className="py-1.5">{l.title}</td>
              <td className="py-1.5 text-right tabular-nums">{l.qty}</td>
              <td className="py-1.5 text-right tabular-nums">{l.amountLabel}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {row.specials.length ? (
        <>
          <div className="mt-3 text-[11px] uppercase tracking-[0.06em] text-muted-foreground">
            Special requests
          </div>
          {row.specials.map((s, i) => (
            <div key={`${s.note}-${i}`} className="flex justify-between gap-3 py-1">
              <span className="min-w-0">{s.note}</span>
              <span className="tabular-nums">{s.amountLabel}</span>
            </div>
          ))}
        </>
      ) : null}

      {row.fees.length ? (
        <>
          <div className="mt-3 text-[11px] uppercase tracking-[0.06em] text-muted-foreground">
            Miscellaneous
          </div>
          {row.fees.map((f, i) => (
            <div key={`${f.label}-${i}`} className="flex justify-between gap-3 py-1">
              <span className="min-w-0">{f.label}</span>
              <span className="tabular-nums">{f.amountLabel}</span>
            </div>
          ))}
        </>
      ) : null}

      <div className="mt-4 ml-auto w-64">
        <div className="flex justify-between py-0.5">
          <span className="text-muted-foreground">Goods</span>
          <span className="tabular-nums">{row.goodsLabel}</span>
        </div>
        <div className="flex justify-between border-t border-border py-1 font-semibold">
          <span>Total</span>
          <span className="tabular-nums" data-invoice-total>
            {row.totalLabel}
          </span>
        </div>
        <div className="flex justify-between py-0.5">
          <span className="text-muted-foreground">Paid</span>
          <span className="tabular-nums">{row.paidLabel}</span>
        </div>
        <div className="flex justify-between py-0.5">
          <span className="text-muted-foreground">Balance</span>
          <span className="tabular-nums">{row.balanceLabel}</span>
        </div>
      </div>
    </div>
  );
}

export function InvoicesPanel() {
  const snap = useInvoicesSnapshot();
  const [openId, setOpenId] = React.useState("");
  const [pick, setPick] = React.useState("");
  /* What the last Issue press did. `id` is the bill this page minted and
     `quoteId` the quote it billed, so the note can be tied to a row that exists:
     a save the server refuses is rolled back and the row goes. A bill another
     device issued first replaces this page's, and the same two fields let the
     note name the bill that landed. */
  const [notice, setNotice] = React.useState<
    {
      kind: "ok" | "bad";
      text: string;
      number?: string;
      id?: string;
      quoteId?: string;
      replace?: ReplaceOffer;
    } | null
  >(null);
  const [printNote, setPrintNote] = React.useState("");

  const rows = snap?.rows || [];
  const candidates = snap?.candidates || [];
  const open = rows.find((row) => row.id === openId) || null;
  /* Another device billing the picked quote drops it from the candidate list. The
     select then paints its placeholder while `pick` still held the gone id, so the
     button stayed live and the press failed on click. A pick the picker does not
     offer is not a pick: it is revalidated here, and cleared below. */
  const offeredPick = candidates.some((candidate) => candidate.id === pick) ? pick : "";

  React.useEffect(() => {
    if (!pick) return;
    const list = snap?.candidates || [];
    if (list.some((candidate) => candidate.id === pick)) return;
    setPick("");
  }, [pick, snap]);
  /* The book settles after the press: another device may have billed the quote
     first, so this page adopted that bill. The rule lives in the model, where it
     is pinned, and the note quotes whatever bill the list really holds. */
  const shownNotice = React.useMemo(
    () =>
      invoiceIssueNote(notice, rows) as { kind: "ok" | "bad"; text: string; number: string } | null,
    [notice, rows],
  );
  /* Bound once: a property read inside a click handler loses the render's check. */
  const replaceOffer = shownNotice ? notice?.replace : undefined;

  /* One place writes and words the note, so the picker and the void's offer
     cannot say different things about the same write. */
  const issueQuote = (quoteId: string) => {
    const shop = getKmlabsShop();
    if (!shop?.invoices) return;
    const result = shop.invoices.issue(quoteId);
    setNotice(
      result.ok
        ? { kind: "ok", text: "", number: result.number, id: result.id, quoteId }
        : { kind: "bad", text: result.message },
    );
    if (result.ok) setPick("");
  };

  const issue = () => {
    if (offeredPick) issueQuote(offeredPick);
  };

  /* The void's note offers the replacement, so the shop does not pick the quote
     again. A total that moved is asked about with both figures, in the shared
     dialog; the same total costs one press. A quote the picker no longer offers
     goes to the bridge, which says why. */
  const issueReplacement = (offer: ReplaceOffer, trigger: HTMLElement) => {
    const issueIt = () => issueQuote(offer.quoteId);
    const candidate = candidates.find((c) => c.id === offer.quoteId);
    /* Cents, so a change to the money wording cannot hide the question. */
    if (!candidate || candidate.totalCents === offer.totalCents) {
      issueIt();
      return;
    }
    const nowLabel = candidate.label.slice(candidate.label.lastIndexOf(" · ") + 3);
    getKmlabsShop()?.openConfirm?.({
      title: "Issue the replacement?",
      body:
        `The quote for <strong>${escapeHtml(offer.number)}</strong> now totals `
        + `<strong>${escapeHtml(nowLabel)}</strong>, not <strong>${escapeHtml(offer.totalLabel)}</strong>. `
        + "Issue the next bill for the quote as it is now?",
      confirmLabel: "Issue replacement",
      trigger,
      onConfirm: issueIt,
    });
  };

  /* The note belongs to the bill on screen, so opening another one clears it. */
  const pressPrint = (row: InvoiceRow) => {
    const result = printInvoice(row);
    setPrintNote(result.ok ? "" : result.message);
  };

  /* Voiding asks first, in the one dialog the whole shop uses. The question names
     the bill, the buyer and any money already paid against it: the money lives on
     the quote, so a void moves no cash, and nobody should cancel a paid bill by
     accident. */
  const voidBill = (row: InvoiceRow, trigger: HTMLElement) => {
    const shop = getKmlabsShop();
    if (!shop?.invoices?.void) return;
    /* The model trims the reason and caps its length, so the press passes what
       the field holds, empty or not. */
    const done = (reason?: string) => {
      const result = shop.invoices.void(row.id, reason);
      if (!result.ok) {
        setNotice({ kind: "bad", text: result.message });
        return;
      }
      setPrintNote("");
      /* A bill with no quote behind it has nothing to replace, so no offer. */
      const replace = result.quoteId
        ? {
            quoteId: result.quoteId,
            number: row.number,
            totalCents: row.totalCents,
            totalLabel: row.totalLabel,
          }
        : undefined;
      setNotice({ kind: "ok", text: `Invoice ${row.number} voided.`, number: row.number, replace });
    };
    const paid = row.hasPaid ? ` ${row.paidLabel} was paid against it.` : "";
    /* The reason rides in the dialog's own text field: one question, one press.
       It is free text, so an empty one is a void with no reason, not a refusal.
       Without the dialog there is no question, and a bill is never voided
       without one. */
    shop.openConfirm?.({
      title: "Void this bill?",
      body:
        `Void <strong>${escapeHtml(row.number)}</strong> for <strong>${escapeHtml(row.buyer)}</strong>?`
        + paid
        + " It stays on record and cannot be un-voided. Issue a new bill for the quote to replace it.",
      confirmLabel: "Void bill",
      trigger,
      inputValue: "",
      inputLabel: "Reason (optional)",
      inputPlaceholder: "Buyer cancelled, pricing mistake…",
      onConfirm: done,
    });
  };

  return (
    <div className="flex min-w-0 flex-col gap-4" data-invoices-panel>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">Invoices</h2>
          <p className="text-sm text-muted-foreground">
            Every bill the shop has issued. A bill is fixed when it is issued, so a later edit to
            its quote does not change it.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="search"
            className="h-8 w-56 rounded-md"
            placeholder="Search number, buyer, or quote"
            aria-label="Search invoices"
            value={snap?.search || ""}
            onChange={(event) => getKmlabsShop()?.invoices?.setSearch(event.target.value)}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-card p-3">
        <span className="text-sm text-muted-foreground">Issue invoice for</span>
        <select
          className="h-8 min-w-64 rounded-md border border-border bg-background px-2 text-sm"
          aria-label="Saved quote to invoice"
          value={offeredPick}
          onChange={(event) => setPick(event.target.value)}
        >
          <option value="">Pick a saved quote</option>
          {candidates.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <Button size="sm" className="h-8" disabled={!offeredPick} onClick={issue}>
          Issue invoice
        </Button>
        {shownNotice ? (
          <span
            role="status"
            aria-live="polite"
            data-issue-note={shownNotice.kind}
            className={cn(
              "rounded-md border px-2 py-1 text-sm",
              shownNotice.kind === "ok"
                ? "border-border bg-muted/40 font-medium"
                : "border-border text-muted-foreground",
            )}
          >
            {shownNotice.text}
            {replaceOffer ? (
              <Button
                size="sm"
                variant="outline"
                className="ml-2 h-7"
                data-issue-replacement={replaceOffer.quoteId}
                onClick={(event) => issueReplacement(replaceOffer, event.currentTarget)}
              >
                Issue replacement
              </Button>
            ) : null}
          </span>
        ) : null}
      </div>

      {rows.length === 0 ? (
        <div className="rounded-md border border-dashed border-border p-6 text-center">
          <div className="text-sm font-medium">No invoices yet</div>
          <div className="text-xs text-muted-foreground">
            Save a quote, then pick it above to issue its bill.
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-[11px] uppercase tracking-[0.06em] text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Invoice</th>
                <th className="px-3 py-2 text-left font-medium">Issued</th>
                <th className="px-3 py-2 text-left font-medium">Buyer</th>
                <th className="px-3 py-2 text-left font-medium">Quote</th>
                <th className="px-3 py-2 text-right font-medium">Total</th>
                <th className="px-3 py-2 text-right font-medium">Balance</th>
                <th className="px-3 py-2 text-right font-medium">
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                /* Void is rare and permanent, so it sits behind the shared row
                   menu; Open stays the row's own button. */
                const actions: RowActionItem[] = row.voided
                  ? []
                  : [
                      {
                        key: "void",
                        label: "Void",
                        destructive: true,
                        title: "Cancel this bill. The record stays; the quote can be billed again.",
                        attrs: { "data-void-invoice": row.id },
                        onSelect: (trigger) => voidBill(row, trigger),
                      },
                    ];
                return (
                  <tr
                    key={row.id}
                    className={cn("border-t border-border/60", row.voided && "text-muted-foreground")}
                  >
                    <td className="px-3 py-2 font-medium" data-void-badge={row.voided ? row.number : undefined}>
                      <span className={row.voided ? "line-through" : undefined}>{row.number}</span>
                      {row.voided ? (
                        <span className="ml-2 rounded border border-border px-1 text-[10px] uppercase tracking-wide">
                          Void
                        </span>
                      ) : null}
                      {row.voided && row.voidReason ? (
                        <div
                          className="mt-0.5 text-[11px] font-normal text-muted-foreground"
                          data-void-reason={row.voidReason}
                        >
                          {row.voidReason}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2">{row.issuedLabel || "—"}</td>
                    <td className="px-3 py-2">{row.buyer}</td>
                    <td className="px-3 py-2 text-muted-foreground">{row.quoteNumber || "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{row.totalLabel}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {row.voided ? `Void${row.voidedAtLabel ? ` ${row.voidedAtLabel}` : ""}` : row.balanceLabel}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <span className="inline-flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7"
                          onClick={() => {
                            const next = row.id === openId ? "" : row.id;
                            setOpenId(next);
                            setPrintNote("");
                          }}
                        >
                          {row.id === openId ? "Close" : "Open"}
                        </Button>
                        {actions.length ? (
                          <RowActionsMenu
                            ariaLabel={`More actions for ${row.number}`}
                            items={actions}
                            menuAttr={{ name: "data-invoice-menu", value: row.id }}
                          />
                        ) : (
                          /* A voided row has no action, but the kebab's slot
                             stays: without it its Open button slid right and
                             no longer lined up with the rows above. */
                          <span aria-hidden="true" className="size-8" />
                        )}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {open ? (
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm text-muted-foreground">
              Read-only. The bill is fixed at issue.
            </div>
            <div className="flex items-center gap-2">
              {printNote ? (
                <span className="text-xs text-muted-foreground" role="status">
                  {printNote}
                </span>
              ) : null}
              <Button size="sm" variant="outline" className="h-8" onClick={() => pressPrint(open)}>
                Print
              </Button>
            </div>
          </div>
          <InvoiceDocument row={open} />
        </div>
      ) : null}
    </div>
  );
}
