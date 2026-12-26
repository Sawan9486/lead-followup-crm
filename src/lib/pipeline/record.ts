import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { getDb, type Database, type Transaction } from "../db/index.ts";
import {
  externalCalls,
  pipelineRuns,
  stepRuns,
  stoppedSteps,
  type StepName,
} from "../db/schema.ts";
import { asTrouble, type Trouble } from "../trouble.ts";
import type { LeadWork } from "./client.ts";

export type Output = Record<string, string | number | boolean | null>;
export interface StepContext extends LeadWork {
  stepRunId: string;
  startedAt: Date;
}

/**
 * Runs one try of a step and writes down how it went. The try's number comes from the database, so
 * it is right whatever the queue does. A step that already worked in this run isn't done again.
 */
export async function recordStep<T extends Output>(
  work: LeadWork,
  step: StepName,
  body: (context: StepContext) => Promise<T>,
): Promise<T> {
  const db = getDb();
  const ofStep = and(eq(stepRuns.run_id, work.runId), eq(stepRuns.step, step));
  let row: { id: string; started_at: Date } | undefined;
  while (!row) {
    const tries = await db.select().from(stepRuns).where(ofStep).orderBy(desc(stepRuns.attempt));
    const done = tries.find(({ status }) => status === "succeeded");
    if (done) return done.output as T;
    // The server went away in the middle of the try before this one.
    await db
      .update(stepRuns)
      .set({
        status: "failed",
        finished_at: new Date(),
        error_code: "INTERRUPTED",
        error_message: "It was interrupted.",
      })
      .where(and(ofStep, eq(stepRuns.status, "started")));
    [row] = await db
      .insert(stepRuns)
      .values({
        run_id: work.runId,
        lead_id: work.leadId,
        step,
        attempt: (tries[0]?.attempt ?? 0) + 1,
        status: "started",
        started_at: new Date(),
      })
      .onConflictDoNothing()
      .returning({ id: stepRuns.id, started_at: stepRuns.started_at });
  }
  const finish = (
    values: Partial<typeof stepRuns.$inferInsert>,
    on: Database | Transaction = db,
  ) => {
    const now = new Date();
    return on
      .update(stepRuns)
      .set({
        error_code: null,
        error_message: null,
        ...values,
        finished_at: now,
        duration_ms: now.getTime() - row.started_at.getTime(),
      })
      .where(eq(stepRuns.id, row.id));
  };
  try {
    const output = await body({ ...work, stepRunId: row.id, startedAt: row.started_at });
    await db.transaction(async (tx) => {
      await finish({ status: "succeeded", output }, tx);
      // If this step had stopped before, that is settled in the same moment.
      await tx
        .update(stoppedSteps)
        .set({ resolved_at: new Date(), resolution: "ran_again" })
        .where(
          and(
            eq(stoppedSteps.lead_id, work.leadId),
            eq(stoppedSteps.step, step),
            isNull(stoppedSteps.resolved_at),
          ),
        );
    });
    return output;
  } catch (error) {
    const trouble = asTrouble(error);
    if (trouble !== error)
      console.error(`step ${step} failed`, error instanceof Error ? error.name : "unknown");
    await finish({ status: "failed", error_code: trouble.code, error_message: trouble.message });
    throw trouble;
  }
}

/** Steps that aren't needed for this lead, and why. */
export async function recordSkips(
  work: LeadWork,
  skips: Partial<Record<StepName, string>>,
): Promise<void> {
  const now = new Date();
  const rows = Object.entries(skips).map(([step, reason]) => ({
    run_id: work.runId,
    lead_id: work.leadId,
    step: step as StepName,
    attempt: 1,
    status: "skipped" as const,
    skip_reason: reason,
    started_at: now,
    finished_at: now,
  }));
  if (rows.length > 0) await getDb().insert(stepRuns).values(rows).onConflictDoNothing();
}

/** A step gave up: it goes on the list of stopped steps, once. */
export async function noteStopped(work: LeadWork, step: StepName): Promise<void> {
  const db = getDb();
  const [last] = await db
    .select()
    .from(stepRuns)
    .where(and(eq(stepRuns.run_id, work.runId), eq(stepRuns.step, step)))
    .orderBy(desc(stepRuns.attempt))
    .limit(1);
  // It worked after all and only the answer got lost, or it wasn't needed.
  if (last?.status === "succeeded" || last?.status === "skipped") return;
  const values = {
    lead_id: work.leadId,
    run_id: work.runId,
    step,
    attempts: last?.attempt ?? 0,
    error_code: last?.error_code ?? "INTERRUPTED",
    error_message: last?.error_message ?? "It was interrupted.",
  };
  await db
    .insert(stoppedSteps)
    .values(values)
    .onConflictDoUpdate({
      target: [stoppedSteps.lead_id, stoppedSteps.step],
      targetWhere: sql`${stoppedSteps.resolved_at} is null`,
      set: { ...values, created_at: new Date() },
    });
}

export async function finishRun(work: LeadWork, status: "succeeded" | "failed"): Promise<void> {
  await getDb()
    .update(pipelineRuns)
    .set({ status, finished_at: new Date() })
    .where(and(eq(pipelineRuns.id, work.runId), eq(pipelineRuns.status, "running")));
}

type Service = (typeof externalCalls.$inferInsert)["service"];

/** Writes down one call to another service. Never what was sent, only how it went. */
export async function callOutside<T>(
  context: StepContext,
  service: Service,
  operation: string,
  work: () => Promise<{ status?: number; value: T }>,
): Promise<T> {
  const started = Date.now();
  const note = (values: { ok: boolean } & Partial<typeof externalCalls.$inferInsert>) =>
    getDb()
      .insert(externalCalls)
      .values({
        step_run_id: context.stepRunId,
        lead_id: context.leadId,
        service,
        operation,
        duration_ms: Date.now() - started,
        ...values,
      });
  let result: { status?: number; value: T };
  try {
    result = await work();
  } catch (error) {
    const trouble: Trouble = asTrouble(error);
    await note({
      ok: false,
      retryable: trouble.retryable,
      http_status: trouble.httpStatus ?? null,
      error_message: trouble.message,
    });
    throw error;
  }
  await note({ ok: true, http_status: result.status ?? null });
  return result.value;
}
