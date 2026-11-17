import { sql } from "./db";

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

export type QuoteRecord = {
  id?: string;
  number?: string;
  buyer?: string;
  orderStatus?: string;
  payStatus?: string;
  deliveryStatus?: string;
  lines?: QuoteLine[];
  [key: string]: unknown;
};

export type AppState = {
  inputs?: Record<string, unknown>;
  products?: unknown[];
  quotes?: QuoteRecord[];
  current?: unknown;
  [key: string]: unknown;
};

/* A record is completed only when all three statuses say so. This mirrors the
   client rule and is enforced here too, so a modified client cannot unlock one. */
export function isCompleted(q: QuoteRecord | null | undefined): boolean {
  if (!q) return false;
  return (
    q.orderStatus === "Sent to buyer" &&
    q.payStatus === "Paid" &&
    q.deliveryStatus === "Delivered"
  );
}

export async function readState(): Promise<{ state: AppState; revision: number } | null> {
  const rows = await sql<{ payload: AppState; revision: string | number }>(
    "select payload, revision from app_state where id = $1",
    [ROW_ID],
  );
  if (rows.length === 0) return null;
  return { state: rows[0]!.payload, revision: Number(rows[0]!.revision) };
}

/* The server is the source of truth. A write replaces the shared dataset, but
   completed orders that exist server-side are carried forward untouched so a
   stale or hostile client cannot drop one. */
export async function writeState(incoming: AppState): Promise<{ state: AppState; revision: number }> {
  const current = await readState();
  const priorCompleted = (current?.state.quotes ?? []).filter(isCompleted);
  const incomingById = new Map<string, QuoteRecord>();
  for (const q of incoming.quotes ?? []) {
    if (q && typeof q.id === "string") incomingById.set(q.id, q);
  }

  const incomingCompleted = (incoming.quotes ?? []).filter(isCompleted);
  const incomingCompletedIds = new Set(incomingCompleted.map((q) => q.id));
  const blocked: string[] = [];
  for (const prior of priorCompleted) {
    const id = prior.id ?? "";
    if (!incomingCompletedIds.has(id)) {
      blocked.push(prior.number ?? id);
      // restore the completed record exactly as the server had it
      incomingById.set(id, prior);
    }
  }

  const merged: AppState = {
    ...incoming,
    quotes: Array.from(incomingById.values()),
  };

  const rows = await sql<{ payload: AppState; revision: string | number }>(
    `insert into app_state (id, payload, revision, updated_at)
     values ($1, $2, 1, now())
     on conflict (id) do update
       set payload = excluded.payload,
           revision = app_state.revision + 1,
           updated_at = now()
     returning payload, revision`,
    [ROW_ID, JSON.stringify(merged)],
  );

  return { state: rows[0]!.payload, revision: Number(rows[0]!.revision) };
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
  const quotes = s.quotes ?? [];
  if (quotes.length > 5000) return { ok: false, message: "Too many quotes." };
  if ((s.products ?? []).length > 2000) return { ok: false, message: "Too many products." };
  for (const q of quotes) {
    if (!q || typeof q !== "object") return { ok: false, message: "Each quote must be an object." };
    if (JSON.stringify(q).length > 200_000) return { ok: false, message: "A quote is too large." };
  }
  return { ok: true, state: s };
}
