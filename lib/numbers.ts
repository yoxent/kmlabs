import { sql } from "./db";

export const ROW_ID = "shared";

/* The revision stamp the client polls: one small value, no payload. */
export async function currentRevision(): Promise<number> {
  const rows = await sql<{ revision: string | number }>(
    "select revision from app_state where id = $1",
    [ROW_ID],
  );
  return rows.length ? Number(rows[0]!.revision) : 0;
}
