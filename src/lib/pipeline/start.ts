import { and, eq } from "drizzle-orm";
import { getDb } from "../db/index.ts";
import { pipelineRuns, type RunScope } from "../db/schema.ts";
import { settle } from "../leads/settle.ts";
import { inngest, leadWork, type LeadWork } from "./client.ts";

export type Trigger = "submit" | "rerun" | "approve";

/**
 * Hands a run to the queue. The event's id is the run's id, so sending it twice does nothing: the
 * queue drops the second one, and the steps themselves know what they have already done.
 */
export const enqueue = (work: LeadWork) =>
  inngest.send(leadWork.create(work, { id: `lead.work:${work.runId}` }));

export type Started = { ok: true; runId: string } | { ok: false; why: "running" | "queue" };

/** Starts work on a lead. The database allows one run of the same kind at a time. */
export async function startRun(
  leadId: string,
  trigger: Trigger,
  step: RunScope = "all",
): Promise<Started> {
  const db = getDb();
  const [run] = await db
    .insert(pipelineRuns)
    .values({ lead_id: leadId, trigger, step })
    .onConflictDoNothing()
    .returning({ id: pipelineRuns.id });
  if (!run) return { ok: false, why: "running" };
  try {
    await enqueue({ leadId, runId: run.id, step });
    await settle(leadId);
    return { ok: true, runId: run.id };
  } catch (error) {
    console.error("the queue didn't take the work", error instanceof Error ? error.name : "");
    // A new request stays "received" and is picked up later. A click can simply be repeated.
    if (trigger !== "submit")
      await db
        .delete(pipelineRuns)
        .where(and(eq(pipelineRuns.id, run.id), eq(pipelineRuns.status, "running")));
    return { ok: false, why: "queue" };
  }
}
