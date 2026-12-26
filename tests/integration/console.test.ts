import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { getPerson, openOwnerLink, sendOwnerLink, signOutOwner } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  crmLinks,
  emails,
  leads,
  pipelineRuns,
  replyDrafts,
  stepRuns,
  users,
  visits,
} from "@/lib/db/schema";
import { copySamples } from "@/lib/demo/seed";
import {
  allLeads,
  callList,
  emailList,
  isMailOnTheWay,
  leadDetail,
  oneEmail,
  stoppedCount,
  stoppedList,
} from "@/lib/leads/queries";
import { buildTrack, shortReason } from "@/lib/leads/track";
import type { Person } from "@/lib/people";
import { newLead, work } from "./helpers";
import { services } from "./services";

const jar = vi.hoisted(() => new Map<string, string>());
const fakeHeaders = vi.hoisted(() => () => ({
  headers: () =>
    Promise.resolve(
      new Headers({ cookie: [...jar].map(([name, value]) => `${name}=${value}`).join("; ") }),
    ),
  cookies: () =>
    Promise.resolve({
      get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
      set: (name: string, value: string, options?: { maxAge?: number }) =>
        void (options?.maxAge === 0 ? jar.delete(name) : jar.set(name, encodeURIComponent(value))),
    }),
}));
vi.mock("next/headers", fakeHeaders);
vi.mock("next/headers.js", fakeHeaders);

const OWNER: Person = { role: "owner" };
const MINE = "aaaaaaaa-0000-4000-8000-000000000000";
const THEIRS = "bbbbbbbb-0000-4000-8000-000000000000";
const ME: Person = { role: "demo", visitId: MINE };
beforeEach(() => jar.clear());

describe("the owner's sign-in", () => {
  const token = () => {
    const [mail] = [...services.mails.values()];
    return /token=([\w%-]+)/.exec(mail?.text ?? "")?.[1] ?? "";
  };

  test("a link by email, to the owner's address only, that works once", async () => {
    await sendOwnerLink(["somebody", "example.com"].join("@"));
    expect(services.mails.size).toBe(0);
    expect(await getDb().select().from(users)).toEqual([]);

    await sendOwnerLink(["OWNER", "example.com"].join("@"));
    expect([...services.mails.values()]).toMatchObject([{ to: ["owner@example.com"] }]);
    expect(await getPerson()).toBeNull();
    expect(await openOwnerLink("made-up")).toBe(false);
    expect(await openOwnerLink(token())).toBe(true);
    expect(await getPerson()).toEqual({ role: "owner" });

    await signOutOwner();
    expect(await getPerson()).toBeNull();
    expect(await openOwnerLink(token())).toBe(false);
  });

  test("a made-up visit is nobody", async () => {
    jar.set("hr_visit", MINE);
    expect(await getPerson()).toBeNull();
    await getDb().insert(visits).values({ id: MINE });
    expect(await getPerson()).toEqual(ME);
  });
});

describe("who sees what", () => {
  beforeEach(async () => {
    const db = getDb();
    await db.insert(visits).values([{ id: MINE }, { id: THEIRS }]);
    await db.transaction((tx) => copySamples(tx, MINE));
    await db.transaction((tx) => copySamples(tx, THEIRS));
  });

  test("a visitor sees their own copy in every list, and nothing of anybody else", async () => {
    const [foreign] = await getDb().select().from(leads).where(eq(leads.visit_id, THEIRS));
    const [mail] = await getDb().select().from(emails).where(eq(emails.lead_id, foreign!.id));
    expect(await leadDetail(ME, foreign!.id)).toBeNull();
    expect(await oneEmail(ME, mail!.id)).toBeNull();
    expect(await leadDetail(ME, "not-a-number")).toBeNull();

    const all = await allLeads(ME, "all", 1);
    expect(all.rows.every(({ visit_id }) => visit_id === MINE)).toBe(true);
    expect(await stoppedCount(ME)).toBe(1);
    expect((await stoppedList(ME)).map(({ lead }) => lead.visit_id)).toEqual([MINE]);
    const mails = await emailList(ME, null, 1);
    const ids = new Set(all.rows.map(({ id }) => id));
    for (const { id } of mails.rows) expect(ids.has((await oneEmail(ME, id))!.lead.id)).toBe(true);
  });

  test("the owner sees real requests, not the visitors' copies of the samples", async () => {
    expect((await allLeads(OWNER, "all", 1)).total).toBe(0);
    const { leadId } = await newLead("L-01", { visitId: THEIRS });
    expect((await allLeads(OWNER, "all", 1)).rows.map(({ id }) => id)).toEqual([leadId]);
  });

  test("the emails page knows that a visitor's own request is still being worked on", async () => {
    expect(await isMailOnTheWay(ME)).toBe(false);
    const { leadId } = await newLead("L-01", { visitId: MINE });
    await getDb()
      .insert(pipelineRuns)
      .values({ lead_id: leadId, trigger: "submit", step: "all" })
      .onConflictDoNothing();
    expect(await isMailOnTheWay(ME)).toBe(true);
    expect(await isMailOnTheWay({ role: "demo", visitId: THEIRS })).toBe(false);
    await getDb()
      .update(pipelineRuns)
      .set({ status: "succeeded" })
      .where(eq(pipelineRuns.lead_id, leadId));
    expect(await isMailOnTheWay(ME)).toBe(false);
  });

  test("the best lead is first, and every filter finds its leads", async () => {
    const list = await callList(ME);
    expect(list.map(({ lead }) => lead.name.split(" ")[0])).toEqual([
      "Daniel",
      "Luis",
      "Priya",
      "Sofia",
      "Marcus",
      "Nora",
      "Paul",
    ]);
    expect((await allLeads(ME, "waiting", 1)).total).toBe(7);
    const away = await allLeads(ME, "away", 1);
    expect(away.total).toBeGreaterThan(0);
    expect(away.rows.every(({ in_area, band }) => !in_area && band !== "spam")).toBe(true);
    const spam = await allLeads(ME, "spam", 1);
    expect(spam.total).toBeGreaterThan(0);
    expect(spam.rows.every(({ band }) => band === "spam")).toBe(true);
    expect((await allLeads(ME, "running", 1)).total).toBe(0);
  });

  test("a sample is never said to be in the CRM", async () => {
    expect(await getDb().select().from(crmLinks)).toEqual([]);
    for (const { id } of (await allLeads(ME, "all", 1)).rows) {
      const track = buildTrack((await leadDetail(ME, id))!, "HubSpot");
      expect(JSON.stringify(track)).not.toContain("One contact");
    }
  });

  test("every try is on the track, with the time and what happened", async () => {
    const priya = (await callList(ME)).find(({ lead }) => lead.name.startsWith("Priya"))!;
    const crm = buildTrack((await leadDetail(ME, priya.lead.id))!, "HubSpot")[2]!;
    expect(crm.title).toBe("HubSpot: worked on try 3");
    expect(crm.tries.map(({ words }) => words)).toEqual(["No answer", "No answer", "Saved"]);
    expect(crm.lines).toEqual(["Error 503 twice. A recorded example, not in the CRM."]);
  });
});

test("the track follows a request from the form to the reply", async () => {
  const { leadId, runId } = await newLead("L-01");
  const track = async () => buildTrack((await leadDetail(OWNER, leadId))!, "HubSpot");
  const states = async () => (await track()).map(({ state }) => state);
  // Nothing has begun, so nothing says that it is running.
  expect(await states()).toEqual(["done", "next", "next", "next", "next", "next"]);
  expect((await track()).map(({ lines }) => lines.at(-1)).slice(1, 4)).toEqual([
    "Starting",
    "After the score",
    "After the score",
  ]);
  const begin = (step: "score" | "crm_sync", status: "started" | "failed" | "succeeded") =>
    getDb()
      .insert(stepRuns)
      .values({
        lead_id: leadId,
        run_id: runId,
        step,
        attempt: 1,
        status,
        error_code: status === "failed" ? "HUBSPOT_503" : null,
      })
      .onConflictDoUpdate({
        target: [stepRuns.run_id, stepRuns.step, stepRuns.attempt],
        set: { status },
      });
  await begin("score", "started");
  expect(await states()).toEqual(["done", "running", "next", "next", "next", "next"]);
  await begin("score", "succeeded");
  await begin("crm_sync", "failed");
  const crm = (await track())[2]!;
  expect(crm).toMatchObject({ state: "next", lines: ["Trying again soon"] });
  expect(crm.tries).toHaveLength(1);
  await getDb().delete(stepRuns);
  await work({ leadId, runId, step: "all" });
  expect(await states()).toEqual(["done", "done", "done", "done", "you", "next"]);
  expect((await track())[2]!.lines).toEqual(["One contact, one deal."]);
  await getDb().update(replyDrafts).set({ status: "sent" });
  expect(await states()).toEqual(["done", "done", "done", "done", "done", "done"]);
});

/** Waits until somebody stands in line for a lock. */
async function somebodyWaits() {
  for (let i = 0; i < 200; i++) {
    const { rows } = await getDb().execute(
      sql`select 1 from pg_locks where not granted and database = (select oid from pg_database where datname = current_database())`,
    );
    if (rows.length > 0) return;
    await new Promise((done) => setTimeout(done, 10));
  }
  throw new Error("Nobody waited");
}

test("while the CRM step ends, a real request never looks like a recorded example", async () => {
  const { leadId, runId } = await newLead("L-01");
  const db = getDb();
  await db.insert(stepRuns).values({
    lead_id: leadId,
    run_id: runId,
    step: "crm_sync",
    attempt: 1,
    status: "started",
  });
  const crm = async () => buildTrack((await leadDetail(OWNER, leadId))!, "HubSpot")[2]!;
  let reading: ReturnType<typeof crm>;
  // The page is being read at the very moment in which the step writes down its end.
  await db.transaction(async (tx) => {
    await tx.execute(sql`lock table step_runs in access exclusive mode`);
    reading = crm();
    await somebodyWaits();
    await tx
      .insert(crmLinks)
      .values({ lead_id: leadId, provider: "hubspot", contact_id: "1", deal_id: "2" });
    await tx.update(stepRuns).set({ status: "succeeded" }).where(eq(stepRuns.lead_id, leadId));
  });
  expect(await reading!).toMatchObject({ state: "running", lines: ["Saving"] });
  expect(await crm()).toMatchObject({ state: "done", lines: ["One contact, one deal."] });
  await db.delete(crmLinks);
  expect((await crm()).lines).toEqual(["Saved."]);
});

test("a stopped step that was asked for again says so before the queue begins", async () => {
  await getDb().insert(visits).values({ id: MINE });
  await getDb().transaction((tx) => copySamples(tx, MINE));
  const [marcus] = await getDb().select().from(leads).where(eq(leads.name, "Marcus Bell"));
  const crm = async () => buildTrack((await leadDetail(ME, marcus!.id))!, "HubSpot")[2]!;
  expect(await crm()).toMatchObject({ state: "failed", title: "HubSpot: stopped" });
  const [run] = await getDb()
    .insert(pipelineRuns)
    .values({ lead_id: marcus!.id, trigger: "rerun", step: "crm_sync" })
    .returning();
  expect(await crm()).toMatchObject({ state: "next", title: "HubSpot", lines: ["Starting"] });
  await work({ leadId: marcus!.id, runId: run!.id, step: "crm_sync" });
  expect(await crm()).toMatchObject({ state: "done", lines: ["One contact, one deal."] });
  expect(await stoppedCount(ME)).toBe(0);
});

test("outside the area the track says why nothing was drafted", async () => {
  const { leadId, runId } = await newLead("L-18");
  await work({ leadId, runId, step: "all" });
  const track = buildTrack((await leadDetail(OWNER, leadId))!, "HubSpot");
  expect(track.map(({ state }) => state)).toEqual([
    "done",
    "done",
    "done",
    "skipped",
    "skipped",
    "skipped",
  ]);
  expect(track[3]!.lines).toEqual(["Outside your area"]);
});

test.each([
  ["HUBSPOT_503", "No answer"],
  ["HUBSPOT_TIMEOUT", "No answer"],
  ["HUBSPOT_429", "Too busy"],
  ["HUBSPOT_401", "Key refused"],
  ["HUBSPOT_400", "Refused"],
  ["UNEXPECTED", "Failed"],
])("%s reads as %s", (code, words) => expect(shortReason(code)).toBe(words));
