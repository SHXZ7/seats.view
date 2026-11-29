/* The database behind the usage counts (Cloudflare D1). One table of daily
   totals: a day, what was counted and how often. Nothing about any single
   visitor is stored. */
const TABLE = `CREATE TABLE IF NOT EXISTS counts (
  day TEXT NOT NULL, name TEXT NOT NULL, detail TEXT NOT NULL, total INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, name, detail))`;

const INDIA = 5.5 * 3600e3;

/* the calendar day in India, where the stadium is; `back` days before today */
export const today = (back = 0) => new Date(Date.now() + INDIA - back * 86400e3).toISOString().slice(0, 10);

/* run a query, creating the table the first time */
export async function withTable(db, run) {
  try {
    return await run();
  } catch (error) {
    if (!/no such table/i.test(String(error?.message))) throw error;
    await db.prepare(TABLE).run();
    return run();
  }
}
