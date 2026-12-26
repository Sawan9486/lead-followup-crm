import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "../db/index.ts";
import { leads, visits } from "../db/schema.ts";
import { allowStrictly } from "../limits/ratelimit.ts";
import { copySamples } from "./seed.ts";

export const COPIES_PER_HOUR = 10;
export const COPIES_PER_DAY = 300;

/**
 * Gives a visitor their own copy of the sample leads: once, only when they press the button, and
 * only so many a day, for one address and for everybody together.
 */
export async function openDemo(
  visitId: string,
  visitorKey: string,
): Promise<"ready" | "too_many" | "full"> {
  const db = getDb();
  const [visit] = await db.select().from(visits).where(eq(visits.id, visitId));
  if (visit?.samples_at) return "ready";
  if (!(await allowStrictly(`demo:${visitorKey}`, COPIES_PER_HOUR, "1 h"))) return "too_many";
  if (!(await allowStrictly("demo-all", COPIES_PER_DAY, "1 d"))) return "full";
  await db.transaction(async (tx) => {
    // Two clicks at once: the second finds the date set and copies nothing.
    const [mine] = await tx
      .update(visits)
      .set({ samples_at: new Date() })
      .where(and(eq(visits.id, visitId), isNull(visits.samples_at)))
      .returning();
    if (mine) await copySamples(tx, visitId);
  });
  return "ready";
}

/** Puts fresh sample leads on the owner's own list. Requests from the form stay. */
export async function refreshHouse(now = new Date()): Promise<void> {
  await getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('house samples'))`);
    await tx.delete(leads).where(and(isNull(leads.visit_id), eq(leads.is_sample, true)));
    await copySamples(tx, null, now);
  });
}
