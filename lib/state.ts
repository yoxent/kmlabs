import { sql, transaction } from "./db";
import { lowestFreeQuoteNumber, mergeProducts, mergeQuoteRecords, mergeSharedAssembly, mergeSharedFilaments, mergeSharedInputs, mergeSharedPrinters, mergeTombstones } from "./shop-model.mjs";
import { formatQuoteCode, isCompleted, normalizeNumber, numberValue, PLACEHOLDER, type QuoteRecord } from "./record";

export const ROW_ID = "shared";

export { isCompleted };
export type { QuoteRecord };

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
  [key: string]: unknown;
};

export type WriteResult =
  | { status: "ok"; state: AppState; revision: number; renumbered: { id: string; number: string }[] }
  | { status: "stale"; revision: number; state: AppState };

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
  delete (clean as Record<string, unknown>).baseRevision;
  delete (clean as Record<string, unknown>).deletedQuoteIds;
  delete (clean as Record<string, unknown>).deletedProductIds;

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

    /* Completed orders are re-imposed unless this write explicitly deletes them. */
    const list = mergeQuoteRecords(existingQuotes, clean.quotes ?? [], deletedQuoteIds) as QuoteRecord[];
    const before = new Map<string, string>();
    list.forEach((r) => before.set(String(r.id ?? ""), String(r.number ?? "")));

    /* Assign numbers: existing records keep theirs (so editing and migration never
       renumber), a legacy number nobody else holds is preserved, and a genuinely
       new record with no number (or a duplicate) gets the lowest free code. */
    const claimedCount = new Map<string, number>();
    list.forEach((rec) => {
      const n = normalizeNumber(rec.number);
      if (n) claimedCount.set(n, (claimedCount.get(n) ?? 0) + 1);
    });

    const needs: number[] = [];
    const numbered = list.map((rec, index) => {
      const id = String(rec.id ?? "");
      const prior = existingById.get(id);
      if (prior && numberValue(prior.number) > 0) {
        return { ...rec, number: normalizeNumber(prior.number) };
      }
      const claimed = normalizeNumber(rec.number);
      const takeFromCounter = claimed === ""
        || PLACEHOLDER.has(claimed)
        || (claimedCount.get(claimed) ?? 0) > 1;
      if (takeFromCounter) {
        needs.push(index);
        return { ...rec, number: "" };
      }
      return { ...rec, number: claimed };
    });

    if (needs.length) {
      /* The row lock makes concurrent allocations queue rather than interleave.
         Re-read after the lock so a quote saved while this one waited is visible. */
      await run("select next_value from quote_counter where id = $1 for update", [ROW_ID]);
      const fresh = await run<{ payload: AppState }>(
        "select payload from app_state where id = $1",
        [ROW_ID],
      );
      const freshQuotes = fresh[0]?.payload?.quotes ?? existingQuotes;
      const taken: number[] = [];
      for (const q of numbered) {
        const v = numberValue(q.number);
        if (v > 0) taken.push(v);
      }
      for (const q of freshQuotes) {
        const v = numberValue(q.number);
        if (v > 0) taken.push(v);
      }
      needs.forEach((idx) => {
        const n = lowestFreeQuoteNumber(taken);
        taken.push(n);
        numbered[idx] = { ...numbered[idx]!, number: formatQuoteCode(n) };
      });
      await run(
        "update quote_counter set next_value = $1 where id = $2",
        [lowestFreeQuoteNumber(taken), ROW_ID],
      );
    }

    const renumbered: { id: string; number: string }[] = [];
    numbered.forEach((rec) => {
      const id = String(rec.id ?? "");
      const was = before.get(id) ?? "";
      const now = String(rec.number ?? "");
      if (now !== was) renumbered.push({ id, number: normalizeNumber(now) });
    });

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
  const quotes = s.quotes ?? [];
  if (quotes.length > 5000) return { ok: false, message: "Too many quotes." };
  if ((s.products ?? []).length > 2000) return { ok: false, message: "Too many products." };
  for (const q of quotes) {
    if (!q || typeof q !== "object") return { ok: false, message: "Each quote must be an object." };
    if (JSON.stringify(q).length > 200_000) return { ok: false, message: "A quote is too large." };
  }
  return { ok: true, state: s };
}
