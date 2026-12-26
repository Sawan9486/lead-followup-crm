import { asc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  crmLinks,
  emails,
  leads,
  pipelineRuns,
  replyDrafts,
  stepRuns,
  stoppedSteps,
  type RunScope,
} from "@/lib/db/schema";
import { sampleById } from "@/lib/demo/samples";
import { receiveLead } from "@/lib/leads/intake";
import type { LeadWork } from "@/lib/pipeline/client";
import { followUp, type StepRunner } from "@/lib/pipeline/flow";
import { asTrouble } from "@/lib/trouble";

/** Does what the queue does: remembers what worked and tries four more times, without pauses. */
export function testRunner(tries = 5): StepRunner {
  const memory = new Map<string, Promise<unknown>>();
  const attempt = async <T>(work: () => Promise<T>): Promise<T> => {
    for (let n = 1; ; n++)
      try {
        return await work();
      } catch (error) {
        if (n === tries || !asTrouble(error).retryable) throw error;
        await new Promise((done) => setTimeout(done, 20));
      }
  };
  return {
    run: (id, work) => {
      if (!memory.has(id)) memory.set(id, attempt(work));
      return memory.get(id) as ReturnType<typeof work>;
    },
  };
}
export const work = (lead: LeadWork) => followUp(lead, testRunner());

/** A request as it is after the form, before the queue has started. */
export async function newLead(
  sampleId = "L-01",
  more: { visitId?: string; name?: string; zip?: string; message?: string } = {},
) {
  const sample = sampleById(sampleId);
  const { token } = await receiveLead(
    {
      ...sample,
      phone: "",
      consent: "yes",
      name: more.name ?? "Alex Moreno",
      email: "alex@example.com",
      zip: more.zip ?? sample.zip,
      message: more.message ?? sample.message,
    },
    { visitId: more.visitId ?? null, robot: null },
  );
  const [lead] = await getDb().select().from(leads).where(eq(leads.public_token, token));
  const [run] = await getDb().select().from(pipelineRuns).where(eq(pipelineRuns.lead_id, lead!.id));
  return { leadId: lead!.id, runId: run!.id, step: "all" as RunScope };
}

/** Everything on record about a lead. */
export async function recordOf(leadId: string) {
  const db = getDb();
  const [lead] = await db.select().from(leads).where(eq(leads.id, leadId));
  const steps = await db
    .select()
    .from(stepRuns)
    .where(eq(stepRuns.lead_id, leadId))
    .orderBy(asc(stepRuns.started_at), asc(stepRuns.attempt));
  return {
    lead: lead!,
    steps,
    tries: (step: string) =>
      steps
        .filter((row) => row.step === step)
        .map((row) => row.error_code ?? row.skip_reason ?? row.status),
    drafts: await db
      .select()
      .from(replyDrafts)
      .where(eq(replyDrafts.lead_id, leadId))
      .orderBy(asc(replyDrafts.version)),
    emails: await db.select().from(emails).where(eq(emails.lead_id, leadId)),
    stopped: await db.select().from(stoppedSteps).where(eq(stoppedSteps.lead_id, leadId)),
    link: (await db.select().from(crmLinks).where(eq(crmLinks.lead_id, leadId)))[0],
  };
}
