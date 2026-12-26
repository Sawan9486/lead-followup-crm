import { expect, test, vi } from "vitest";
import { getCrm } from "@/lib/crm";
import { listPipelines } from "@/lib/crm/gohighlevel";
import { getDb } from "@/lib/db";
import { crmLinks, visits } from "@/lib/db/schema";
import { startRun } from "@/lib/pipeline/start";
import { inngest } from "@/lib/pipeline/client";
import { newLead, recordOf, work } from "./helpers";
import { services } from "./services";

// The one setting that chooses the CRM. Everything else is the same app.
vi.hoisted(() => {
  Object.assign(process.env, {
    CRM_PROVIDER: "gohighlevel",
    GOHIGHLEVEL_TOKEN: "test",
    GOHIGHLEVEL_LOCATION_ID: "loc",
    GOHIGHLEVEL_PIPELINE_ID: "p1",
    GOHIGHLEVEL_STAGE_ID: "s1",
    GOHIGHLEVEL_BASE_URL: "https://services.leadconnectorhq.com",
  });
});
vi.spyOn(inngest, "send").mockResolvedValue({ ids: ["x"] });
const { level } = services;
const sizes = () => Object.values(level).map(({ size }) => size);

test("a lead becomes one contact, one opportunity and one note", async () => {
  const lead = await newLead();
  await work(lead);
  expect(sizes()).toEqual([1, 1, 1]);
  const [contact] = level.contacts.values();
  const [opportunity] = level.opportunities.values();
  const [note] = level.notes.values();
  expect(contact).toMatchObject({
    email: "alex+demo-house@example.com",
    firstName: "Alex",
    tags: ["lead-followup", "demo-house", "lead-hot"],
  });
  expect(opportunity).toMatchObject({
    contactId: contact!.id,
    status: "open",
    monetaryValue: 50000,
  });
  expect(note!.body).toContain("Score 91 of 100");
  expect((await recordOf(lead.leadId)).lead.status).toBe("awaiting_approval");
  expect(services.store.contacts.size).toBe(0);
  expect(await getDb().select().from(crmLinks)).toMatchObject([
    { provider: "gohighlevel", deal_id: opportunity!.id },
  ]);
});

test.each(["contacts/upsert", "opportunities/upsert", "POST .*notes"])(
  "still one of each when the answer to %s gets lost, and when it fails twice",
  async (path) => {
    services.fail(new RegExp(path), "lost_answer", 503, 503);
    const lead = await newLead();
    await work(lead);
    expect(sizes()).toEqual([1, 1, 1]);
    expect((await recordOf(lead.leadId)).lead.status).toBe("awaiting_approval");
  },
);

test("running it again keeps the stage somebody moved it to, and makes it anew if deleted", async () => {
  const lead = await newLead();
  await work(lead);
  const [opportunity] = level.opportunities.values();
  opportunity!.pipelineStageId = "won";
  const again = async () => {
    const run = await startRun(lead.leadId, "rerun", "crm_sync");
    if (run.ok) await work({ leadId: lead.leadId, runId: run.runId, step: "crm_sync" });
  };
  await again();
  expect(opportunity!.pipelineStageId).toBe("won");
  level.opportunities.clear();
  await again();
  expect(sizes()).toEqual([1, 1, 1]);
});

test("the nightly cleaning removes only what the app made for visits that are over", async () => {
  const visitId = "aaaaaaaa-0000-4000-8000-000000000000";
  await getDb().insert(visits).values({ id: visitId });
  await work(await newLead("L-01", { visitId }));
  await work(await newLead());
  const real = { id: "real", email: "demo-lover@example.com", tags: [] };
  level.contacts.set("real", real);
  level.contacts.set("tagless", {
    ...real,
    id: "tagless",
    email: "x+demo-aaaaaaaaaaaa@example.com",
  });
  expect(await getCrm().removeOld((mark) => mark === "demo-house", Date.now() + 20_000)).toBe(1);
  expect([...level.contacts.values()].map(({ email }) => email).toSorted()).toEqual([
    "alex+demo-house@example.com",
    "demo-lover@example.com",
    "x+demo-aaaaaaaaaaaa@example.com",
  ]);
  expect(level.opportunities.size).toBe(1);
});

test("the setup shows which numbers to choose from", async () => {
  expect(
    await listPipelines({
      token: "test",
      baseUrl: "https://services.leadconnectorhq.com",
      locationId: "loc",
    }),
  ).toEqual([{ id: "p1", name: "Remodels", stages: [{ id: "s1", name: "New" }] }]);
});
