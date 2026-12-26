import { randomUUID } from "node:crypto";
import { and, eq, lt } from "drizzle-orm";
import { cookies } from "next/headers";
import { z } from "zod";
import { getDb } from "../db/index.ts";
import { visits } from "../db/schema.ts";
import { getEnv, isOnline } from "../env.ts";

const COOKIE = "hr_visit";
const TWO_DAYS_S = 2 * 86_400;

/**
 * Who a visitor is: a random number in a cookie that scripts can't read, and nothing else. Their
 * requests and their copy of the sample leads belong to it.
 */
export async function currentVisit(): Promise<{ id: string; hasSamples: boolean } | null> {
  const id = z.uuid().safeParse((await cookies()).get(COOKIE)?.value);
  if (!id.success) return null;
  const db = getDb();
  const [visit] = await db.select().from(visits).where(eq(visits.id, id.data));
  if (!visit) return null;
  const now = new Date();
  const fiveMinutesAgo = new Date(now.getTime() - 5 * 60_000);
  if (visit.last_seen_at < fiveMinutesAgo)
    await db
      .update(visits)
      .set({ last_seen_at: now })
      .where(and(eq(visits.id, visit.id), lt(visits.last_seen_at, fiveMinutesAgo)));
  return { id: visit.id, hasSamples: visit.samples_at !== null };
}

/** The visitor's number, made now if they are new. Only in an action or a route. */
export async function ensureVisit(): Promise<{ id: string; hasSamples: boolean }> {
  const known = await currentVisit();
  if (known) return known;
  const id = randomUUID();
  await getDb().insert(visits).values({ id });
  (await cookies()).set(COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: isOnline(getEnv()),
    path: "/",
    maxAge: TWO_DAYS_S,
  });
  return { id, hasSamples: false };
}
