import { and, eq, exists, gt, lt, not } from "drizzle-orm";
import { getDb } from "../db/index.ts";
import { pipelineRuns, stepRuns, type StepName } from "../db/schema.ts";
import { settle } from "../leads/settle.ts";
import type { LeadWork } from "./client.ts";
import { finishRun, noteStopped } from "./record.ts";
import { enqueue } from "./start.ts";

const MINUTE = 60_000;

/**
 * Finds work that was left behind. A run the queue never took is handed over again, under the same
 * number, so it can't run twice. A run that has been going for more than half an hour is over: its
 * missing steps go on the list of stopped steps.
 */
export async function sweep(now = new Date()): Promise<{ sent: number; closed: number }> {
  const db = getDb();
  const before = (minutes: number) => new Date(now.getTime() - minutes * MINUTE);
  const running = eq(pipelineRuns.status, "running");
  const waiting = await db
    .select()
    .from(pipelineRuns)
    .where(
      and(
        running,
        lt(pipelineRuns.started_at, before(3)),
        gt(pipelineRuns.started_at, before(30)),
        not(exists(db.select().from(stepRuns).where(eq(stepRuns.run_id, pipelineRuns.id)))),
      ),
    )
    .limit(50);
  let sent = 0;
  for (const run of waiting)
    try {
      await enqueue({ leadId: run.lead_id, runId: run.id, step: run.step });
      sent++;
    } catch {
      console.error("the queue still doesn't take work");
      break;
    }

  const stale = await db
    .select()
    .from(pipelineRuns)
    .where(and(running, lt(pipelineRuns.started_at, before(30))))
    .limit(50);
  for (const run of stale) {
    const work = { leadId: run.lead_id, runId: run.id, step: run.step };
    for (const step of await unfinished(work)) await noteStopped(work, step);
    await finishRun(work, "failed");
    await settle(run.lead_id);
  }
  return { sent, closed: stale.length };
}

/** The steps this run should have done. The ones that did work are sorted out by noteStopped. */
async function unfinished({ runId, step }: LeadWork): Promise<StepName[]> {
  if (step !== "all" && step !== "score") return [step];
  const [scored] = await getDb()
    .select({ id: stepRuns.id })
    .from(stepRuns)
    .where(
      and(eq(stepRuns.run_id, runId), eq(stepRuns.step, "score"), eq(stepRuns.status, "succeeded")),
    );
  return [
    ...(step === "all" ? (["ack_email"] as const) : []),
    "score",
    // Without a score these didn't begin. Scoring again does them as well.
    ...(scored ? (["crm_sync", "draft_reply", "notify_owner"] as const) : []),
  ];
}
