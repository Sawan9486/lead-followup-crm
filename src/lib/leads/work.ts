import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db/index.ts";
import { auditLog, leads, replyDrafts, stoppedSteps, type StepName } from "../db/schema.ts";
import { getEnv } from "../env.ts";
import type { Person } from "../people.ts";
import { startRun } from "../pipeline/start.ts";
import { guard, passes, type GuardResult } from "../scoring/guard.ts";
import { leadOf } from "./access.ts";
import { settle } from "./settle.ts";

export type Done = { ok: true } | { ok: false; message: string; checks?: GuardResult[] };
const no = (message: string, checks?: GuardResult[]): Done => ({
  ok: false,
  message,
  ...(checks && { checks }),
});
const GONE = no("This lead isn’t here any more.");
const QUEUE = no("The queue doesn’t answer right now. Try again in a minute.");

const Text = z.object({
  subject: z.string().trim().min(1, "Write a subject").max(120, "Make the subject shorter"),
  body: z.string().trim().min(1, "Write a reply").max(2000, "Make the reply shorter"),
});

const find = async (person: Person, leadId: string) => {
  if (!z.uuid().safeParse(leadId).success) return null;
  const [lead] = await getDb().select().from(leads).where(leadOf(person, leadId));
  return lead ?? null;
};
const note = (person: Person, leadId: string, action: string, details = {}) =>
  getDb().insert(auditLog).values({ lead_id: leadId, actor: person.role, action, details });

/**
 * A person approves a reply, with or without changes. The text goes through the same checks as
 * every draft, then the queue delivers it. There is no way to choose who gets it.
 */
export async function approveReply(
  person: Person,
  leadId: string,
  input: { draftId: string | null; subject: string; body: string },
): Promise<Done> {
  const lead = await find(person, leadId);
  if (!lead) return GONE;
  const text = Text.safeParse(input);
  if (!text.success) return no(text.error.issues[0]!.message);
  const checks = guard(text.data, getEnv().APP_URL);
  if (!passes(checks)) return no("Something in the reply needs a change first.", checks);

  const db = getDb();
  const now = new Date();
  const waiting = and(
    eq(replyDrafts.lead_id, leadId),
    inArray(replyDrafts.status, ["awaiting_approval", "blocked"]),
  );
  let draftId: string | undefined;
  try {
    draftId = await db.transaction(async (tx) => {
      const drafts = await tx
        .select()
        .from(replyDrafts)
        .where(eq(replyDrafts.lead_id, leadId))
        .orderBy(desc(replyDrafts.version))
        .for("update");
      const [latest] = drafts;
      if (input.draftId) {
        // Only the draft that was on the screen: a newer one has to be read first.
        if (latest?.id !== input.draftId) return undefined;
        const edited = latest.subject !== text.data.subject || latest.body !== text.data.body;
        const [sending] = await tx
          .update(replyDrafts)
          .set({
            ...text.data,
            checks,
            status: "sending",
            edited: latest.edited || edited,
            updated_at: now,
          })
          .where(and(waiting, eq(replyDrafts.id, latest.id)))
          .returning();
        return sending?.id;
      }
      // Written by a person from the start, where no draft was made.
      if (drafts.some(({ status }) => status !== "discarded")) return undefined;
      const [own] = await tx
        .insert(replyDrafts)
        .values({
          lead_id: leadId,
          version: (latest?.version ?? 0) + 1,
          ...text.data,
          checks,
          status: "sending",
          edited: true,
          source: "person",
          model: "",
        })
        .returning();
      return own!.id;
    });
  } catch {
    // The database allows one reply per lead.
    draftId = undefined;
  }
  if (!draftId) return no("This reply changed in the meantime. Please look at it again.");

  const run = await startRun(leadId, "approve", "send_reply");
  if (!run.ok) {
    await db
      .update(replyDrafts)
      .set({ status: "awaiting_approval" })
      .where(and(eq(replyDrafts.id, draftId), eq(replyDrafts.status, "sending")));
    await settle(leadId);
    return QUEUE;
  }
  await note(person, leadId, "reply.approve");
  return { ok: true };
}

export async function discardReply(person: Person, leadId: string): Promise<Done> {
  if (!(await find(person, leadId))) return GONE;
  await getDb()
    .update(replyDrafts)
    .set({ status: "discarded", updated_at: new Date() })
    .where(
      and(
        eq(replyDrafts.lead_id, leadId),
        inArray(replyDrafts.status, ["awaiting_approval", "blocked"]),
      ),
    );
  await settle(leadId);
  await note(person, leadId, "reply.discard");
  return { ok: true };
}

export const RUN_AGAIN = [
  "ack_email",
  "score",
  "crm_sync",
  "draft_reply",
  "notify_owner",
  "send_reply",
] as const satisfies readonly StepName[];

/** Runs one step again. Nothing is made twice, whichever step it is. */
export async function runAgain(person: Person, leadId: string, step: string): Promise<Done> {
  const known = z.enum(RUN_AGAIN).safeParse(step);
  if (!known.success) return no("There is no such step.");
  const lead = await find(person, leadId);
  if (!lead) return GONE;
  if (lead.spam_reason === "honeypot" || lead.spam_reason === "fill_time")
    return no("A robot sent this one. There is nothing to run.");
  if (lead.band === "spam" && !["score", "ack_email"].includes(known.data))
    return no("This one is spam, so that step isn’t needed.");
  if (known.data === "draft_reply" && !lead.in_area)
    return no("Outside your area no reply is drafted. You can write one yourself.");
  if (known.data === "notify_owner" && lead.band !== "hot")
    return no("You are alerted about hot leads only.");
  if (known.data === "send_reply") {
    const [ready] = await getDb()
      .select({ id: replyDrafts.id })
      .from(replyDrafts)
      .where(and(eq(replyDrafts.lead_id, leadId), eq(replyDrafts.status, "sending")));
    if (!ready) return no("There is no approved reply to send.");
  }
  const run = await startRun(leadId, "rerun", known.data);
  if (!run.ok) return run.why === "running" ? no("This step is running already.") : QUEUE;
  await note(person, leadId, "step.again", { step: known.data });
  return { ok: true };
}

const OWNER_ONLY = no("Only the owner can do this.");

/** Takes a stopped step off the list without running it. */
export async function dismissStopped(person: Person, stoppedId: string): Promise<Done> {
  if (person.role !== "owner") return OWNER_ONLY;
  if (!z.uuid().safeParse(stoppedId).success) return GONE;
  const [row] = await getDb()
    .update(stoppedSteps)
    .set({ resolved_at: new Date(), resolution: "dismissed" })
    .where(and(eq(stoppedSteps.id, stoppedId), isNull(stoppedSteps.resolved_at)))
    .returning();
  if (row) {
    await settle(row.lead_id);
    await note(person, row.lead_id, "stopped.dismiss", { step: row.step });
  }
  return { ok: true };
}

/** The owner says a request is real: it goes through all steps, and never counts as spam again. */
export async function notSpam(person: Person, leadId: string): Promise<Done> {
  if (person.role !== "owner") return OWNER_ONLY;
  const lead = await find(person, leadId);
  if (!lead) return GONE;
  await getDb()
    .update(leads)
    .set({ not_spam: true, spam_reason: null, band: null })
    .where(eq(leads.id, leadId));
  const run = await startRun(leadId, "rerun", "all");
  if (!run.ok) return run.why === "running" ? no("This lead is being worked on already.") : QUEUE;
  await note(person, leadId, "lead.not_spam");
  return { ok: true };
}
