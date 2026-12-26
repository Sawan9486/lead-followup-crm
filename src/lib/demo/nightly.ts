import { inArray, lt, or } from "drizzle-orm";
import { getCrm } from "../crm/index.ts";
import { ownerMark } from "../crm/owner.ts";
import { getDb } from "../db/index.ts";
import { sessions, verifications, visits } from "../db/schema.ts";
import { sweep } from "../pipeline/sweep.ts";
import { refreshHouse } from "./open.ts";

const HOUR = 3_600_000;
/** Somebody is still looking around: their copy stays for now. */
const IDLE_MS = HOUR;
const LONGEST_MS = 24 * HOUR;

export interface Night {
  visits: number;
  /** Records removed from the CRM, or null when it didn't answer. Then the next night does it. */
  crm: number | null;
  sent: number;
  closed: number;
}

/**
 * Once a day: picks up work that was left behind, deletes what visitors left, fills the owner's
 * list with fresh samples and removes the demo's old records from the CRM.
 */
export async function nightly(now = new Date(), crmTimeMs = 60_000): Promise<Night> {
  const db = getDb();
  const swept = await sweep(now);

  const before = (ms: number) => new Date(now.getTime() - ms);
  const over = or(
    lt(visits.last_seen_at, before(IDLE_MS)),
    lt(visits.created_at, before(LONGEST_MS)),
  );
  let removed = 0;
  for (;;) {
    // In small bites, because each visit takes its leads and their whole history with it.
    const some = db.select({ id: visits.id }).from(visits).where(over).limit(50);
    const gone = await db.delete(visits).where(inArray(visits.id, some)).returning();
    removed += gone.length;
    if (gone.length === 0) break;
  }
  await db.delete(sessions).where(lt(sessions.expires_at, now));
  await db.delete(verifications).where(lt(verifications.expires_at, now));
  await refreshHouse(now);

  const staying = await db.select({ id: visits.id }).from(visits);
  const marks = new Set(staying.map(({ id }) => ownerMark(id)));
  let crm: number | null = null;
  try {
    crm = await getCrm().removeOld((mark) => marks.has(mark), Date.now() + crmTimeMs);
  } catch (error) {
    console.error("old CRM records stay for now", error instanceof Error ? error.name : "unknown");
  }
  return { visits: removed, crm, ...swept };
}
