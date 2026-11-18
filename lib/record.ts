/* Pure helpers shared by the state and number-allocation modules. Kept in their
   own file so state.ts and numbers.ts do not import each other. */

export type QuoteRecord = {
  id?: string;
  number?: string;
  buyer?: string;
  orderStatus?: string;
  payStatus?: string;
  deliveryStatus?: string;
  lines?: unknown[];
  [key: string]: unknown;
};

/* Only an absent number asks the server to assign one. A real number — including
   00001 or Q-0001 from a legacy record — keeps its sequence, so migration never
   renumbers history. The stored code is KM plus five digits. */
const QUOTE_CODE = /^(?:KM|Q-)?(\d+)$/i;

export const PLACEHOLDER = new Set(["", "0", "00000", "KM00000"]);

export function formatQuoteCode(n: number): string {
  return "KM" + String(Math.max(0, Math.round(n))).padStart(5, "0");
}

export function normalizeNumber(v: unknown): string {
  const s = String(v ?? "").trim();
  const m = QUOTE_CODE.exec(s);
  if (!m) return "";
  return formatQuoteCode(parseInt(m[1]!, 10));
}

export function numberValue(v: unknown): number {
  const s = String(v ?? "").trim();
  const m = QUOTE_CODE.exec(s);
  if (!m) return 0;
  return parseInt(m[1]!, 10);
}

/* A record is completed only when all three statuses say so. This mirrors the
   client rule and is enforced here too, so a modified client cannot unlock one. */
export function isCompleted(q: QuoteRecord | null | undefined): boolean {
  if (!q) return false;
  return (
    /* "Sent to buyer" is the previous name of "Quote Sent" */
    (q.orderStatus === "Quote Sent" || q.orderStatus === "Sent to buyer") &&
    /* "Paid" is the previous name of "Fully Paid" */
    (q.payStatus === "Fully Paid" || q.payStatus === "Paid") &&
    q.deliveryStatus === "Delivered"
  );
}
