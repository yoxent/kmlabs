import { randomBytes } from "node:crypto";
import { clientKey, configuredCode } from "../../../lib/auth";
import { buildPublicOrder, manilaToday } from "../../../lib/public-order.mjs";
import { readState, writeState, type AppState } from "../../../lib/state";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = { "cache-control": "no-store" };
const buckets = new Map<string, { count: number; reset: number }>();
const WINDOW_MS = 10 * 60_000;
const MAX_ORDERS = 8;

function tooManyOrders(key: string): boolean {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || now > b.reset) {
    buckets.set(key, { count: 1, reset: now + WINDOW_MS });
    return false;
  }
  b.count += 1;
  if (buckets.size > 5000) buckets.clear();
  return b.count > MAX_ORDERS;
}

/* Accept one order from the public form. The reply is only the new quote
   number. The shop record is never returned. */
export async function POST(request: Request) {
  if (configuredCode() === "") {
    return Response.json(
      { message: "The shop isn't accepting orders yet." },
      { status: 503, headers: noStore },
    );
  }

  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > 4000) {
      return Response.json({ message: "That order is too large." }, { status: 400, headers: noStore });
    }
    body = JSON.parse(text);
  } catch {
    return Response.json({ message: "The order could not be read." }, { status: 400, headers: noStore });
  }

  const built = buildPublicOrder(
    body,
    manilaToday(new Date()),
    "q" + randomBytes(8).toString("hex"),
    new Date().toISOString(),
  );
  if (!built.ok) {
    return Response.json({ message: built.message }, { status: 400, headers: noStore });
  }
  /* The builder only omits the quote when it reports a problem, which the check
     above has already returned. This keeps that guarantee explicit for the
     compiler, since the module is plain JavaScript. */
  const quote = built.quote;
  if (!quote) {
    return Response.json({ message: "The order could not be read." }, { status: 400, headers: noStore });
  }
  if (tooManyOrders(clientKey(request))) {
    return Response.json(
      { message: "Too many orders from this connection. Try again in a few minutes." },
      { status: 429, headers: noStore },
    );
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const current = await readState();
    const revision = current?.revision ?? 0;
    const state: AppState = current?.state ?? {};
    const quotes = Array.isArray(state.quotes) ? state.quotes.slice() : [];
    if (quotes.length >= 5000) {
      return Response.json(
        { message: "The shop can't take another order right now." },
        { status: 503, headers: noStore },
      );
    }
    quotes.push(quote);
    const result = await writeState({ ...state, quotes }, revision);
    if (result.status === "stale") continue;
    const saved = result.state.quotes?.find((q) => q.id === quote.id);
    const number = String(saved?.number ?? "");
    if (!number) {
      return Response.json(
        { message: "The order was saved, but its number could not be read. Ask the shop to confirm it." },
        { status: 500, headers: noStore },
      );
    }
    return Response.json({ number }, { status: 201, headers: noStore });
  }

  return Response.json(
    { message: "Couldn't send the order. Try again." },
    { status: 503, headers: noStore },
  );
}
