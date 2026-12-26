import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { getDb } from "@/lib/db";
import { auditLog, leads, stoppedSteps, visits } from "@/lib/db/schema";
import { approveReply, discardReply, dismissStopped, notSpam, runAgain } from "@/lib/leads/work";
import type { Person } from "@/lib/people";
import { inngest, type LeadWork } from "@/lib/pipeline/client";
import { newLead, recordOf, work } from "./helpers";
import { services } from "./services";

const OWNER: Person = { role: "owner" };
const visitId = "aaaaaaaa-0000-4000-8000-000000000000";
const VISITOR: Person = { role: "demo", visitId };
const STRANGER: Person = { role: "demo", visitId: "bbbbbbbb-0000-4000-8000-000000000000" };

const send = vi.spyOn(inngest, "send");
let queue: LeadWork[] = [];
/** Does the work that was handed to the queue. */
const runQueue = async () => {
  for (const item of queue.splice(0)) await work(item);
};
beforeEach(async () => {
  queue = [];
  send.mockReset();
  send.mockImplementation((event) => {
    queue.push((event as { data: LeadWork }).data);
    return Promise.resolve({ ids: ["x"] });
  });
  await getDb()
    .insert(visits)
    .values([{ id: visitId }]);
});
const ready = async (sample = "L-01") => {
  const { leadId } = await newLead(sample, { visitId });
  await runQueue();
  const { drafts } = await recordOf(leadId);
  return { leadId, draft: drafts.at(-1)! };
};
const inputOf = (draft: { id: string; subject: string; body: string }) => ({
  draftId: draft.id,
  subject: draft.subject,
  body: draft.body,
});

test("approving sends the reply to the outbox, to the person who asked, once", async () => {
  const { leadId, draft } = await ready();
  const results = await Promise.all([
    approveReply(VISITOR, leadId, inputOf(draft)),
    approveReply(VISITOR, leadId, inputOf(draft)),
  ]);
  expect(results.filter(({ ok }) => ok)).toHaveLength(1);
  await runQueue();
  const record = await recordOf(leadId);
  expect(record.lead.status).toBe("replied");
  const replies = record.emails.filter(({ kind }) => kind === "reply");
  expect(replies).toMatchObject([
    { intended_to: "alex@example.com", status: "outbox", delivered: false },
  ]);
  expect(record.drafts.at(-1)).toMatchObject({ status: "sent", edited: false });
  // The only mail that left is the alert to the owner.
  expect([...services.mails.values()].map(({ to }) => to)).toEqual([["owner@example.com"]]);
  expect(await approveReply(VISITOR, leadId, inputOf(draft))).toMatchObject({ ok: false });
});

test("a changed reply is checked again before it can go", async () => {
  const { leadId, draft } = await ready("L-04");
  expect(draft.status).toBe("blocked");
  const refused = await approveReply(VISITOR, leadId, inputOf(draft));
  expect(refused).toMatchObject({ ok: false });
  expect(
    (refused as { checks: { check: string; passed: boolean }[] }).checks.find(
      ({ passed }) => !passed,
    )?.check,
  ).toBe("prices");
  const body = draft.body.replace("$90,000", "$95,000");
  expect(await approveReply(VISITOR, leadId, { ...inputOf(draft), body })).toEqual({ ok: true });
  await runQueue();
  expect((await recordOf(leadId)).drafts.at(-1)).toMatchObject({ status: "sent", edited: true });
});

test("only the draft on the screen can be approved", async () => {
  const { leadId, draft } = await ready();
  await runAgain(VISITOR, leadId, "draft_reply");
  await runQueue();
  expect(await approveReply(VISITOR, leadId, inputOf(draft))).toMatchObject({ ok: false });
});

test("nobody else can see, approve, discard or run anything", async () => {
  const { leadId, draft } = await ready();
  const before = await recordOf(leadId);
  for (const result of [
    await approveReply(STRANGER, leadId, inputOf(draft)),
    await discardReply(STRANGER, leadId),
    await runAgain(STRANGER, leadId, "crm_sync"),
  ])
    expect(result).toEqual({ ok: false, message: "This lead isn’t here any more." });
  expect(queue).toEqual([]);
  expect((await recordOf(leadId)).lead).toEqual(before.lead);
});

test("outside the area the owner can write a reply", async () => {
  const { leadId } = await newLead("L-18");
  await runQueue();
  expect(await runAgain(OWNER, leadId, "draft_reply")).toMatchObject({ ok: false });
  const body = "Hi Alex,\n\nThanks for asking. Colorado Springs is too far for us, sorry.\n\nKari";
  expect(
    await approveReply(OWNER, leadId, { draftId: null, subject: "Your kitchen", body }),
  ).toEqual({ ok: true });
  await runQueue();
  const record = await recordOf(leadId);
  expect(record.lead.status).toBe("replied");
  expect(record.drafts).toMatchObject([{ source: "person", status: "sent" }]);
});

test("a discarded reply closes the lead, and another one can be written", async () => {
  const { leadId } = await ready();
  await discardReply(VISITOR, leadId);
  expect((await recordOf(leadId)).lead.status).toBe("closed");
  await runAgain(VISITOR, leadId, "draft_reply");
  await runQueue();
  expect((await recordOf(leadId)).lead.status).toBe("awaiting_approval");
});

test("when the queue is down the reply stays where it was", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const { leadId, draft } = await ready();
  send.mockRejectedValueOnce(new Error("down"));
  expect(await approveReply(VISITOR, leadId, inputOf(draft))).toMatchObject({ ok: false });
  const record = await recordOf(leadId);
  expect(record.drafts.at(-1)!.status).toBe("awaiting_approval");
  expect(record.lead.status).toBe("awaiting_approval");
  expect(await approveReply(VISITOR, leadId, inputOf(draft))).toEqual({ ok: true });
});

describe("only the owner", () => {
  test("takes a stopped step off the list", async () => {
    services.fail(/contacts/, { status: 400, message: "no" });
    const { leadId } = await ready();
    const [stopped] = await getDb().select().from(stoppedSteps);
    expect(await dismissStopped(VISITOR, stopped!.id)).toMatchObject({ ok: false });
    expect((await recordOf(leadId)).lead.status).toBe("needs_attention");
    expect(await dismissStopped(OWNER, stopped!.id)).toEqual({ ok: true });
    expect((await recordOf(leadId)).lead.status).toBe("awaiting_approval");
  });

  test("says that something isn't spam", async () => {
    const { leadId } = await newLead("L-27", { zip: "80210", message: "asdf asdf asdf test" });
    await runQueue();
    await getDb().update(leads).set({ band: "spam", status: "spam" }).where(eq(leads.id, leadId));
    expect(await notSpam(VISITOR, leadId)).toMatchObject({ ok: false });
    expect(await notSpam(OWNER, leadId)).toEqual({ ok: true });
    await runQueue();
    expect((await recordOf(leadId)).lead).toMatchObject({
      status: "awaiting_approval",
      not_spam: true,
    });
    expect(await getDb().select().from(auditLog)).toMatchObject([
      { actor: "owner", action: "lead.not_spam" },
    ]);
  });
});
