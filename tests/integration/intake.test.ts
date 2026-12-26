import { eq } from "drizzle-orm";
import { beforeEach, expect, test, vi } from "vitest";
import { getDb } from "@/lib/db";
import { leads, pipelineRuns, visits } from "@/lib/db/schema";
import type { LeadInput } from "@/lib/leads/form";
import { receiveLead } from "@/lib/leads/intake";
import { inngest } from "@/lib/pipeline/client";

const input: LeadInput = {
  project: "kitchen",
  zip: "80210",
  budget: "50k_100k",
  timeline: "1_3_months",
  message: "We would like a new kitchen in our bungalow.",
  name: "Alex Moreno",
  email: "alex@example.com",
  phone: "",
  contact: "email",
  consent: "yes",
};
const send = vi.spyOn(inngest, "send");
const person = { visitId: null, robot: null } as const;

beforeEach(() => {
  send.mockReset();
  send.mockResolvedValue({ ids: ["x"] });
});

test("a request is stored, then handed to the queue under the run's own number", async () => {
  const received = await receiveLead(input, person);
  const [lead] = await getDb().select().from(leads);
  const [run] = await getDb().select().from(pipelineRuns);
  expect(lead).toMatchObject({
    reference: received.reference,
    status: "processing",
    in_area: true,
  });
  expect(send.mock.calls[0]?.[0]).toMatchObject({
    id: `lead.work:${run!.id}`,
    data: { leadId: lead!.id, runId: run!.id },
  });
});

test("five clicks at the same moment make one request", async () => {
  const all = await Promise.all(Array.from({ length: 5 }, () => receiveLead(input, person)));
  expect(new Set(all.map(({ reference }) => reference)).size).toBe(1);
  expect(all.filter(({ duplicate }) => !duplicate)).toHaveLength(1);
  expect(await getDb().select().from(leads)).toHaveLength(1);
  expect(send).toHaveBeenCalledOnce();
});

test("two visitors who send the same sample get a request each", async () => {
  const [a, b] = ["1", "2"].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
  await getDb()
    .insert(visits)
    .values([{ id: a! }, { id: b! }]);
  const first = await receiveLead(input, { visitId: a!, robot: null });
  const second = await receiveLead(input, { visitId: b!, robot: null });
  expect(second.duplicate).toBe(false);
  expect(second.token).not.toBe(first.token);
});

test("the same text a day later is a new request", async () => {
  await receiveLead(input, person, new Date(Date.now() - 25 * 3_600_000));
  expect((await receiveLead(input, person)).duplicate).toBe(false);
});

test.each(["honeypot", "fill_time"] as const)(
  "a robot (%s) gets a friendly answer and goes no further",
  async (robot) => {
    const received = await receiveLead(input, { visitId: null, robot });
    expect(received.reference).toMatch(/^HR-/);
    const [lead] = await getDb().select().from(leads);
    expect(lead).toMatchObject({ status: "spam", band: "spam", spam_reason: robot });
    expect(send).not.toHaveBeenCalled();
  },
);

test("with the queue down the request is still safe", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  send.mockRejectedValue(new Error("down"));
  const received = await receiveLead(input, person);
  const [lead] = await getDb().select().from(leads).where(eq(leads.reference, received.reference));
  expect(lead?.status).toBe("received");
});
