import { and, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "../db/index.ts";
import { leads, pipelineRuns, replyDrafts, stoppedSteps } from "../db/schema.ts";

/**
 * Works out where a lead stands from what is on record, in one place, so no step has to know what
 * the others did.
 */
export async function settle(leadId: string): Promise<void> {
  const db = getDb();
  const [[lead], running, stopped, drafts] = await Promise.all([
    db.select().from(leads).where(eq(leads.id, leadId)),
    db
      .select({ id: pipelineRuns.id })
      .from(pipelineRuns)
      .where(and(eq(pipelineRuns.lead_id, leadId), eq(pipelineRuns.status, "running"))),
    db
      .select({ id: stoppedSteps.id })
      .from(stoppedSteps)
      .where(and(eq(stoppedSteps.lead_id, leadId), isNull(stoppedSteps.resolved_at))),
    db
      .select({ status: replyDrafts.status })
      .from(replyDrafts)
      .where(
        and(
          eq(replyDrafts.lead_id, leadId),
          inArray(replyDrafts.status, ["awaiting_approval", "blocked", "sending", "sent"]),
        ),
      ),
  ]);
  if (!lead) return;
  const has = (...wanted: string[]) => drafts.some(({ status }) => wanted.includes(status));
  const status =
    running.length > 0
      ? "processing"
      : stopped.length > 0
        ? "needs_attention"
        : has("sent")
          ? "replied"
          : lead.band === "spam"
            ? "spam"
            : has("awaiting_approval", "blocked", "sending")
              ? "awaiting_approval"
              : "closed";
  if (status !== lead.status) await db.update(leads).set({ status }).where(eq(leads.id, leadId));
}
