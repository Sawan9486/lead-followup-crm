import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";
import * as ai from "@/lib/ai";
import { getDb } from "@/lib/db";
import { externalCalls, leads, pipelineRuns, visits } from "@/lib/db/schema";
import { stoppedWords } from "@/lib/leads/stopped-words";
import { inngest } from "@/lib/pipeline/client";
import { startRun } from "@/lib/pipeline/start";
import { sweep } from "@/lib/pipeline/sweep";
import { Trouble } from "@/lib/trouble";
import { newLead, recordOf, work } from "./helpers";
import { services } from "./services";

const send = vi.spyOn(inngest, "send");
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  send.mockReset();
  send.mockResolvedValue({ ids: ["x"] });
});

const oneOfEach = () => {
  expect(services.store.contacts.size).toBe(1);
  expect(services.store.deals.size).toBe(1);
  expect(services.links.size).toBe(1);
};
const rerun = async (leadId: string, step: "crm_sync" | "score" | "draft_reply" | "ack_email") => {
  const run = await startRun(leadId, "rerun", step);
  if (run.ok) await work({ leadId, runId: run.runId, step });
  return run;
};

test("a hot lead: scored, saved, thanked, drafted, and the owner knows", async () => {
  const lead = await newLead("L-01");
  await work(lead);
  const record = await recordOf(lead.leadId);
  expect(record.lead).toMatchObject({
    status: "awaiting_approval",
    score: 91,
    band: "hot",
    job: "1926 kitchen, wall opened",
    place: "Platt Park",
    next_step: "Approve the reply, book a visit",
  });
  expect(record.drafts).toHaveLength(1);
  expect(record.drafts[0]!.body).toMatch(/^Hi Alex,/);
  oneOfEach();
  const [contact] = services.store.contacts.values();
  const [deal] = services.store.deals.values();
  expect(contact!.properties).toMatchObject({
    firstname: "Alex",
    email: "alex+demo-house@example.com",
  });
  expect(deal!.properties).toMatchObject({
    hr_lead_id: lead.leadId,
    hr_fit_score: "91",
    dealstage: "appointmentscheduled",
  });
  expect(
    record.emails.map(({ kind, status, intended_to }) => [kind, status, intended_to]).toSorted(),
  ).toEqual([
    ["ack", "outbox", "alex@example.com"],
    ["owner_alert", "sent", "Kari"],
  ]);
  // The only real email goes to the owner's address from the settings.
  expect([...services.mails.values()].map(({ to }) => to)).toEqual([["owner@example.com"]]);
  const [run] = await getDb().select().from(pipelineRuns);
  expect(run!.status).toBe("succeeded");
});

test("spam: scored and thanked, nothing else", async () => {
  const lead = await newLead("L-25");
  await work(lead);
  const record = await recordOf(lead.leadId);
  expect(record.lead.status).toBe("spam");
  for (const step of ["crm_sync", "draft_reply", "notify_owner"])
    expect(record.tries(step)).toEqual(["spam"]);
  expect(services.calls).toEqual([]);
});

test("outside the area: scored, saved, thanked, no reply drafted", async () => {
  const lead = await newLead("L-18");
  await work(lead);
  const record = await recordOf(lead.leadId);
  expect(record.lead).toMatchObject({ status: "closed", band: "cold", score: 30 });
  expect(record.tries("draft_reply")).toEqual(["out_of_area"]);
  expect(record.drafts).toEqual([]);
  expect(record.emails.map(({ kind }) => kind)).toEqual(["ack"]);
  oneOfEach();
});

test("the draft that repeats the client's sum is held back", async () => {
  const lead = await newLead("L-04");
  await work(lead);
  const { drafts } = await recordOf(lead.leadId);
  expect(drafts[0]!.status).toBe("blocked");
  await rerun(lead.leadId, "draft_reply");
  const after = (await recordOf(lead.leadId)).drafts;
  expect(after.map(({ status }) => status)).toEqual(["discarded", "awaiting_approval"]);
});

describe("exactly one contact and one deal", () => {
  test("when the CRM fails twice and then works", async () => {
    services.fail(/deals\/batch\/upsert/, 503, 503);
    const lead = await newLead();
    await work(lead);
    const record = await recordOf(lead.leadId);
    expect(record.tries("crm_sync")).toEqual(["HUBSPOT_503", "HUBSPOT_503", "succeeded"]);
    expect(record.lead.status).toBe("awaiting_approval");
    oneOfEach();
  });

  test.each(["contacts", "deals"])(
    "when the answer gets lost after the %s were saved",
    async (kind) => {
      services.fail(new RegExp(`${kind}/batch/upsert`), "lost_answer");
      const lead = await newLead();
      await work(lead);
      expect((await recordOf(lead.leadId)).tries("crm_sync")).toEqual([
        "HUBSPOT_OFFLINE",
        "succeeded",
      ]);
      oneOfEach();
    },
  );

  test("when the same event is delivered twice, at the same moment", async () => {
    const lead = await newLead();
    await Promise.all([work(lead), work(lead)]);
    oneOfEach();
    const record = await recordOf(lead.leadId);
    expect(record.drafts).toHaveLength(1);
    expect(record.emails.map(({ kind }) => kind).toSorted()).toEqual(["ack", "owner_alert"]);
    expect(services.mails.size).toBe(1);
    expect(record.stopped).toEqual([]);
  });

  test("when it is delivered again an hour later", async () => {
    const lead = await newLead();
    await work(lead);
    const calls = services.calls.length;
    await work(lead);
    expect(services.calls).toHaveLength(calls);
    oneOfEach();
  });

  test("when two people run the step again at once", async () => {
    const lead = await newLead();
    await work(lead);
    const runs = await Promise.all([
      rerun(lead.leadId, "crm_sync"),
      rerun(lead.leadId, "crm_sync"),
    ]);
    expect(runs.filter(({ ok }) => ok)).toHaveLength(1);
    expect(runs).toContainEqual({ ok: false, why: "running" });
    oneOfEach();
  });

  test("when two different steps save at once", async () => {
    const lead = await newLead();
    await work(lead);
    await getDb().update(leads).set({ job: "Something new" });
    await Promise.all([rerun(lead.leadId, "crm_sync"), rerun(lead.leadId, "score")]);
    oneOfEach();
    expect((await recordOf(lead.leadId)).lead.status).toBe("awaiting_approval");
  });

  test("when somebody deleted the deal over there", async () => {
    const lead = await newLead();
    await work(lead);
    services.store.deals.clear();
    await rerun(lead.leadId, "crm_sync");
    expect(services.store.deals.size).toBe(1);
  });
});

test("two visitors with the same sample don't touch each other's records", async () => {
  const [a, b] = ["a", "b"].map((letter) => `${letter.repeat(8)}-0000-4000-8000-000000000000`);
  await getDb()
    .insert(visits)
    .values([{ id: a! }, { id: b! }]);
  const first = await newLead("L-01", { visitId: a!, name: "Alex Moreno" });
  const second = await newLead("L-01", { visitId: b!, name: "Kim Tanaka" });
  await work(first);
  await work(second);
  expect(services.store.contacts.size).toBe(2);
  expect(services.store.deals.size).toBe(2);
  const before = await recordOf(second.leadId);
  const deal = () =>
    structuredClone(
      [...services.store.deals.values()].find(
        (item) => item.properties.hr_lead_id === second.leadId,
      ),
    );
  const dealBefore = deal();
  await rerun(first.leadId, "score");
  await rerun(first.leadId, "crm_sync");
  expect(deal()).toEqual(dealBefore);
  const after = await recordOf(second.leadId);
  expect(after.lead).toEqual(before.lead);
  expect(
    [...services.store.contacts.values()].map(({ properties }) => properties.firstname),
  ).toEqual(["Alex", "Kim"]);
});

test("a field that HubSpot doesn't have is named in words, not as JSON", async () => {
  // The form of the real answer: a sentence, then a JSON list inside the same text.
  const problem = (name: string) => ({
    isValid: false,
    message: `Property "${name}" does not exist`,
    error: "PROPERTY_DOESNT_EXIST",
    name,
    localizedErrorMessage: `Property "${name}" does not exist`,
    portalId: 123456789,
  });
  services.fail(/deals/, {
    status: 400,
    message: `Property values were not valid: ${JSON.stringify([problem("hr_next_step"), problem("hr_timeline")])}`,
  });
  const lead = await newLead();
  await work(lead);
  const { tries, stopped } = await recordOf(lead.leadId);
  expect(tries("crm_sync")).toEqual(["HUBSPOT_NO_FIELD_400"]);
  expect(stopped[0]!.error_message).toBe(
    'HubSpot refused it (400): Property "hr_next_step" does not exist. Property "hr_timeline" does not exist',
  );
  expect(stoppedWords(stopped[0]!, "HubSpot")).toBe(
    "A field is missing in HubSpot. Run the setup again, then run this step again.",
  );
});

test("a wrong field stops the step at once, everything else goes on, and it can run again", async () => {
  services.fail(/contacts/, {
    status: 400,
    message: "Property values were not valid: hr_project_type",
  });
  const lead = await newLead();
  await work(lead);
  const record = await recordOf(lead.leadId);
  expect(record.tries("crm_sync")).toEqual(["HUBSPOT_400"]);
  expect(record.lead.status).toBe("needs_attention");
  expect(record.stopped).toMatchObject([{ step: "crm_sync", attempts: 1, resolved_at: null }]);
  expect(record.stopped[0]!.error_message).toContain("hr_project_type");
  expect(record.drafts).toHaveLength(1);
  expect(record.emails).toHaveLength(2);

  await rerun(lead.leadId, "crm_sync");
  const after = await recordOf(lead.leadId);
  expect(after.stopped).toMatchObject([{ resolution: "ran_again" }]);
  expect(after.lead.status).toBe("awaiting_approval");
  oneOfEach();
});

test("with the CRM down for good the thank-you email still goes out, once", async () => {
  services.fail(/./, ...Array<503>(20).fill(503));
  // The owner's alert goes through the same pretend network, so look at a warm lead.
  const lead = await newLead("L-11");
  await work(lead);
  const record = await recordOf(lead.leadId);
  expect(record.tries("crm_sync")).toHaveLength(5);
  expect(record.stopped).toMatchObject([{ step: "crm_sync", attempts: 5 }]);
  expect(record.emails.map(({ kind }) => kind)).toEqual(["ack"]);
});

test("being asked to slow down is respected", async () => {
  services.fail(/deals\/batch/, 429);
  const lead = await newLead();
  await work(lead);
  expect((await recordOf(lead.leadId)).tries("crm_sync")).toEqual(["HUBSPOT_429", "succeeded"]);
  const calls = await getDb()
    .select()
    .from(externalCalls)
    .where(eq(externalCalls.http_status, 429));
  expect(calls).toMatchObject([{ operation: "Save the deal", ok: false, retryable: true }]);
});

test("without a score the lead is still in the CRM, and scoring again does the rest", async () => {
  const broken = vi
    .spyOn(ai, "getAi")
    .mockRejectedValue(
      new Trouble("AI_KEY", "Claude didn’t accept our key.", { retryable: false }),
    );
  const lead = await newLead();
  await work(lead);
  const record = await recordOf(lead.leadId);
  expect(record.lead).toMatchObject({ status: "needs_attention", score: null });
  oneOfEach();
  expect(record.drafts).toEqual([]);
  broken.mockRestore();
  await rerun(lead.leadId, "score");
  const after = await recordOf(lead.leadId);
  expect(after.lead).toMatchObject({ status: "awaiting_approval", score: 91 });
  expect(after.drafts).toHaveLength(1);
  oneOfEach();
});

describe("work that was left behind", () => {
  const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);
  const age = (runId: string, minutes: number) =>
    getDb()
      .update(pipelineRuns)
      .set({ started_at: minutesAgo(minutes) })
      .where(eq(pipelineRuns.id, runId));

  test("is handed to the queue again under the same number", async () => {
    send.mockRejectedValueOnce(new Error("down"));
    const lead = await newLead();
    expect(await sweep()).toEqual({ sent: 0, closed: 0 });
    await age(lead.runId, 5);
    send.mockClear();
    expect(await sweep()).toEqual({ sent: 1, closed: 0 });
    expect(send.mock.calls[0]?.[0]).toMatchObject({ id: `lead.work:${lead.runId}`, data: lead });
  });

  test("after half an hour it goes on the list and can be run again", async () => {
    const lead = await newLead();
    await age(lead.runId, 40);
    expect(await sweep()).toEqual({ sent: 0, closed: 1 });
    const record = await recordOf(lead.leadId);
    expect(record.lead.status).toBe("needs_attention");
    expect(record.stopped.map(({ step }) => step).toSorted()).toEqual(["ack_email", "score"]);
    await rerun(lead.leadId, "score");
    await rerun(lead.leadId, "ack_email");
    expect((await recordOf(lead.leadId)).lead.status).toBe("awaiting_approval");
  });
});

test("cleaning up deletes only our own records of copies that are gone", async () => {
  const { getCrm } = await import("@/lib/crm");
  const id = (n: number) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
  await getDb()
    .insert(visits)
    .values([{ id: id(1) }, { id: id(2) }]);
  await work(await newLead("L-01", { visitId: id(1) }));
  await work(await newLead("L-01", { visitId: id(2) }));
  services.store.contacts.set("1", { id: "1", properties: { email: "real@example.com" } });
  services.store.contacts.set("2", {
    id: "2",
    properties: { email: "b@example.com", hr_demo_copy: "something else" },
  });
  const removed = await getCrm().removeOld(
    (owner) => owner === "demo-000000020000",
    Date.now() + 60_000,
  );
  expect(removed).toBe(2);
  expect(services.store.deals.size).toBe(1);
  expect(
    [...services.store.contacts.values()].map(({ properties }) => properties.email).toSorted(),
  ).toEqual(["alex+demo-000000020000@example.com", "b@example.com", "real@example.com"]);
});
