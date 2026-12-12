import { sql, transaction } from "./db";
import { assignQuoteNumbers, isTestQuoteCode, lowestFreeQuoteNumber, mergeProducts, mergeQuoteCostSnapshots, mergeQuotePayments, mergeQuoteRecords, mergeRateSets, mergeSharedAssembly, mergeShowInOrderForm, mergeSharedFilaments, mergeSharedInputs, mergeSharedPrinters, mergeStatusDates,     mergeCategories, mergeCustomerNames, mergeCustomerAliases, mergeInventory,     mergeInvoices, mergeTextPresets, mergeVoidedInvoices, duplicateLiveBill,     mergeTombstones, quoteNumberOf, quotesNeedNumberLock, testQuoteNumberOf } from "./shop-model.mjs";import { mergeAdWeeks } from "./domain-ads.mjs";
import type { QuoteRecord } from "./record";

export const ROW_ID = "shared";

/* The record shape the client sends. Kept loose on purpose: the server validates
   the fields it must protect and stores the rest as the client sent it. */
export type QuoteLine = {
  id?: string;
  name?: string;
  qty?: number;
  unitPrice?: number;
  [key: string]: unknown;
};

export type AppState = {
  inputs?: Record<string, unknown>;
  products?: unknown[];
  quotes?: QuoteRecord[];
  current?: unknown;
  /* Ids that were deliberately deleted, kept forever. A save cannot resurrect a
     deleted product because the id is permanently refused, no matter how stale
     the page sending it is. Server-owned: the client's copy is ignored entirely,
     or a page that never saw the deletion could drop the tombstone and bring the
     product back. */
  deletedProductIds?: string[];
  /* Shop-wide preset printed texts ({ id, text }). A page that has never heard
     of the key sends none, and the merge keeps what is stored. */
  texts?: unknown[];
  /* The shop's own category list ({ id, name }), and the only place a product's
     filing comes from: a product holds a `categoryId`, so a rename costs one
     write here. Same rule as `texts` — a list this write sends wins outright
     (removing a category has to stick), and a page that sends no key keeps the
     stored list. */
  categories?: unknown[];
  /* A customer's renamed name, keyed by its minted id. The name otherwise lives
     on quotes, but a completed order is closed (its stored record is re-imposed),
     so the rename needs one small map of its own. A map this write sends wins
     outright; a page built before it sends no key and the merge keeps what is
     stored. */
  customerNames?: Record<string, string>;
  /* A buyer filed under a customer, keyed by the grouping key the quotes
     already have (`name:<normalized>`, or a minted id when two customers are
     joined). A completed order cannot take an id, so the map is what joins the
     histories; same rule as the names — a map this write sends wins, a page that
     sends no key keeps the stored one, and an entry whose customer the merged
     book no longer names is dropped. */
  customerAliases?: Record<string, string>;
  /* Advertising bought by the week ({ id, start, end, amount }). `start` is the
     day it was paid and the day its month is read from, so a week that spans a
     month end is billed once, to the month it began in. The weeks are the record
     and a month's total is derived from them; there is no second stored total. */
  adWeeks?: unknown[];
  /* Weight on hand: a ledger of integer-gram movements, the skip entries for
     pieces that could not be deducted, and the one shop-wide low-weight
     threshold. Movements and skips only grow (a union by id, whatever the page
     sends); only the threshold is last-write-wins. A page built before Inventory
     sends no key, and the merge keeps what is stored. */
  inventory?: unknown;
  /* The bills the shop has issued ({ id, number, quoteId, issuedAt, lines,
     totals }). A bill is written once and frozen: `mergeInvoices` is a union by
     id, and an id both sides hold keeps the stored copy, so a stale page can add
     a bill but never rewrite the numbers a buyer already holds. */
  invoices?: unknown[];
  /* The bills marked void ({ id, at }). A union by id that only grows: the entry
     is what says a bill was cancelled, so a page that never heard of it cannot
     remove it, and a bill record is never rewritten to carry it. */
  voidedInvoices?: unknown[];
  [key: string]: unknown;
};

export type WriteResult =
  | { status: "ok"; state: AppState; revision: number; renumbered: { id: string; number: string }[] }
  | { status: "stale"; revision: number; state: AppState }
  /* The write would give one quote a second live bill. Refused like a stale one,
     so the losing page re-reads and adopts the winning bill. */
  | { status: "conflict"; revision: number; state: AppState; message: string };

export async function readState(): Promise<{ state: AppState; revision: number } | null> {
  const rows = await sql<{ payload: AppState; revision: string | number }>(
    "select payload, revision from app_state where id = $1",
    [ROW_ID],
  );
  if (rows.length === 0) return null;
  return { state: rows[0]!.payload, revision: Number(rows[0]!.revision) };
}

type Run = <R = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<R[]>;

/* Everything below runs inside ONE transaction on one connection: the read, the
   number allocation with its row lock, and the write. That is what stops two
   devices from receiving the same number or overwriting each other's save. */
export async function writeState(
  incoming: AppState,
  expectedRevision: number,
  /* The session role. It decides one thing, the admin exception below; every other
     rule keeps running whatever it says. */
  role: string = "kmlabs",
): Promise<WriteResult> {
  /* `baseRevision`, `deletedQuoteIds`, and `deletedProductIds` are transport
     metadata, not part of the dataset. An id in deletedQuoteIds is an explicit
     Customers-tab delete; an id in deletedProductIds is an explicit Products-tab
     delete. A product missing from the payload but named in neither is one this
     page has never heard of, and must not be erased.

     `deletedProductIds` as stored in the dataset is a different thing: the
     server's permanent tombstone list. The client's copy is dropped here and
     rebuilt below from what is already stored plus this request's deletions. */
  const clean: AppState = { ...incoming };
  const deletedQuoteIds = deletedIdsFrom(clean, "deletedQuoteIds");
  const deletedProductIds = deletedIdsFrom(clean, "deletedProductIds");
  const deletedRateSetIds = deletedIdsFrom(clean, "deletedRateSetIds");
  delete (clean as Record<string, unknown>).baseRevision;
  delete (clean as Record<string, unknown>).deletedQuoteIds;
  delete (clean as Record<string, unknown>).deletedProductIds;
  delete (clean as Record<string, unknown>).deletedRateSetIds;
  /* The device's own pending rate edit. Like `current`, it is not shared data: a
     stored draft would have one machine's uncommitted figures adopted by another,
     and it is what keeps `on_update` true — the tabs write here, and only
     `Update` copies it into `rateSets`. */
  const rateDraft = (clean as Record<string, unknown>).rateDraft;
  delete (clean as Record<string, unknown>).rateDraft;

  return transaction(async (run) => {
    const cur = await run<{ payload: AppState; revision: string | number }>(
      "select payload, revision from app_state where id = $1",
      [ROW_ID],
    );
    const current = cur.length
      ? { state: cur[0]!.payload, revision: Number(cur[0]!.revision) }
      : null;
    const currentRev = current?.revision ?? 0;

    /* A stale full-state write must not overwrite a newer save. Revision 0 is a
       real claim ("I have seen nothing yet"), so it is checked like any other. */
    if (expectedRevision !== currentRev) {
      return { status: "stale" as const, revision: currentRev, state: current?.state ?? {} };
    }

    const existingQuotes = current?.state.quotes ?? [];
    const existingById = new Map<string, QuoteRecord>();
    for (const q of existingQuotes) {
      if (q && typeof q.id === "string") existingById.set(q.id, q);
    }

    /* Completed orders are re-imposed unless this write explicitly deletes them, or
       an admin wrote it: eddyb may correct a closed order, and the route takes that
       role from the session row. */
    const listed = mergeQuoteRecords(existingQuotes, clean.quotes ?? [], deletedQuoteIds, {
      allowClosed: role === "eddyb",
    }) as QuoteRecord[];
    /* A recorded cost is history: a page that never saw a snapshot must not
       erase it on its next save. Kept after the record merge so it applies to
       the records actually being written. */
    const withCosts = mergeQuoteCostSnapshots(existingQuotes, listed) as QuoteRecord[];
    /* Status milestone dates are history the same way cost captures are: a
       page that never saw Booking/Delivered stamps must not wipe them. */
    const withDates = mergeStatusDates(existingQuotes, withCosts) as QuoteRecord[];
    /* Payment rows: omit keeps stored; an explicit list (including []) wins. */
    const list = mergeQuotePayments(existingQuotes, withDates) as QuoteRecord[];

    /* Real quotes keep KM numbers. Test quotes keep KT numbers. A test quote
       that still has a KM number is moved onto the next free KT number, which
       gives that KM number back to a real order. */
    const needsLock = quotesNeedNumberLock(list, existingById);
    const reservedReal: number[] = [];
    const reservedTest: number[] = [];
    if (needsLock) {
      /* The row lock makes concurrent allocations queue rather than interleave.
         Re-read after the lock so a quote saved while this one waited is visible. */
      await run("select next_value from quote_counter where id = $1 for update", [ROW_ID]);
      const fresh = await run<{ payload: AppState }>(
        "select payload from app_state where id = $1",
        [ROW_ID],
      );
      const freshQuotes = fresh[0]?.payload?.quotes ?? existingQuotes;
      const incomingIds = new Set(list.map((q) => String(q?.id ?? "")));
      for (const q of freshQuotes) {
        if (!q || incomingIds.has(String(q.id ?? ""))) continue;
        if (q.isTest === true) {
          const t = testQuoteNumberOf(q);
          if (t > 0) reservedTest.push(t);
        } else if (!isTestQuoteCode(q.number)) {
          const v = quoteNumberOf(q);
          if (v > 0) reservedReal.push(v);
        }
      }
    }

    const assigned = assignQuoteNumbers(list, existingById, reservedReal, reservedTest);
    const numbered = assigned.quotes as QuoteRecord[];
    const renumbered = assigned.renumbered;

    if (needsLock) {
      const takenReal: number[] = reservedReal.slice();
      for (const q of numbered) {
        if (q.isTest === true) continue;
        const v = quoteNumberOf(q);
        if (v > 0) takenReal.push(v);
      }
      await run(
        "update quote_counter set next_value = $1 where id = $2",
        [lowestFreeQuoteNumber(takenReal), ROW_ID],
      );
    }

    const merged: AppState = { ...clean, quotes: numbered };
    /* A deleted product stays deleted. The tombstone list is the server's own
       record, so it is carried forward from what is stored and extended by this
       write; the client's copy is discarded so a stale page cannot drop one and
       revive the product on its next save. */
    const tombstones = mergeTombstones(current?.state.deletedProductIds, deletedProductIds);
    merged.deletedProductIds = tombstones;
    /* A product this page never heard of must not be erased by its save, and one
       deleted here must not come back from a page that still has it. */
    merged.products = mergeProducts(
      current?.state.products,
      merged.products,
      deletedProductIds,
      tombstones,
    );
    /* Materials and printers live in this same shared record. A save from a
       page that has not learned a library yet must not erase rows another
       machine added. Scalar settings get the same protection first: a page
       built before a setting existed sends no key for it, and a verbatim write
       would erase it for every machine. */
    merged.inputs = mergeSharedPrinters(
      mergeSharedFilaments(
        mergeSharedInputs(merged.inputs, current?.state.inputs),
        current?.state.inputs,
      ),
      current?.state.inputs,
    );
    /* The same rule for assembly offsets, which a page built before they
       existed drops from every part, and for the record version, which such a
       page reports as the older number it was built against. */
    const currentVersion = Number(current?.state.version);
    if (Array.isArray(merged.products)) {
      const shared = mergeSharedAssembly(
        merged.products as Record<string, unknown>[],
        current?.state.products as Record<string, unknown>[] | undefined,
        merged.version,
        currentVersion,
      );
      merged.products = shared.products;
      merged.version = shared.version;
    }
    /* Show on order form is compared with the value this page says it read.
       A save that is behind keeps the stored answer instead of clearing it. */
    if (Array.isArray(merged.products)) {
      merged.products = mergeShowInOrderForm(
        merged.products,
        current?.state.products as Record<string, unknown>[] | undefined,
      );
    }
    /* Saved rate sets are history in the same way a recorded cost is: a quote may
       point at one, so a page that has never heard of the set must not remove it.

       A deletion is a tombstone, server-owned like the product ones: the ids this
       request names are carried forward forever, and the client's copy of the list
       is discarded, or a page still holding a deleted set would write it back.

       `referencedIds` is every set a saved quote points at. The cap may only drop
       something no order depends on, so a basis an order was costed at survives
       however old it is. */
    const storedRateTombstones = Array.isArray(current?.state.deletedRateSetIds)
      ? (current!.state.deletedRateSetIds as unknown[])
      : [];
    const rateSetTombstones = mergeRateSetTombstones(
      storedRateTombstones,
      deletedRateSetIds,
    );
    merged.deletedRateSetIds = rateSetTombstones;
    merged.rateSets = mergeRateSets(
      current?.state.rateSets,
      (clean as Record<string, unknown>).rateSets as unknown[],
      {
        deletedIds: rateSetTombstones,
        referencedIds: rateSetReferences(numbered),
      },
    );
    /* Preset printed texts follow the same rule for a page that has no key for
       them. Unlike the rate sets, a list this write does send wins outright,
       because removing a phrase has to stick. */
    merged.texts = mergeTextPresets(
      current?.state.texts,
      (clean as Record<string, unknown>).texts,
    );
    merged.categories = mergeCategories(
      current?.state.categories,
      (clean as Record<string, unknown>).categories,
    );
    /* Advertising bought by the week, each week paid on its first day and
       accounted to that day's month. Money records, so this merge is not the
       write-list-wins the presets use: a week only one side holds is kept, and a
       week both hold takes the copy this write carries. A page built before the
       key sends none, and the stored weeks survive it. */
    merged.adWeeks = mergeAdWeeks(
      current?.state.adWeeks,
      (clean as Record<string, unknown>).adWeeks,
    );
    /* A rename is a deliberate single edit, so a map this write sends wins. The
       quote records cannot carry it: a completed order is re-imposed as stored.
       `numbered` is the list being written, so a name whose customer has no quote
       in it is dropped here — the map follows the book rather than holding ids
       nothing left can group. */
    merged.customerNames = mergeCustomerNames(
      current?.state.customerNames,
      (clean as Record<string, unknown>).customerNames,
      numbered,
    );
    /* A filed buyer is a read-side join, so this map is pruned the same way the
       names are: `numbered` is the list being written, and an alias whose
       customer no quote carries any more points at nobody. */
    merged.customerAliases = mergeCustomerAliases(
      current?.state.customerAliases,
      (clean as Record<string, unknown>).customerAliases,
      numbered,
    );
    /* Stock on hand is the sum of these movements, so a save that is behind must
       never remove one another page wrote. Stale `completedPrints` are no reason
       to touch it either: nothing here diffs a tick, a consume is written only by
       the intent that ticked. */
    merged.inventory = mergeInventory(
      current?.state.inventory,
      (clean as Record<string, unknown>).inventory,
    );
    /* An issued bill is a record of what a buyer was given, so it is never
       rewritten: this is a union by id and the stored copy wins any collision. A
       page built before Invoices sends no key, and the stored bills survive it. */
    merged.invoices = mergeInvoices(
      current?.state.invoices,
      (clean as Record<string, unknown>).invoices,
    );
    /* A void is permanent, so this list is a union by id and the stored entry wins:
       a page can mark a bill void, never un-mark one. */
    merged.voidedInvoices = mergeVoidedInvoices(
      current?.state.voidedInvoices,
      (clean as Record<string, unknown>).voidedInvoices,
    );
    /* The union above would keep two bills for one quote when two devices press
       at the same moment, and the buyer would hold two papers for one order. The
       write that would do it is refused, so the losing page adopts the bill that
       landed instead of minting a twin. A void frees its quote, so a replacement
       is never refused. */
    const twin = duplicateLiveBill(
      current?.state.invoices,
      merged.invoices,
      merged.voidedInvoices,
    ) as string;
    if (twin) {
      return {
        status: "conflict" as const,
        revision: currentRev,
        state: current?.state ?? {},
        message: "That quote already has a live bill.",
      };
    }
    /* `current` is each device's own draft, so it is not part of the shared
       dataset and must never be stored where another device could adopt it. */
    delete (merged as Record<string, unknown>).current;

    const written = await run<{ payload: AppState; revision: string | number }>(
      `insert into app_state (id, payload, revision, updated_at)
       values ($1, $2, 1, now())
       on conflict (id) do update
         set payload = excluded.payload,
             revision = app_state.revision + 1,
             updated_at = now()
       returning payload, revision`,
      [ROW_ID, JSON.stringify(merged)],
    );

    return {
      status: "ok" as const,
      state: written[0]!.payload,
      revision: Number(written[0]!.revision),
      renumbered,
    };
  });
}

function deletedIdsFrom(clean: AppState, field: string): string[] {
  const raw = (clean as Record<string, unknown>)[field];
  if (!Array.isArray(raw)) return [];
  return raw.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 80);
}

/* Rate-set tombstones are permanent and server-owned, exactly like the product
   ones: what is stored is kept, and this request's deletions are added. A client
   copy is never trusted, so a page that dropped a tombstone cannot revive a set
   that was deliberately deleted. */
export function mergeRateSetTombstones(stored: unknown, incoming: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (id: unknown) => {
    if (typeof id !== "string" || !id || id.length > 80 || seen.has(id)) return;
    seen.add(id);
    out.push(id);
  };
  (Array.isArray(stored) ? stored : []).forEach(add);
  (incoming || []).forEach(add);
  return out;
}

/* Every set a saved quote points at, so the cap can spare them. */
export function rateSetReferences(quotes: unknown): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  (Array.isArray(quotes) ? quotes : []).forEach((q) => {
    const id = q && typeof q === "object" ? (q as { rateSetId?: unknown }).rateSetId : "";
    if (typeof id !== "string" || !id || seen.has(id)) return;
    seen.add(id);
    out.push(id);
  });
  return out;
}

/* Coarse shape check before anything reaches the database. */
export function validateState(body: unknown): { ok: true; state: AppState } | { ok: false; message: string } {
  if (!body || typeof body !== "object") return { ok: false, message: "Body must be an object." };
  const s = body as AppState;
  if (s.quotes !== undefined && !Array.isArray(s.quotes)) return { ok: false, message: "quotes must be an array." };
  if (s.products !== undefined && !Array.isArray(s.products)) return { ok: false, message: "products must be an array." };
  if (s.inputs !== undefined && (typeof s.inputs !== "object" || s.inputs === null)) {
    return { ok: false, message: "inputs must be an object." };
  }
  const deleted = (s as { deletedQuoteIds?: unknown }).deletedQuoteIds;
  if (deleted !== undefined) {
    if (!Array.isArray(deleted) || deleted.length > 500) {
      return { ok: false, message: "deletedQuoteIds must be a list of ids." };
    }
    for (const id of deleted) {
      if (typeof id !== "string" || id.length === 0 || id.length > 80) {
        return { ok: false, message: "deletedQuoteIds must be a list of ids." };
      }
    }
  }
  const deletedProducts = (s as { deletedProductIds?: unknown }).deletedProductIds;
  if (deletedProducts !== undefined) {
    if (!Array.isArray(deletedProducts) || deletedProducts.length > 2000) {
      return { ok: false, message: "deletedProductIds must be a list of ids." };
    }
    for (const id of deletedProducts) {
      if (typeof id !== "string" || id.length === 0 || id.length > 80) {
        return { ok: false, message: "deletedProductIds must be a list of ids." };
      }
    }
  }
  const inventory = (s as { inventory?: unknown }).inventory;
  if (inventory !== undefined) {
    if (!inventory || typeof inventory !== "object" || Array.isArray(inventory)) {
      return { ok: false, message: "inventory must be an object." };
    }
    const { movements, skipped } = inventory as { movements?: unknown; skipped?: unknown };
    if (movements !== undefined && (!Array.isArray(movements) || movements.length > 100_000)) {
      return { ok: false, message: "inventory.movements must be a list." };
    }
    if (skipped !== undefined && (!Array.isArray(skipped) || skipped.length > 100_000)) {
      return { ok: false, message: "inventory.skipped must be a list." };
    }
  }
  const quotes = s.quotes ?? [];
  if (quotes.length > 5000) return { ok: false, message: "Too many quotes." };
  if ((s.products ?? []).length > 2000) return { ok: false, message: "Too many products." };
  for (const q of quotes) {
    if (!q || typeof q !== "object") return { ok: false, message: "Each quote must be an object." };
    if (JSON.stringify(q).length > 200_000) return { ok: false, message: "A quote is too large." };
  }
  return { ok: true, state: s };
}
