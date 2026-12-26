import { eq, sql } from "drizzle-orm";
import { expect, test } from "vitest";
import { getDb } from "@/lib/db";
import { crmLinks, leads, visits } from "@/lib/db/schema";
import { openDemo, refreshHouse } from "@/lib/demo/open";
import { denver } from "@/lib/demo/seed";
import { settle } from "@/lib/leads/settle";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

test("a visitor gets one copy, also after two clicks at once", async () => {
  await getDb()
    .insert(visits)
    .values({ id: id(1) });
  await Promise.all([openDemo(id(1), "a"), openDemo(id(1), "a")]);
  expect(await openDemo(id(1), "a")).toBe("ready");
  const rows = await getDb().select().from(leads);
  expect(rows).toHaveLength(31);
  expect(rows.every(({ visit_id, is_sample }) => visit_id === id(1) && is_sample)).toBe(true);
  // Nothing says that these are in a CRM.
  expect(await getDb().select().from(crmLinks)).toEqual([]);
  expect(rows.find(({ name }) => name.startsWith("Priya"))?.reference).toMatch(/^HR-\d{4}-0042$/);
});

test("their states are the ones the records add up to", async () => {
  await refreshHouse();
  await refreshHouse();
  const before = await getDb().select().from(leads).orderBy(leads.seed_id);
  expect(before).toHaveLength(31);
  for (const { id: leadId } of before) await settle(leadId);
  const after = await getDb().select().from(leads).orderBy(leads.seed_id);
  expect(after.map(({ seed_id, status }) => [seed_id, status])).toEqual(
    before.map(({ seed_id, status }) => [seed_id, status]),
  );
});

test("one address can't make copies without end", async () => {
  const results: string[] = [];
  for (let n = 10; n < 21; n++) {
    await getDb()
      .insert(visits)
      .values({ id: id(n) });
    results.push(await openDemo(id(n), "greedy"));
  }
  expect(results.slice(0, 10).every((result) => result === "ready")).toBe(true);
  expect(results[10]).toBe("too_many");
  expect(
    await getDb()
      .select()
      .from(leads)
      .where(eq(leads.visit_id, id(20))),
  ).toEqual([]);

  // How much room ten copies take, tables and indexes together.
  await getDb().execute(sql`vacuum full`);
  const { rows } = await getDb().execute<{ kb: number }>(
    sql`select sum(pg_total_relation_size(relid))::int / 1024 as kb from pg_stat_user_tables`,
  );
  const each = Number(rows[0]!.kb) / 10;
  console.info(`one copy: ${each} KB`);
  expect(each).toBeLessThan(400);
}, 60_000);

test("times are Denver times, in summer and in winter", () => {
  expect(denver(new Date("2026-12-26T18:00:00Z"), 1, "20:47").toISOString()).toBe(
    "2026-12-26T03:47:06.000Z",
  );
  expect(denver(new Date("2026-07-10T18:00:00Z"), 1, "20:47").toISOString()).toBe(
    "2026-07-10T02:47:06.000Z",
  );
});
