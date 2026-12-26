import { and, desc, eq, inArray, max } from "drizzle-orm";
import type { AiLead } from "../ai/adapter.ts";
import { getAi } from "../ai/index.ts";
import type { Action } from "../ai/schemas.ts";
import {
  BUDGETS,
  PROJECTS,
  TIMELINES,
  type Budget,
  type Project,
  type Timeline,
} from "../business.ts";
import { getCrm } from "../crm/index.ts";
import { syncLead } from "../crm/sync.ts";
import { getDb } from "../db/index.ts";
import { leads, leadScores, replyDrafts, type StepName } from "../db/schema.ts";
import { deliver } from "../email/deliver.ts";
import { firstName, ownerAlert, reply, thankYou } from "../email/templates.ts";
import { getEnv } from "../env.ts";
import { call } from "../http.ts";
import { finalize, type Band } from "../scoring/finalize.ts";
import { guard, passes } from "../scoring/guard.ts";
import { Trouble } from "../trouble.ts";
import { ACTION_WORDS } from "../words.ts";
import type { LeadWork } from "./client.ts";
import { callOutside, recordSkips, recordStep, type Output } from "./record.ts";

export type ScoreResult = { score: number; band: Band; inArea: boolean } & Output;

const gone = () => new Trouble("GONE", "This lead was deleted.", { retryable: false });

async function loadLead(leadId: string) {
  const [lead] = await getDb().select().from(leads).where(eq(leads.id, leadId));
  if (!lead) throw gone();
  return lead;
}
export async function latestScore(leadId: string) {
  const [score] = await getDb()
    .select()
    .from(leadScores)
    .where(eq(leadScores.lead_id, leadId))
    .orderBy(desc(leadScores.version))
    .limit(1);
  return score ?? null;
}
const aiLead = (lead: typeof leads.$inferSelect): AiLead => ({
  seedId: lead.seed_id,
  fingerprint: lead.fingerprint,
  firstName: firstName(lead.name),
  project: lead.project_type as Project,
  budget: lead.budget as Budget,
  timeline: lead.timeline as Timeline,
  zip: lead.zip,
  inArea: lead.in_area,
  message: lead.message,
});

export const thankYouStep = (work: LeadWork) =>
  recordStep(work, "ack_email", async (context) => {
    const lead = await loadLead(work.leadId);
    await deliver(context, {
      kind: "ack",
      to: lead.email,
      mail: thankYou(lead, lead.created_at, getEnv().APP_URL),
      key: `ack:${lead.id}`,
      real: false,
    });
    return {};
  });

export const scoreStep = (work: LeadWork) =>
  recordStep(work, "score", async (context): Promise<ScoreResult> => {
    const db = getDb();
    const lead = await loadLead(work.leadId);
    const ai = await getAi();
    const answer = await callOutside(context, ai.service, "Read and score", async () => ({
      value: await ai.score(aiLead(lead), new Date()),
    }));
    const { output } = answer;
    const final = finalize(output, lead.in_area, lead.not_spam);
    const [{ version } = { version: null }] = await db
      .select({ version: max(leadScores.version) })
      .from(leadScores)
      .where(eq(leadScores.lead_id, lead.id));
    await db
      .insert(leadScores)
      .values({
        lead_id: lead.id,
        run_id: work.runId,
        version: (version ?? 0) + 1,
        source: answer.source,
        fixture_key: answer.fixtureKey,
        parts: output.parts,
        sum: final.sum,
        score: final.score,
        band: final.band,
        capped_by: final.cappedBy,
        intent: output.intent,
        summary: output.summary,
        red_flags: final.flags,
        action: final.action,
        model: answer.model,
        cost_usd: answer.costUsd,
        ...answer.usage,
      })
      .onConflictDoNothing();
    await db
      .update(leads)
      .set({
        score: final.score,
        band: final.band,
        job: output.job,
        place: output.place || null,
        key_reason: output.key_reason,
        next_step: nextStep(final.action, output.best_time),
        spam_reason: final.band === "spam" ? (lead.spam_reason ?? "content") : null,
      })
      .where(eq(leads.id, lead.id));
    const spam = final.band === "spam";
    await recordSkips(work, {
      ...(spam && { crm_sync: "spam", draft_reply: "spam" }),
      ...(!spam && !lead.in_area && { draft_reply: "out_of_area" }),
      ...(final.band !== "hot" && { notify_owner: spam ? "spam" : "not_hot" }),
    });
    return { score: final.score, band: final.band, inArea: lead.in_area };
  });

const nextStep = (action: Action, bestTime: string) =>
  action === "call_today" && /^(after|before|between|in the) /i.test(bestTime)
    ? `Call ${bestTime}`
    : ACTION_WORDS[action];

export const crmStep = (work: LeadWork) =>
  recordStep(work, "crm_sync", async (context) => {
    const lead = await loadLead(work.leadId);
    const saved = await syncLead(getCrm(), lead, await latestScore(lead.id), context, {
      // Somebody asked for this step by name: look at the CRM again even if nothing changed here.
      force: work.step === "crm_sync",
    });
    return { contact_id: saved.contactId, deal_id: saved.dealId, changed: saved.changed };
  });

export const ACTIVE = ["awaiting_approval", "blocked", "sending", "sent"] as const;

export const draftStep = (work: LeadWork) =>
  recordStep(work, "draft_reply", async (context) => {
    const db = getDb();
    const lead = await loadLead(work.leadId);
    const all = await db
      .select()
      .from(replyDrafts)
      .where(eq(replyDrafts.lead_id, lead.id))
      .orderBy(desc(replyDrafts.version));
    const active = all.find(({ status }) => (ACTIVE as readonly string[]).includes(status));
    const final = active && ["sending", "sent"].includes(active.status);
    // Asked for by name, a new draft takes the place of the one that waits. Otherwise it stays.
    if (active && (final || active.run_id === work.runId || work.step !== "draft_reply"))
      return { version: active.version, passed: active.status !== "blocked", kept: true };

    const score = await latestScore(lead.id);
    if (!score) throw new Trouble("NO_SCORE", "There is no score yet.", { retryable: false });
    const version = (all[0]?.version ?? 0) + 1;
    const ai = await getAi();
    const answer = await callOutside(context, ai.service, "Draft the reply", async () => ({
      value: await ai.draft(
        {
          lead: aiLead(lead),
          score: { score: score.score, action: score.action as Action, summary: score.summary },
          version,
        },
        new Date(),
      ),
    }));
    const checks = guard(answer.output, getEnv().APP_URL);
    const passed = passes(checks);
    await db.transaction(async (tx) => {
      await tx
        .update(replyDrafts)
        .set({ status: "discarded", updated_at: new Date() })
        .where(
          and(
            eq(replyDrafts.lead_id, lead.id),
            inArray(replyDrafts.status, ["awaiting_approval", "blocked"]),
          ),
        );
      await tx.insert(replyDrafts).values({
        lead_id: lead.id,
        run_id: work.runId,
        version,
        ...answer.output,
        status: passed ? "awaiting_approval" : "blocked",
        checks,
        source: answer.source,
        fixture_key: answer.fixtureKey,
        model: answer.model,
        cost_usd: answer.costUsd,
        ...answer.usage,
        created_at: new Date(),
      });
    });
    return { version, passed, kept: false };
  });

export const alertStep = (work: LeadWork) =>
  recordStep(work, "notify_owner", async (context) => {
    const env = getEnv();
    const lead = await loadLead(work.leadId);
    const score = await latestScore(lead.id);
    if (!score) throw new Trouble("NO_SCORE", "There is no score yet.", { retryable: false });
    const mail = ownerAlert({
      name: lead.name,
      phone: lead.phone,
      project: PROJECTS[lead.project_type as Project],
      budget: BUDGETS[lead.budget as Budget],
      timeline: TIMELINES[lead.timeline as Timeline],
      zip: lead.zip,
      score: score.score,
      summary: score.summary,
      next: lead.next_step ?? "",
      url: `${env.APP_URL}/dashboard/leads/${lead.id}`,
    });
    const { delivered, first } = await deliver(context, {
      kind: "owner_alert",
      // Never the owner's real address: visitors can read this list.
      to: "Kari",
      mail,
      key: `alert:${lead.id}`,
      real: !lead.is_sample,
    });
    let slack = false;
    if (delivered && first && env.SLACK_WEBHOOK_URL) {
      const url = env.SLACK_WEBHOOK_URL;
      try {
        // An extra. If it fails, the email has still done its job.
        await callOutside(context, "slack", "Post to Slack", async () => {
          const { status } = await call({
            who: "Slack",
            code: "SLACK",
            method: "POST",
            url,
            // As plain text, so nothing in a request can mention people or make links.
            body: {
              blocks: [
                { type: "section", text: { type: "plain_text", text: mail.text.slice(0, 2900) } },
              ],
              text: "Hot lead",
            },
          });
          return { status, value: null };
        });
        slack = true;
      } catch {
        // It is on record as a failed call.
      }
    }
    return { delivered, slack };
  });

export const sendStep = (work: LeadWork) =>
  recordStep(work, "send_reply", async (context) => {
    const db = getDb();
    const lead = await loadLead(work.leadId);
    const [draft] = await db
      .select()
      .from(replyDrafts)
      .where(
        and(eq(replyDrafts.lead_id, lead.id), inArray(replyDrafts.status, ["sending", "sent"])),
      );
    if (!draft)
      throw new Trouble("NOT_APPROVED", "Nobody has approved a reply.", { retryable: false });
    // Checked once more, right before it goes.
    if (!passes(guard(draft, getEnv().APP_URL)))
      throw new Trouble("CHECKS", "The reply doesn’t pass the checks.", { retryable: false });
    await deliver(context, {
      kind: "reply",
      to: lead.email,
      mail: reply(draft, getEnv().APP_URL),
      key: `reply:${lead.id}`,
      real: false,
    });
    await db
      .update(replyDrafts)
      .set({ status: "sent", updated_at: new Date() })
      .where(eq(replyDrafts.id, draft.id));
    return { version: draft.version };
  });

export const SINGLE: Record<Exclude<StepName, "score">, (work: LeadWork) => Promise<Output>> = {
  ack_email: thankYouStep,
  crm_sync: crmStep,
  draft_reply: draftStep,
  notify_owner: alertStep,
  send_reply: sendStep,
};
