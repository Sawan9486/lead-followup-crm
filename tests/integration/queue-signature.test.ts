import { NextRequest } from "next/server";
import { expect, test, vi } from "vitest";
import { GET, POST, PUT } from "@/app/api/inngest/route";
import { getDb } from "@/lib/db";
import { stepRuns } from "@/lib/db/schema";
import { inngest } from "@/lib/pipeline/client";
import { newLead } from "./helpers";

// As online: a signing key, and no switch that turns signatures off.
vi.hoisted(() => {
  delete process.env.INNGEST_DEV;
  process.env.INNGEST_SIGNING_KEY = `signkey-prod-${"ab".repeat(32)}`;
  process.env.INNGEST_EVENT_KEY = "test-event-key";
});

test("the queue's address does nothing for a caller without its signature", async () => {
  vi.spyOn(inngest, "send").mockResolvedValue({ ids: ["x"] });
  const data = await newLead();
  const event = { name: "lead/work", data, id: "1", ts: Date.now() };
  const body = JSON.stringify({
    event,
    events: [event],
    steps: {},
    ctx: { run_id: "1", attempt: 0 },
  });
  const url = "https://leads.example.com/api/inngest?fnId=lead-followup-follow-up-lead&stepId=step";
  const ask = (headers: Record<string, string>) =>
    POST(new NextRequest(url, { method: "POST", body, headers }), {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  const attempts: Record<string, string>[] = [
    {},
    { "x-inngest-signature": `t=${Math.floor(Date.now() / 1000)}&s=${"0".repeat(64)}` },
  ];
  for (const headers of attempts) {
    const answer = await ask({ "content-type": "application/json", ...headers });
    expect(answer.status).toBeGreaterThanOrEqual(400);
    expect(await answer.text()).not.toContain("follow");
  }
  expect(await getDb().select().from(stepRuns)).toEqual([]);
});

test("a stranger can't read anything from it, or point the queue at another address", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const url = "https://somewhere-else.example.com/api/inngest";
  const told = await (await GET(new NextRequest(url), {})).text();
  expect(told).not.toMatch(/follow|signkey|event-key|lead/i);
  const calls: string[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    calls.push(`${String(input)} ${typeof init?.body === "string" ? init.body : ""}`);
    return Promise.resolve(Response.json({ ok: true }));
  });
  await PUT(new NextRequest(url, { method: "PUT" }), {});
  // Whatever address it was asked at, the queue hears only the one from the settings.
  expect(calls).toHaveLength(1);
  expect(calls[0]).toContain(`"url":"${process.env.APP_URL}/api/inngest"`);
  expect(calls[0]).not.toContain("somewhere-else");
});
