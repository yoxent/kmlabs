"use client";

import * as React from "react";
import { createPortal } from "react-dom";

import { getKmlabsShop } from "@/components/shop/kmlabs-shop";
import { Button } from "@/components/ui/button";
import { contactDigits } from "@/lib/contact-digits.mjs";
import { filterCustomerPicks } from "@/lib/customer-search.mjs";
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
  /** Every color of this material is out of stock, so there is nothing to pick.
   *  Optional: a snapshot built by an older blob does not carry it. */
  noneInStock?: boolean;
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

type ColorSummaryChip = {
  dots: string[];
  text: string;
  qty: number;
};

type LineColorsAlloc = {
  className: string;
  role: string;
  text: string;
};

type LineColors = {
  open: boolean;
  grouped: boolean;
  summary: string;
  summaryChips?: ColorSummaryChip[];
  empty: string;
  parts: { key: string; label: string; materialId: string }[];
  ways: ColorWay[];
  addLabel: string;
  /** Short / exact / over line under several color sets (matches vanilla `.colorway-alloc`). */
  alloc?: LineColorsAlloc | null;
};

/** Prefer snap chips; else rebuild from ways so a stale blob never shows "N of N set". */
function colorHeadChips(colors: LineColors | undefined): ColorSummaryChip[] {
  if (!colors) return [];
  if (colors.summaryChips && colors.summaryChips.length) return colors.summaryChips;
  const ways = Array.isArray(colors.ways) ? colors.ways : [];
  if (!ways.length) return [];
  const multi = colors.grouped && ways.length > 1;
  const list = multi ? ways.filter((w) => w.qty > 0) : ways.slice(0, 1);
  return list
    .map((way) => {
      const dots = way.picks.map((p) => p.swatch || "");
      const names = way.picks
        .filter((p) => p.swatch)
        .map((p) => (way.picks.length > 1 ? p.partLabel + " " + p.name : p.name));
      if (!names.length) return null;
      return {
        dots,
        text: names.join(" · "),
        qty: multi ? way.qty : way.qty,
      } as ColorSummaryChip;
    })
    .filter((c): c is ColorSummaryChip => !!c);
}

/** Same chips the open Colors head shows, so a collapsed line reads the panel. */
function ColorSummaryView({ colors }: { colors: LineColors | undefined }) {
  const chips = colorHeadChips(colors);
  if (chips.length) {
    return (
      <span className="color-summary">
        {chips.map((chip, i) => (
          <span key={chip.text + ":" + chip.qty + ":" + i} className="colorway-chip">
            <span className="colorway-dots" aria-hidden="true">
              {chip.dots.map((hex, di) => (
                <i
                  key={di}
                  className={hex ? undefined : "is-empty"}
                  style={hex ? { background: hex } : undefined}
                />
              ))}
            </span>
            <span className="colorway-text">{chip.text}</span>
            <span className="colorway-x">×{chip.qty}</span>
          </span>
        ))}
      </span>
    );
  }
  const fallback = colors?.summary || "No colors";
  const staleCount = /^\d+\s+of\s+\d+\s+set$/.test(fallback);
  return <span className="color-none">{staleCount ? "No colors" : fallback}</span>;
}

type LinePrintRow = {
  partId: string;
  partName: string;
  text: string;
  presetId: string;
  /* Custom words are charged: the fee is stored on the row, and a row stored
     without one shows the model's default. Absent on a snapshot from an older
     blob, where every part read as preset-or-unnamed. */
  isCustom?: boolean;
  customFee?: number | null;
};

type LinePrint = {
  open: boolean;
  summary: string;
  presets: { id: string; text: string }[];
  customFeeDefault?: number;
  rows: LinePrintRow[];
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
  discount: number | "";
  lineTotalLabel: string;
  productionLabel: string;
  notes: string;
  colors?: LineColors;
  print?: LinePrint | null;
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
  /** Unsaved draft mark for the toolbar — label text stays Save/Update. */
  draftDirty?: boolean;
  numberLabel: string;
  /** The INV number this saved quote was billed as; "" before one is issued. */
  invoiceNumber: string;
  date: string;
  deliveryDate: string;
  isTest: boolean;
  completedLocked: boolean;
  /* A closed order open for an eddyb edit: the lock is off, so the panel says so. */
  closedOrderAdmin?: boolean;
  /** Always false since 2026-12-13; kept because the blob still sends the key. */
  frozen: boolean;
  buyer: string;
  /** Numbers saved for the buyer the card names, or every saved one while it names none. */
  contactSuggestions: string[];
  /** The directory row this quote is filed under: an id, `name:<buyer>`, or "". */
  customerPick: string;
  /** The customer list the Buyer card picks from — nothing here can be typed. */
  customerPicks: {
    key: string;
    name: string;
    isName: boolean;
    contact?: string;
    address?: string;
    socials?: { platform: string; handle: string }[];
  }[];
  deliveryMode: string;
  deliveryModes: string[];
  contact: string;
  address: string;
  socials: Social[];
  socialPlatforms: string[];
  socialsComplete: boolean;
  notes: string;
  packing: string;
  rushFee: string;
  shipping: string;
  /** What this draft would take off a tracked colour, worded; "" when nothing is at risk. */
  stockWarn: string;
  /** "Start by … to make …" after the first save; "" when the scheduler has no day. */
  startBy: string;
  feeSummary: string;
  specialSummary: string;
  specials: Special[];
  downPaymentDue: string;
  /** Remaining balance after the rows, e.g. "₱1,712.00". */
  paymentBalanceLabel: string;
  /** False while the last row is blank or the rows already cover the total. */
  canAddPayment: boolean;
  /** What still needs work on this draft, worded by `quoteIssues`; empty when none. */
  issues: string[];
  /** Worded confirmation for one typed amount, or null when nothing is asked. */
  paymentCheck: (amount: string, hadValue?: boolean) => {
    title: string;
    body: string;
    confirmLabel: string;
    cancelLabel: string;
    canRevert: boolean;
  } | null;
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
  /** Folded Fulfillment line: the milestones that left Pending, "" when none. */
  fulfillmentSummary: string;
  folds: {
    quote: boolean;
    buyer: boolean;
    client: boolean;
    special: boolean;
    fee: boolean;
    fulfillment?: boolean;
  };
  lines: LineSnap[];
  lineCountLabel: string;
  /** Sub-line beside the "Notes for the buyer" title (vanilla `.card-h .sub`). */
  notesSubLabel: string;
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

export const fieldClass =
  "h-8 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-sm";
/** Money inputs sit in `.ctl.money` — left padding leaves room for the ₱. */
const moneyFieldClass =
  "h-8 w-full min-w-0 rounded-md border border-input bg-transparent text-sm pl-[22px] pr-2.5";
/** Compact controls inside `.ctl.disc` / icon slots — do not stretch full row. */
const compactFieldClass =
  "h-8 min-w-0 rounded-md border border-input bg-transparent px-2 text-sm";
const shopThTd =
  "[&_th]:px-2 [&_td]:px-2 [&_th]:py-1.5 [&_td]:py-1.5 [&_th]:text-sm [&_td]:text-sm";
/** Card heads match the shop's `.card-h h2` face: `--text-sm`, 650, uppercase,
 *  muted, slightly tracked. The peel builds its own header row instead of
 *  using `.card-h`, so the token pair is applied here rather than duplicated. */
/** Tooltip on a color button whose material has no color left in stock. */
const NONE_IN_STOCK_HINT =
  "Every color for this material is marked out of stock in Materials, so there is nothing to pick. Saving is not blocked.";
export const cardHeadClass =
  "m-0 text-sm font-[650] tracking-[.02em] uppercase text-muted-foreground";
/** Field label, one size everywhere. `.field label` sets `--text-sm` at weight
 *  500; pass this instead of mixing label sizes per card. Dense panels that
 *  deliberately go smaller (quote lines, product extras) are handled by the
 *  utilities-layer overrides in `styles/shadcn.css`, not here. */
export const fieldLabelClass = "mb-1 block text-sm font-medium text-muted-foreground";

function MoneyField({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("ctl money", className)}>
      <span className="pre">₱</span>
      {children}
    </div>
  );
}

/* Local draft while focused so clear-and-retype works: the writer refuses an
   empty fee, and a controlled value bound only to the stored number snapped
   back on every delete. Commit a figure above zero as you type so the invoice
   moves with the box. Zero is allowed (owner, 2026-12-14: ₱15 is the default,
   not a minimum) and is committed on blur — live-committing "0" on the way to
   "30" would still drop the charge mid-type. Blur with an empty box restores
   the stored figure.

   A box shows `feeFieldText(fee)`, which is "" for a stored 0: a literal "0" in
   the field meant typing 15 produced "015" (owner, 2026-12-13). A row with no
   figure at all still shows the default, so a new custom row is charged without
   the shop typing anything. */
function feeAboveZero(raw: string): boolean {
  return raw.trim() !== "" && Number.isFinite(Number(raw)) && Number(raw) > 0;
}
function feeNonNegative(raw: string): boolean {
  return raw.trim() !== "" && Number.isFinite(Number(raw)) && Number(raw) >= 0;
}
/* Empty box while the figure is zero, so typing "15" into a stored 0 does not
   produce "015" (`AGENTS.md`: "Fee boxes: empty while ₱0"). Local to this panel,
   the way `lib/view-quotation.mjs` keeps its own copy: `display-format.mjs` is a
   closed list of formatters and is not the home for a box rule. */
function feeFieldText(value: number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const n = Number(value);
  if (!Number.isFinite(n) || n === 0) return "";
  return String(n);
}
function feeFieldValue(fee: number | null | undefined, fallback?: number): string {
  /* `??` would treat a deliberate 0 as absent; the two are different states. */
  return feeFieldText(fee == null ? (fallback ?? 15) : fee);
}
function PrintFeeField({
  id,
  ariaLabel,
  fee,
  defaultFee,
  disabled,
  onCommit,
}: {
  id: string;
  ariaLabel: string;
  fee?: number | null;
  defaultFee?: number;
  disabled?: boolean;
  onCommit: (raw: string) => void;
}) {
  const stored = feeFieldValue(fee, defaultFee);
  const [focused, setFocused] = React.useState(false);
  const [draft, setDraft] = React.useState(stored);
  React.useEffect(() => {
    if (!focused) setDraft(feeFieldValue(fee, defaultFee));
  }, [fee, defaultFee, focused]);
  return (
    <MoneyField>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        className={cn(moneyFieldClass, "line-print-fee")}
        value={focused ? draft : stored}
        disabled={disabled}
        aria-label={ariaLabel}
        onFocus={() => {
          setFocused(true);
          setDraft(stored);
        }}
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          if (feeAboveZero(raw)) onCommit(raw);
        }}
        onBlur={() => {
          setFocused(false);
          if (feeNonNegative(draft)) onCommit(draft);
          else setDraft(feeFieldValue(fee, defaultFee));
        }}
      />
    </MoneyField>
  );
}

function ContactNumberField({
  value,
  suggestions,
  disabled,
  onChange,
}: {
  value: string;
  suggestions: string[];
  disabled?: boolean;
  onChange: (next: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const needle = value.trim().toLowerCase();
  const picks = suggestions
    .filter((n) => n && (!needle || n.toLowerCase().includes(needle) || needle.includes(n.toLowerCase())))
    .filter((n, i, all) => all.indexOf(n) === i)
    .slice(0, 8);
  const show = open && !disabled && picks.length > 0;
  return (
    <div className="relative">
      <input
        id="qContactReact"
        type="tel"
        className={fieldClass}
        value={value}
        disabled={disabled}
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={show}
        aria-controls={show ? "qContactSuggestionList" : undefined}
        onChange={(e) => {
          onChange(contactDigits(e.target.value));
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          /* Clicking a pick fires before blur settles; delay the close. */
          window.setTimeout(() => setOpen(false), 120);
        }}
        inputMode="numeric"
      />
      {show ? (
        <ul
          id="qContactSuggestionList"
          role="listbox"
          className="absolute left-0 right-0 top-full z-20 mt-1 max-h-40 overflow-auto rounded-md border border-border bg-popover p-1 text-sm shadow-md"
        >
          {picks.map((number) => (
            <li key={number} role="option">
              <button
                type="button"
                className="flex w-full rounded-sm px-2 py-1.5 text-left hover:bg-muted"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(contactDigits(number));
                  setOpen(false);
                }}
              >
                {number}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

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
      <label className={fieldLabelClass} htmlFor={statusId}>
        {label}
      </label>
      <div className="status-row">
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

/* The Buyer card's customer control: a search that filters the directory and a
   list that opens on focus or typing. Closed, the box shows the picked name;
   open, what is typed is only a filter — the quote's buyer is the row picked,
   so a name that is not a customer cannot be saved onto it. Creating one is the
   list's first row, Customers → Add Customer. */
function CustomerPicker({
  picks,
  current,
  currentLabel,
  disabled,
  onPick,
  onNewCustomer,
}: {
  picks: { key: string; name: string; isName: boolean }[];
  current: string;
  currentLabel: string;
  disabled: boolean;
  onPick: (key: string) => void;
  onNewCustomer: () => void;
}) {
  const [search, setSearch] = React.useState("");
  const [open, setOpen] = React.useState(false);
  /* The search reads what each row carries — name, key, number, address and
     handles — so a shop can find a customer here the way it finds one in the
     directory. The rule is the view layer's, pinned by a unit test. */
  const shown = filterCustomerPicks(picks, search);
  const pickedLabel =
    picks.find((p) => p.key === current)?.name || currentLabel || "";
  const choose = (key: string) => {
    onPick(key);
    setSearch("");
    setOpen(false);
  };

  return (
    <div className="buyer-name field relative">
      <label className={fieldLabelClass} htmlFor="qCustomerSearchReact">
        Customer *
      </label>
      <input
        id="qCustomerSearchReact"
        type="search"
        className={fieldClass}
        placeholder="Search customers"
        aria-label="Search customers"
        role="combobox"
        aria-expanded={open}
        aria-controls="qCustomerList"
        aria-autocomplete="list"
        value={open ? search : pickedLabel}
        disabled={disabled}
        onFocus={() => {
          setSearch("");
          setOpen(true);
        }}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          setSearch(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          /* A `type="search"` box clears itself on Escape and fires `input`;
             the change handler would read that as typing and reopen the list.
             Stopping the default is what makes Escape only close it. */
          e.preventDefault();
          setOpen(false);
        }}
      />
      {/* The rows are reachable while the input keeps focus: a press on them does
          not blur it first, so the click still lands. */}
      {open ? (
        <div
          className="absolute left-0 top-full z-30 mt-1 w-[19rem] max-w-[calc(100vw-2rem)] rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md"
          onMouseDown={(e) => e.preventDefault()}
        >
          <ul
            id="qCustomerList"
            role="listbox"
            aria-label="Customers"
            className="m-0 flex max-h-56 list-none flex-col gap-0.5 overflow-y-auto p-0"
          >
            <li role="none">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mb-1 w-full"
                data-new-customer
                onClick={() => {
                  setOpen(false);
                  onNewCustomer();
                }}
              >
                New Customer
              </Button>
            </li>
            {shown.map((pick) => (
              <li key={pick.key} role="none">
                <button
                  type="button"
                  role="option"
                  aria-selected={pick.key === current}
                  data-customer-pick={pick.key}
                  disabled={disabled}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-sm",
                    pick.key === current ? "bg-muted font-medium" : "hover:bg-muted",
                  )}
                  onClick={() => choose(pick.key)}
                >
                  <span>{pick.name}</span>
                  {pick.isName ? <span className="text-xs text-muted-foreground">by name</span> : null}
                </button>
              </li>
            ))}
          </ul>
          {shown.length ? null : (
            <p className="m-0 px-2 py-1 text-xs text-muted-foreground">No customer matches that search.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}

/* A field holding an older value than the customer has now. The line names what
   is stale and offers the newer one; the card changes only when the button is
   pressed, and nothing is stored until the quote is saved. */
function CustomerHint({
  field,
  label,
  noun,
  current,
  onTake,
}: {
  field: "contact" | "address";
  label: string;
  noun: "number" | "address";
  current: string;
  onTake: (value: string) => void;
}) {
  if (!current) return null;
  return (
    <div
      className="mt-1 flex flex-wrap items-center gap-1 text-xs text-muted-foreground"
      data-customer-hint={field}
    >
      <span>{label}</span>
      <Button
        type="button"
        variant="link"
        size="xs"
        className="h-auto px-0 text-xs"
        title={`The customer's current ${noun}: ${current}`}
        aria-label={`Update the ${noun} to the customer's current one`}
        onClick={() => onTake(current)}
      >
        Update to latest
      </Button>
    </div>
  );
}

/** Presentational Quotation editor; preview paper + canvas stay blob-owned. */
export function QuotationPanel() {
  const editorHost = useHost("quotationReactHost");
  const toolbarHost = useHost("quotationToolbarHost");
  const settingsHost = useHost("quotationPreviewSettingsHost");
  const paperActionsHost = useHost("quotationPaperActionsHost");
  const snap = useQuotationSnapshot();

  /* Vanilla .litem-head uses align-items:start + index padding for peeks; the
     React peel has no peek, so center the index / name / × as one row. */
  React.useEffect(() => {
    const id = "q-litem-head-align";
    let el = document.getElementById(id) as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement("style");
      el.id = id;
      document.head.appendChild(el);
    }
    /* Injected unlayered — still wins over the sheet in @layer components. */
    el.textContent =
      "#quotationReactHost .litem-head{align-items:center}" +
      "#quotationReactHost .litem-index{padding-top:0}";
    return () => {
      el?.remove();
    };
  }, []);

  /* The amount each row held before the current edit. Captured on focus because
     typing overwrites the stored figure — by blur there is nothing to go back to. */
  const committedRef = React.useRef<Record<string, { text: string; had: boolean }>>({});

  if (!snap || !editorHost) return null;
  /* Nothing is frozen since 2026-12-13, and the blob sends `frozen: false` and
     `completedLocked: false` for every record, so the guards below that test
     either one are inert. They are kept because the snapshot type still carries
     the keys; do not read them as a live rule. The reopen dialog went with the
     freeze: nothing is disabled, so nothing needs unlocking. */
  const frozen = !!snap.frozen;
  /* A closed order keeps the paper shut; its payment rows stay open, because a
     short ledger can only be settled there. `frozen` is always false now, so this
     reads true on every record — the money box is open on every status. */
  const moneyOpen = !frozen || !!snap.completedLocked;
  const q = getKmlabsShop()?.quotation;
  /* The blob builds this snapshot from its own copy of view-quotation.mjs, so an
     open tab can hand over one built before these keys existed. Paint an empty
     list rather than crash on a stale module. */
  const contactSuggestions = snap.contactSuggestions ?? [];
  const customerPicks = snap.customerPicks ?? [];
  const customerPick = snap.customerPick || "";
  /* What the picked customer has now, under a field that holds something else:
     an empty box is not an old value, and a closed order is locked, so neither
     gets a line. */
  const pickRow = customerPicks.find((p) => p.key === customerPick);
  const newerThan = (field: "contact" | "address") => {
    if (snap.completedLocked) return "";
    const held = String(snap[field] || "").trim();
    const now = String(pickRow?.[field] || "").trim();
    return held && now !== held ? now : "";
  };
  const contactHint = newerThan("contact");
  const addressHint = newerThan("address");

  const toolbar =
    toolbarHost ? (
      <div className="quote-actions" data-quotation-toolbar>
        <Button type="button" variant="outline" onClick={() => q?.newQuote()}>
          New quote
        </Button>
        {/* Marked, so a spec reads the button a person presses. The hidden
            vanilla toolbar keeps its own `#btnSaveQuote` with the same label. */}
        <Button
          type="button"
          data-quotation-save
          data-draft-dirty={snap.draftDirty ? "1" : undefined}
          title={snap.draftDirty ? "Unsaved changes" : undefined}
          onClick={() => q?.saveQuote()}
        >
          <span className="inline-flex items-center gap-1.5">
            {snap.saveLabel}
            {/* A dot, not words: the button's own title says "Unsaved changes",
                and a labelled dot would put that phrase inside the button's name. */}
            {snap.draftDirty ? (
              <span
                className="size-1.5 shrink-0 rounded-full bg-amber-500"
                aria-hidden="true"
              />
            ) : null}
          </span>
        </Button>
        <div className="rate-set-pick">
          <label htmlFor="qRateSetReact" className="rate-set-lab">
            Rate slot
          </label>
          <select
            id="qRateSetReact"
            aria-label="Which rate slot this order costs at"
            value={snap.rateSets.find((r) => r.selected)?.id || ""}
            disabled={snap.completedLocked}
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
    ) : null;

  /* The paper actions sit beside the paper they hand out, above #qPreview, not in
     the editor bar: they do not edit the quote. */
  const paperActions =
    paperActionsHost ? (
      <div className="preview-actions">
        <Button type="button" variant="outline" onClick={() => q?.previewImage()}>
          Preview image
        </Button>
        {/* Copy and Download wear the Save fill, because answering Yes freezes
            the paper: the same weight says the same consequence. Preview image
            stays quiet — it sends nothing and freezes nothing. */}
        <Button type="button" onClick={() => q?.copyImage()}>
          Copy image
        </Button>
        <Button type="button" onClick={() => q?.downloadPng()}>
          Download PNG
        </Button>
      </div>
    ) : null;

  const editor = (
    <div className={cn("mb-4 flex min-w-0 flex-col gap-3", shopThTd)} data-quotation-panel>
      <div className="qeditor stack flex flex-col gap-3">
        {/* The same sentences the Orders badge lists on hover, said on the screen
            where they can be fixed. One line each, so a long list stays readable. */}
        {snap.issues.length ? (
          <section
            className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-400"
            data-quote-issues
            aria-label="What still needs work on this quote"
          >
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {snap.issues.map((issue) => (
                <li key={issue} className="m-0">
                  {issue}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <section className={cn("card rounded-lg border border-border", snap.folds.quote ? "p-3" : "px-3 py-2")}>
          <div className={cn("flex items-center justify-between gap-2", snap.folds.quote && "mb-2")}>
            <h2 className={cardHeadClass}>Quote</h2>
            <Button type="button" variant="ghost" size="sm" onClick={() => q?.setFold("quote", !snap.folds.quote)}>
              {snap.folds.quote ? "Fold" : "Unfold"}
            </Button>
          </div>
          {snap.folds.quote ? (
            <div className="flex flex-col gap-3">
              <div className="grid gap-3 md:grid-cols-3">
                <div>
                  <label className={fieldLabelClass}>Quote no.</label>
                  <output className="ro-field block rounded-md border border-input px-2 py-1.5 text-sm" aria-live="polite">
                    {snap.numberLabel}
                  </output>
                  {snap.invoiceNumber ? (
                    <div
                      className="mt-1 text-xs text-muted-foreground"
                      title="This quote has been billed. The bill does not change when the quote does."
                      data-invoice-billed={snap.invoiceNumber}
                    >
                      Billed {snap.invoiceNumber}
                    </div>
                  ) : null}
                </div>
                <div>
                  <label className={fieldLabelClass} htmlFor="qDateReact">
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
                  <label className={fieldLabelClass} htmlFor="qDeliveryDateReact">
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
                <label className={fieldLabelClass} htmlFor="qSavedSearchReact">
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
              {/* Folded, the card still says where the order stands, and a
                  completed quote is marked so "done" reads without unfolding. */}
              <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-3">
                <div className="flex min-w-0 items-center gap-2">
                  <h3 className={cn(fieldLabelClass, "m-0")}>Fulfillment &amp; payments</h3>
                  {snap.completedLocked ? (
                    <span
                      data-quote-completed
                      className="rounded-full border border-border px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground"
                    >
                      Completed
                    </span>
                  ) : null}
                </div>
                <div className="flex min-w-0 items-center gap-2">
                  {!snap.folds.fulfillment && snap.fulfillmentSummary ? (
                    <span
                      data-fulfillment-summary
                      className="truncate text-xs text-muted-foreground"
                      title={snap.fulfillmentSummary}
                    >
                      {snap.fulfillmentSummary}
                    </span>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => q?.setFold("fulfillment", !snap.folds.fulfillment)}
                  >
                    {snap.folds.fulfillment ? "Hide" : "Show"}
                  </Button>
                </div>
              </div>
              {snap.folds.fulfillment ? (
              <>
              {/* One column: the quote editor is roughly 370px wide beside the
                  preview, and two columns left each status select ~50px — too
                  narrow for "Quote Sent" once the date took its 7.5rem track. */}
              <div className="grid gap-3">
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
              <div className="payment-ledger">
                <div className="field w-full max-w-[14rem]">
                  <label className={fieldLabelClass} htmlFor="qDownPaymentDueReact">
                    Down payment due
                  </label>
                  <MoneyField>
                    <input
                      id="qDownPaymentDueReact"
                      type="number"
                      min={0}
                      step="0.01"
                      className={cn(moneyFieldClass, "text-muted-foreground")}
                      value={snap.downPaymentDue}
                      readOnly
                      disabled={snap.completedLocked}
                      aria-readonly="true"
                      title="Half of the items (pesos)"
                    />
                  </MoneyField>
                </div>
                <div className="payment-rows">
                  {snap.payments.map((p) => (
                    <div key={p.id} className="flex items-end gap-2">
                      {/* Same tracks as `.status-row`, at the same width as the
                          status fields above, so amount and date line up. */}
                      <div className="status-row w-full min-w-0">
                        <MoneyField>
                          <input
                            type="number"
                            className={moneyFieldClass}
                            value={p.amountText}
                            disabled={!moneyOpen}
                            aria-label="Payment amount"
                            onFocus={(e) => {
                              /* Remember the committed figure before a keystroke
                                 reaches it: `setPayment` overwrites the stored
                                 amount as you type, so by blur the original is
                                 gone. */
                              committedRef.current[p.id] = {
                                text: e.target.value,
                                had: String(e.target.value).trim() !== "" && Number(e.target.value) > 0,
                              };
                              q?.setPaymentFocus(true);
                            }}
                            onBlur={(e) => {
                              const prior = committedRef.current[p.id] || { text: "", had: false };
                              const copy = snap.paymentCheck(e.target.value, prior.had);
                              /* Ask before the blur commit, so a revert restores the
                                 stored figure rather than rewriting a saved one. */
                              if (!copy) {
                                q?.setPaymentFocus(false);
                                return;
                              }
                              const bridge = getKmlabsShop() as
                                | { openConfirm?: (o: Record<string, unknown>) => void }
                                | undefined;
                              let keep = false;
                              bridge?.openConfirm?.({
                                title: copy.title,
                                body: copy.body,
                                confirmLabel: copy.confirmLabel,
                                cancelLabel: copy.cancelLabel,
                                hideCancel: copy.canRevert === false,
                                warn: false,
                                onConfirm: () => {
                                  keep = true;
                                  q?.setPaymentFocus(false);
                                },
                                onClose: () => {
                                  if (keep) return;
                                  /* Revert to the figure that was there before focus. */
                                  q?.setPayment(p.id, "amount", prior.text);
                                  q?.setPaymentFocus(false);
                                },
                              });
                            }}
                            onChange={(e) => q?.setPayment(p.id, "amount", e.target.value)}
                          />
                        </MoneyField>
                        <input
                          type="date"
                          className={fieldClass}
                          value={p.date}
                          disabled={!moneyOpen}
                          aria-label="Payment date"
                          onFocus={() => q?.setPaymentFocus(true)}
                          onBlur={() => q?.setPaymentFocus(false)}
                          onChange={(e) => q?.setPayment(p.id, "date", e.target.value)}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        className="h-8 w-8 shrink-0 px-0"
                        /* The box opens on a completed record so a short ledger can
                           be settled, and a row edit lands like any other field
                           since 2026-12-13: `mergeQuoteRecords` takes the write's
                           record and `mergeQuotePayments` keeps the list it is
                           sent, so the removal is not put back. */
                        disabled={!moneyOpen || snap.completedLocked}
                        aria-label="Remove payment"
                        onClick={() => q?.removePayment(p.id)}
                      >
                        ×
                      </Button>
                    </div>
                  ))}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="self-start w-auto"
                  disabled={!snap.canAddPayment}
                  onClick={() => q?.addPayment()}
                >
                  Add payment
                </Button>
                <p className="payment-balance m-0 text-sm text-muted-foreground">
                  Remaining balance{" "}
                  <b className="tabular-nums text-foreground">{snap.paymentBalanceLabel}</b>
                </p>
              </div>
              </>
              ) : null}
            </div>
          ) : null}
        </section>

        <section className={cn("card rounded-lg border border-border", snap.folds.buyer ? "p-3" : "px-3 py-2")}>
          <div className={cn("flex items-center justify-between gap-2", snap.folds.buyer && "mb-2")}>
            <h2 className={cardHeadClass}>Buyer</h2>
            <Button type="button" variant="ghost" size="sm" onClick={() => q?.setFold("buyer", !snap.folds.buyer)}>
              {snap.folds.buyer ? "Fold" : "Unfold"}
            </Button>
          </div>
          {snap.folds.buyer ? (
            <div className="flex flex-col gap-3">
              <div className="buyer-row">
                <CustomerPicker
                  picks={customerPicks}
                  current={customerPick}
                  currentLabel={snap.buyer || ""}
                  disabled={snap.completedLocked}
                  onPick={(key) => q?.pickCustomer(key)}
                  onNewCustomer={() => getKmlabsShop()?.customers?.openAdd()}
                />
                <div className="field">
                  <label className={fieldLabelClass} htmlFor="qDeliveryModeReact">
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
              {/* The buyer and the customer are one choice: the name is the
                  picked customer's, never typed. */}
              <div className="field">
                <p className="m-0 text-xs text-muted-foreground" data-customer-picked={customerPick}>
                  {snap.buyer
                    ? `${snap.buyer}${customerPick.startsWith("name:") ? " — not filed under a customer yet" : ""}`
                    : "No customer picked yet — search above, or press New Customer to add one."}
                </p>
              </div>
              <Button type="button" variant="ghost" size="sm" className="self-start w-auto" onClick={() => q?.setFold("client", !snap.folds.client)}>
                Client information
              </Button>
              {snap.folds.client ? (
                <div className="flex flex-col gap-2">
                  <div className="field">
                    <label className={fieldLabelClass} htmlFor="qContactReact">
                      Contact number
                    </label>
                    {/* Own list under the field — native <datalist> draws in the
                        viewport, not the input, once the quote editor scrolls. */}
                    <ContactNumberField
                      value={snap.contact}
                      suggestions={contactSuggestions}
                      disabled={snap.completedLocked}
                      onChange={(next) => q?.setField("contact", next)}
                    />
                    <CustomerHint
                      field="contact"
                      label="Using an old contact number"
                      noun="number"
                      current={contactHint}
                      onTake={(value) => q?.setField("contact", value)}
                    />
                  </div>
                  <div className="field">
                    <label className={fieldLabelClass} htmlFor="qAddressReact">
                      Address
                    </label>
                    <textarea
                      id="qAddressReact"
                      className={cn(fieldClass, "min-h-16 py-2")}
                      value={snap.address}
                      disabled={snap.completedLocked}
                      onChange={(e) => q?.setField("address", e.target.value)}
                    />
                  </div>
                  <CustomerHint
                    field="address"
                    label="Using an old address"
                    noun="address"
                    current={addressHint}
                    onTake={(value) => q?.setField("address", value)}
                  />
                  <div className="social-rows">
                    {snap.socials.length ? (
                      <div className={cn("social-cols", snap.socials.length > 1 && "has-remove")}>
                        <span>Handle/Name</span>
                        <span>Platform</span>
                        {snap.socials.length > 1 ? <span /> : null}
                      </div>
                    ) : null}
                    {snap.socials.map((s, i) => (
                      <div key={i} className={cn("social-pair", snap.socials.length > 1 && "has-remove")}>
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
                        {snap.socials.length > 1 ? (
                          <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            /* 28px: the `has-remove` row template's third track. */
                            className="size-7 shrink-0 px-0"
                            disabled={snap.completedLocked}
                            aria-label="Remove social"
                            onClick={() => q?.removeSocial(i)}
                          >
                            ×
                          </Button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="self-start w-auto"
                    disabled={snap.completedLocked || !snap.socialsComplete}
                    onClick={() => q?.addSocial()}
                  >
                    Add social
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
        </section>

        <section className="card rounded-lg border border-border p-3">
          <div className="mb-2 flex items-center justify-between">
            <h2 className={cardHeadClass}>Line items</h2>
            <span className="text-sm text-muted-foreground">{snap.lineCountLabel}</span>
          </div>
          {/* The lock is off for this role, so the screen has to say the order is closed
              itself: a change here is a correction, and the issued bill keeps what the
              buyer was handed. */}
          {snap.closedOrderAdmin ? (
            <p className="mb-2 text-xs text-muted-foreground" data-quote-admin-closed>
              Closed order — admin edit. Update quote writes the change, and its bill stays as issued.
            </p>
          ) : null}
          <div className="lineitems flex flex-col gap-2">
            {snap.lines.length === 0 ? (
              <p className="m-0 text-sm text-muted-foreground" data-quote-lines-empty>
                Add a catalog line to price this quote.
              </p>
            ) : null}
            {snap.lines.map((line) => (
              <div key={line.id} className={cn("litem", !line.open && "is-collapsed")}>
                <div className="litem-head">
                  <span className="litem-index" aria-hidden="true">
                    {line.index}
                  </span>
                  <div className="litem-main">
                    <button
                      type="button"
                      className="litem-toggle"
                      aria-expanded={line.open}
                      onClick={() => q?.setLineOpen(line.id, !line.open)}
                    >
                      <span className="chev" aria-hidden="true" />
                      {/* `productLabel` is the live catalog title. An open tab can hold a
                          snapshot built by an older blob, whose `name` is the stored copy,
                          so the live field wins and `name` is only the fallback. */}
                      <span className="litem-name">{line.productLabel || line.name || "Item"}</span>
                      <span className="litem-qty">×{line.qty}</span>
                    </button>
                    <div className="litem-peek">
                      <ColorSummaryView colors={line.colors} />
                      {line.print?.summary ? (
                        <span className="litem-peek-print" title={line.print.summary}>
                          {line.print.summary}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    className="h-7 w-7 shrink-0 px-0"
                    disabled={snap.completedLocked}
                    aria-label="Remove line"
                    data-qdel={line.id}
                    onClick={() => q?.removeLine(line.id)}
                  >
                    ×
                  </Button>
                </div>
                {line.open ? (
                  <div className="litem-body" id={"litem-body-react-" + line.id}>
                    <div className="litem-top">
                      <div className="field relative">
                        <label className={fieldLabelClass}>Item</label>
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
                          disabled={snap.completedLocked || frozen}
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
                    </div>
                    <div className="litem-nums">
                      <div className="field">
                        <label className={fieldLabelClass}>Qty</label>
                        <input
                          type="number"
                          min={1}
                          className={fieldClass}
                          value={line.qty}
                          disabled={snap.completedLocked || frozen}
                          onChange={(e) => q?.setLineField(line.id, "qty", e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label className={fieldLabelClass}>Unit price</label>
                        <MoneyField>
                          <input
                            type="number"
                            min={0}
                            step={line.unitPriceReadOnly ? "0.01" : "1"}
                            className={moneyFieldClass}
                            value={line.unitPrice}
                            readOnly={line.unitPriceReadOnly}
                            disabled={snap.completedLocked || frozen}
                            aria-label="Unit price"
                            onChange={(e) => q?.setLineField(line.id, "unitPrice", e.target.value)}
                          />
                        </MoneyField>
                      </div>
                      <div className="field">
                        <label className={fieldLabelClass}>Discount</label>
                        <div className="ctl disc">
                          <select
                            className={compactFieldClass}
                            value={line.discountMode}
                            disabled={snap.completedLocked || frozen}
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
                            disabled={snap.completedLocked || frozen}
                            onChange={(e) => q?.setLineField(line.id, "discount", e.target.value)}
                          />
                          {line.discountMode === "amount" ? (
                            <select
                              className={cn(compactFieldClass, "min-w-[6.5rem]")}
                              value={line.discountScope}
                              disabled={snap.completedLocked || frozen}
                              onChange={(e) => q?.setLineField(line.id, "discountScope", e.target.value)}
                            >
                              <option value="piece">Per piece</option>
                              <option value="total">Total qty</option>
                            </select>
                          ) : null}
                        </div>
                      </div>
                      <div className="field">
                        <label className={fieldLabelClass}>Line total</label>
                        <div className="lt">{line.lineTotalLabel}</div>
                      </div>
                    </div>
                    {line.productionLabel ? <div className="lprod">{line.productionLabel}</div> : null}
                    <div
                      className={cn("line-colors", line.colors?.open && "is-open")}
                      data-line-colors={line.id}
                    >
                      <div className="line-colors-head">
                        <button
                          type="button"
                          className="line-colors-toggle"
                          aria-expanded={!!line.colors?.open}
                          aria-controls={"line-colors-body-react-" + line.id}
                          onClick={() => q?.setLineColorsOpen(line.id, !line.colors?.open)}
                        >
                          <span className="caret" aria-hidden="true" />
                          <span className="line-colors-lab">Colors</span>
                          <ColorSummaryView colors={line.colors} />
                        </button>
                        {line.colors?.open && line.colors.grouped ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="colorway-add w-auto"
                            disabled={snap.completedLocked || frozen}
                            onClick={() => q?.addColorway(line.id)}
                          >
                            {line.colors.addLabel || "+ Add colors"}
                          </Button>
                        ) : null}
                      </div>
                      {line.colors?.open ? (
                        <div className="line-colors-body" id={"line-colors-body-react-" + line.id}>
                          {line.colors.empty ? (
                            <p className="color-empty">{line.colors.empty}</p>
                          ) : (
                            <div className="colorways">
                              {line.colors.ways.map((way) => (
                                <div
                                  key={way.id || "single"}
                                  className={cn("colorway", way.incomplete && "is-incomplete")}
                                >
                                  <div className="colorway-top flex-nowrap">
                                    {line.colors!.grouped && line.colors!.ways.length > 1 ? (
                                      <span className="colorway-index">{way.index}</span>
                                    ) : null}
                                    {way.qtyEditable ? (
                                      <label className="colorway-qty">
                                        <span>Qty</span>
                                        <input
                                          type="number"
                                          min={0}
                                          max={way.qtyMax}
                                          value={way.qty}
                                          disabled={snap.completedLocked || frozen}
                                          aria-label={"Quantity for color set " + way.index}
                                          onChange={(e) => q?.setColorwayQty(line.id, way.id, e.target.value)}
                                        />
                                      </label>
                                    ) : (
                                      <span className="colorway-qty colorway-qty-fixed">
                                        <span>Qty</span>
                                        <b>{way.qty}</b>
                                      </span>
                                    )}
                                    {way.picks.map((pick) => {
                                      const unavailable = !pick.swatch && !!pick.noneInStock;
                                      return (
                                      <span
                                        key={pick.partKey + ":" + (way.id || "")}
                                        className="colorway-part min-w-0 flex-1 basis-0"
                                      >
                                        <span className="colorway-part-lab">{pick.partLabel}</span>
                                        <button
                                          type="button"
                                          className={cn(
                                            "line-color-pick",
                                            !pick.swatch && "is-empty",
                                            unavailable && "is-unavailable",
                                          )}
                                          disabled={snap.completedLocked || frozen}
                                          title={unavailable ? NONE_IN_STOCK_HINT : undefined}
                                          aria-label={unavailable ? "None in stock. " + NONE_IN_STOCK_HINT : pick.name || "Choose color"}
                                          onClick={(e) =>
                                            q?.openLineColor(
                                              line.id,
                                              pick.partKey,
                                              way.id || "",
                                              e.currentTarget,
                                            )
                                          }
                                        >
                                          <span
                                            className={cn("swatch-dot", !pick.swatch && "is-empty")}
                                            style={pick.swatch ? { background: pick.swatch } : undefined}
                                            aria-hidden
                                          />
                                          <span className="line-color-pick-txt">{unavailable ? "None in stock" : pick.name || "Choose color"}</span>
                                          <span className="caret" aria-hidden="true" />
                                        </button>
                                      </span>
                                      );
                                    })}
                                    {line.colors!.grouped ? (
                                      <Button
                                        type="button"
                                        variant="destructive"
                                        size="sm"
                                        className="h-7 w-7 shrink-0 px-0"
                                        disabled={snap.completedLocked || frozen}
                                        aria-label={"Remove color set " + way.index}
                                        onClick={() => q?.removeColorway(line.id, way.id)}
                                      >
                                        ×
                                      </Button>
                                    ) : null}
                                  </div>
                                  {way.missingLabel ? (
                                    <p className="colorway-warn">{way.missingLabel}</p>
                                  ) : null}
                                </div>
                              ))}
                              {line.colors.grouped && !line.colors.ways.length ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="self-start w-auto"
                                  disabled={snap.completedLocked || frozen}
                                  onClick={() => q?.addColorway(line.id)}
                                >
                                  {line.colors.addLabel || "+ Add colors"}
                                </Button>
                              ) : null}
                              {line.colors.alloc?.text ? (
                                <p
                                  className={line.colors.alloc.className || "colorway-alloc is-short"}
                                  id={"qty-alloc-" + line.id}
                                  role={line.colors.alloc.role || "status"}
                                >
                                  {line.colors.alloc.text}
                                </p>
                              ) : null}
                            </div>
                          )}
                        </div>
                      ) : null}
                    </div>
                    {line.print ? (
                      <div
                        className={cn("line-colors line-print", line.print.open && "is-open")}
                        data-line-print={line.id}
                      >
                        <div className="line-colors-head">
                          <button
                            type="button"
                            className="line-colors-toggle"
                            aria-expanded={line.print.open}
                            aria-controls={"line-print-body-react-" + line.id}
                            onClick={() => q?.setLinePrintOpen(line.id, !line.print?.open)}
                          >
                            <span className="caret" aria-hidden="true" />
                            <span className="line-colors-lab">Print text</span>
                            {line.print.summary ? (
                              <span className="color-summary print-summary" title={line.print.summary}>
                                <span className="colorway-text">{line.print.summary}</span>
                              </span>
                            ) : null}
                          </button>
                        </div>
                        {line.print.open ? (
                          <div className="line-colors-body" id={"line-print-body-react-" + line.id}>
                            {line.print.rows.map((row) => (
                              <div key={row.partId} className="line-print-row">
                                <label
                                  className="line-print-part"
                                  htmlFor={"pt-react-" + line.id + "-" + row.partId}
                                >
                                  {row.partName}
                                </label>
                                <div className="line-print-fields">
                                  <select
                                    className="line-print-preset"
                                    aria-label={"Preset text for " + row.partName}
                                    value={row.presetId}
                                    disabled={snap.completedLocked || frozen}
                                    onChange={(e) => {
                                      const id = e.target.value;
                                      q?.setPrintPreset(line.id, row.partId, id);
                                      if (!id) {
                                        window.setTimeout(() => {
                                          const area = document.getElementById(
                                            "pt-react-" + line.id + "-" + row.partId,
                                          ) as HTMLTextAreaElement | null;
                                          if (area) {
                                            try {
                                              area.focus();
                                              area.select();
                                            } catch {
                                              /* not focusable */
                                            }
                                          }
                                        }, 0);
                                      }
                                    }}
                                  >
                                    {/* "Custom text" is the LAST option (owner, 2026-12-14):
                                        a stray keystroke on the closed dropdown used to land
                                        on it and drop the preset, because it sat first. A row
                                        with no preset still selects it, by value. */}
                                    {line.print!.presets.map((p) => (
                                      <option key={p.id} value={p.id}>
                                        {p.text}
                                      </option>
                                    ))}
                                    <option value="">Custom text</option>
                                  </select>
                                  <textarea
                                    id={"pt-react-" + line.id + "-" + row.partId}
                                    className="line-print-input"
                                    rows={2}
                                    value={row.text}
                                    disabled={snap.completedLocked || frozen}
                                    aria-label={"Print text for " + row.partName}
                                    placeholder={"Text printed on " + row.partName}
                                    onChange={(e) => q?.setPrintText(line.id, row.partId, e.target.value)}
                                  />
                                  {row.isCustom ? (
                                    <div className="field">
                                      <label
                                        className={fieldLabelClass}
                                        htmlFor={"pf-react-" + line.id + "-" + row.partId}
                                      >
                                        Custom print fee
                                      </label>
                                      <PrintFeeField
                                        id={"pf-react-" + line.id + "-" + row.partId}
                                        ariaLabel={"Custom print fee for " + row.partName}
                                        fee={row.customFee}
                                        defaultFee={line.print?.customFeeDefault}
                                        disabled={snap.completedLocked || frozen}
                                        onCommit={(raw) => q?.setPrintFee(line.id, row.partId, raw)}
                                      />
                                    </div>
                                  ) : null}
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                    <div className="field">
                      <label className={fieldLabelClass}>Line notes</label>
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
            <Button type="button" variant="outline" className="w-auto" disabled={snap.completedLocked} onClick={() => q?.addLine()}>
              Add line
            </Button>
          </div>
          {/* Under the lines: the shelf and the schedule, as advice. Save stays
              allowed in both cases — the promise is the shop's to record. */}
          {snap.stockWarn ? (
            <div
              className="mt-3 flex items-start justify-between gap-2 rounded-md border border-border bg-muted/40 px-2 py-1.5 text-xs text-muted-foreground"
              data-quote-stock-warn
            >
              <span>{snap.stockWarn}</span>
              <button type="button" className="shrink-0 underline" onClick={() => q?.openSection("inventory")}>
                Open Inventory
              </button>
            </div>
          ) : null}
          {snap.startBy ? (
            <div
              className="mt-2 flex items-start justify-between gap-2 rounded-md border border-border bg-muted/40 px-2 py-1.5 text-xs text-muted-foreground"
              data-quote-start-by
            >
              <span>{snap.startBy}</span>
              <button type="button" className="shrink-0 underline" onClick={() => q?.openSection("calendar")}>
                Open Calendar
              </button>
            </div>
          ) : null}
          <div className="mt-3 rounded-md border border-border">
            <button
              type="button"
              className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm font-medium"
              aria-expanded={!!snap.folds.special}
              onClick={() => q?.setFold("special", !snap.folds.special)}
            >
              <span>Special requests · {snap.specialSummary}</span>
              <span className="text-xs text-muted-foreground">{snap.folds.special ? "Hide" : "Show"}</span>
            </button>
            {snap.folds.special ? (
              <div className="special-rows space-y-2 border-t border-border px-3 py-2">
                {snap.specials.map((s) => (
                  <div key={s.id} className="special-row">
                    <div className="field">
                      <MoneyField>
                        <input
                          type="number"
                          className={moneyFieldClass}
                          value={s.amount}
                          disabled={snap.completedLocked || frozen}
                          aria-label="Special request amount"
                          onChange={(e) => q?.setSpecial(s.id, "amount", e.target.value)}
                        />
                      </MoneyField>
                    </div>
                    <div className="field">
                      <input
                        type="text"
                        className={fieldClass}
                        value={s.note}
                        disabled={snap.completedLocked || frozen}
                        aria-label="Special request note"
                        onChange={(e) => q?.setSpecial(s.id, "note", e.target.value)}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      className="size-7 shrink-0 px-0"
                      disabled={snap.completedLocked}
                      aria-label="Remove special request"
                      onClick={() => q?.removeSpecial(s.id)}
                    >
                      ×
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="self-start w-auto"
                  disabled={snap.completedLocked}
                  onClick={() => q?.addSpecial()}
                >
                  Add special request
                </Button>
              </div>
            ) : null}
          </div>
          <div className="mt-2 rounded-md border border-border">
            <button
              type="button"
              className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm font-medium"
              aria-expanded={!!snap.folds.fee}
              onClick={() => q?.setFold("fee", !snap.folds.fee)}
            >
              <span>Packing, rush fee & shipping · {snap.feeSummary}</span>
              <span className="text-xs text-muted-foreground">{snap.folds.fee ? "Hide" : "Show"}</span>
            </button>
            {snap.folds.fee ? (
              <div className="grid gap-2 border-t border-border px-3 py-2 md:grid-cols-3">
                {(["packing", "rushFee", "shipping"] as const).map((key) => (
                  <div key={key}>
                    <label className="mb-1 block text-xs capitalize text-muted-foreground">{key === "rushFee" ? "Rush fee" : key}</label>
                    <MoneyField>
                      {/* The visible label is capitalised by CSS, not by its
                          text, so the name a screen reader gets is spelled
                          out here instead of being read as "shipping". */}
                      <input
                        type="number"
                        min={0}
                        className={moneyFieldClass}
                        value={snap[key]}
                        disabled={snap.completedLocked || frozen}
                        aria-label={key === "rushFee" ? "Rush fee" : key.charAt(0).toUpperCase() + key.slice(1)}
                        onChange={(e) => q?.setField(key, e.target.value)}
                      />
                    </MoneyField>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
          <div className="gt mt-3 flex items-center justify-between border-t border-border pt-2">
            <span className="lab text-sm">Grand total</span>
            {/* Size/weight come from shop `.gt .val` (figure step); utilities here
                previously forced 16px and demoted the money hierarchy. */}
            <span className="val">{snap.grandLabel}</span>
          </div>
        </section>

        <section className="card rounded-lg border border-border p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className={cardHeadClass}>Notes for the buyer</h2>
            <span className="sub text-sm text-muted-foreground">{snap.notesSubLabel}</span>
          </div>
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
      {toolbarHost && toolbar ? createPortal(toolbar, toolbarHost) : null}
      {paperActionsHost && paperActions ? createPortal(paperActions, paperActionsHost) : null}
      {createPortal(editor, editorHost)}
      {settings}
    </>
  );
}
