import { eq, isNull } from "drizzle-orm";
import { expect, test, vi } from "vitest";
import { GET } from "@/app/api/cron/nightly/route";
import { getDb } from "@/lib/db";
import { leads, visits } from "@/lib/db/schema";
import { nightly } from "@/lib/demo/nightly";
import { inngest } from "@/lib/pipeline/client";
import { newLead, work } from "./helpers";
import { services } from "./services";

vi.spyOn(inngest, "send").mockResolvedValue({ ids: ["x"] });
const GONE = "aaaaaaaa-0000-4000-8000-000000000000";
const HERE = "bbbbbbbb-0000-4000-8000-000000000000";
const OLD = "cccccccc-0000-4000-8000-000000000000";
const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000);

test("the night deletes what visitors left, here and in the CRM, and nobody's visit under their feet", async () => {
  const db = getDb();
  await db.insert(visits).values([
    { id: GONE, last_seen_at: ago(2), created_at: ago(3) },
    { id: HERE, last_seen_at: ago(0.2), created_at: ago(3) },
    // Longer than a day is over, however often the page refreshes itself.
    { id: OLD, last_seen_at: ago(0), created_at: ago(25) },
  ]);
  for (const visitId of [GONE, HERE, OLD]) await work(await newLead("L-01", { visitId }));
  services.store.contacts.set("own", { id: "own", properties: { email: "real@example.com" } });
  expect(services.store.deals.size).toBe(3);

  expect(await nightly()).toMatchObject({ visits: 2, crm: 4 });
  expect((await db.select().from(visits)).map(({ id }) => id)).toEqual([HERE]);
  expect(await db.select().from(leads).where(eq(leads.visit_id, GONE))).toEqual([]);
  expect((await db.select().from(leads).where(isNull(leads.visit_id))).length).toBeGreaterThan(29);
  expect([...services.store.contacts.values()].map(({ properties }) => properties.email)).toEqual([
    "alex+demo-bbbbbbbb0000@example.com",
    "real@example.com",
  ]);
  expect(services.store.deals.size).toBe(1);

  // A second time it finds nothing to do.
  expect(await nightly()).toMatchObject({ visits: 0, crm: 0 });
});

test("with the CRM down the rest is still done", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await getDb()
    .insert(visits)
    .values({ id: GONE, last_seen_at: ago(2) });
  services.fail(/search/, 503);
  expect(await nightly()).toMatchObject({ visits: 1, crm: null });
});

test("only the schedule may start it", async () => {
  const ask = (authorization?: string) =>
    GET(
      new Request("http://localhost/api/cron/nightly", {
        headers: authorization ? { authorization } : {},
      }),
    );
  expect((await ask()).status).toBe(401);
  expect((await ask("Bearer wrong")).status).toBe(401);
  expect((await ask(`Bearer ${process.env.CRON_SECRET}`)).status).toBe(200);
});
