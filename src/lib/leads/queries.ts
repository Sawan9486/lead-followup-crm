import { and, asc, count, desc, eq, inArray, isNull, ne, or, type SQL, gt } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Transaction } from "../db/index.ts";
import {
  crmLinks,
  emails,
  externalCalls,
  leads,
  leadScores,
  pipelineRuns,
  replyDrafts,
  stepRuns,
  stoppedSteps,
} from "../db/schema.ts";
import type { Person } from "../people.ts";
import { leadOf, visibleTo } from "./access.ts";

export type Lead = typeof leads.$inferSelect;
export type Stopped = typeof stoppedSteps.$inferSelect;
export interface Row {
  lead: Lead;
  stopped: Stopped | null;
}

const openStop = and(eq(stoppedSteps.lead_id, leads.id), isNull(stoppedSteps.resolved_at));
const asRows = (rows: { leads: Lead; stopped_steps: Stopped | null }[]): Row[] => {
  // A lead can have two stopped steps. One is enough for a list.
  const seen = new Map<string, Row>();
  for (const row of rows)
    if (!seen.has(row.leads.id))
      seen.set(row.leads.id, { lead: row.leads, stopped: row.stopped_steps });
  return [...seen.values()];
};

/** Who needs the owner now, the best first. A request without a score yet is at the end. */
export async function callList(person: Person): Promise<Row[]> {
  const rows = await getDb()
    .select()
    .from(leads)
    .leftJoin(stoppedSteps, openStop)
    .where(
      and(
        visibleTo(person),
        inArray(leads.status, ["awaiting_approval", "needs_attention", "received", "processing"]),
        or(isNull(leads.band), ne(leads.band, "spam")),
      ),
    )
    .orderBy(desc(leads.created_at))
    .limit(200);
  return asRows(rows)
    .toSorted((a, b) => (b.lead.score ?? -1) - (a.lead.score ?? -1))
    .slice(0, 100);
}

export const FILTERS = {
  all: "Everything",
  waiting: "Waiting for you",
  running: "Running now",
  away: "Outside your area",
  spam: "Spam",
  replied: "Replied",
} as const;
export type Filter = keyof typeof FILTERS;
export const isFilter = (value: unknown): value is Filter =>
  typeof value === "string" && Object.hasOwn(FILTERS, value);

const matching: Record<Filter, SQL | undefined> = {
  all: undefined,
  waiting: inArray(leads.status, ["awaiting_approval", "needs_attention"]),
  running: inArray(leads.status, ["received", "processing"]),
  away: and(eq(leads.in_area, false), or(isNull(leads.band), ne(leads.band, "spam"))),
  spam: eq(leads.band, "spam"),
  replied: eq(leads.status, "replied"),
};
export const PAGE = 40;

export async function allLeads(person: Person, filter: Filter, page: number) {
  const db = getDb();
  const where = and(visibleTo(person), matching[filter]);
  const [rows, counted] = await Promise.all([
    db
      .select()
      .from(leads)
      .where(where)
      .orderBy(desc(leads.created_at), asc(leads.id))
      .limit(PAGE)
      .offset((page - 1) * PAGE),
    db.select({ total: count() }).from(leads).where(where),
  ]);
  return { rows, total: counted[0]!.total };
}

export async function stoppedList(person: Person): Promise<Row[]> {
  const rows = await getDb()
    .select()
    .from(leads)
    .innerJoin(stoppedSteps, openStop)
    .where(visibleTo(person))
    .orderBy(desc(stoppedSteps.created_at))
    .limit(100);
  return rows.map((row) => ({ lead: row.leads, stopped: row.stopped_steps }));
}
/** What ran again and went through a moment ago, so that pressing the button has an answer. */
export async function justFixed(person: Person, now = new Date()) {
  const [row] = await getDb()
    .select({ id: leads.id, name: leads.name, step: stoppedSteps.step })
    .from(stoppedSteps)
    .innerJoin(leads, eq(stoppedSteps.lead_id, leads.id))
    .where(
      and(
        visibleTo(person),
        eq(stoppedSteps.resolution, "ran_again"),
        gt(stoppedSteps.resolved_at, new Date(now.getTime() - 10 * 60_000)),
      ),
    )
    .orderBy(desc(stoppedSteps.resolved_at))
    .limit(1);
  return row ?? null;
}
export async function stoppedCount(person: Person): Promise<number> {
  const [row] = await getDb()
    .select({ total: count() })
    .from(stoppedSteps)
    .innerJoin(leads, eq(stoppedSteps.lead_id, leads.id))
    .where(and(visibleTo(person), isNull(stoppedSteps.resolved_at)));
  return row!.total;
}

export const KINDS = { ack: "Thank-you", reply: "Reply", owner_alert: "Alert to you" } as const;
export type Kind = keyof typeof KINDS;

const visibleEmails = (person: Person, kind: Kind | null) =>
  and(visibleTo(person), kind ? eq(emails.kind, kind) : undefined);

export async function emailList(person: Person, kind: Kind | null, page: number) {
  const db = getDb();
  const where = visibleEmails(person, kind);
  const [rows, counted] = await Promise.all([
    db
      .select({
        id: emails.id,
        kind: emails.kind,
        subject: emails.subject,
        to: emails.intended_to,
        created_at: emails.created_at,
        delivered: emails.delivered,
        name: leads.name,
      })
      .from(emails)
      .innerJoin(leads, eq(emails.lead_id, leads.id))
      .where(where)
      .orderBy(desc(emails.created_at), asc(emails.id))
      .limit(PAGE)
      .offset((page - 1) * PAGE),
    db
      .select({ total: count() })
      .from(emails)
      .innerJoin(leads, eq(emails.lead_id, leads.id))
      .where(where),
  ]);
  return { rows, total: counted[0]!.total };
}
/** Whether something is being worked on that can still write an email. */
export async function isMailOnTheWay(person: Person): Promise<boolean> {
  const [run] = await getDb()
    .select({ id: pipelineRuns.id })
    .from(pipelineRuns)
    .innerJoin(leads, eq(pipelineRuns.lead_id, leads.id))
    .where(and(visibleTo(person), eq(pipelineRuns.status, "running")))
    .limit(1);
  return run !== undefined;
}
export async function oneEmail(person: Person, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [row] = await getDb()
    .select({ email: emails, lead: { id: leads.id, name: leads.name } })
    .from(emails)
    .innerJoin(leads, eq(emails.lead_id, leads.id))
    .where(and(eq(emails.id, id), visibleTo(person)));
  return row ?? null;
}

/** Everything on record about one lead, or null when this person may not see it. */
export async function leadDetail(person: Person, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [lead] = await getDb().select().from(leads).where(leadOf(person, id));
  return lead ? recordOf(lead) : null;
}
export type Detail = Awaited<ReturnType<typeof recordOf>>;

/**
 * For a caller who has already made sure that this lead may be shown. Everything is read as it was
 * at one moment. Read one by one while the queue is writing, a step could already be done and what
 * it made not be there yet.
 */
export const recordOf = (lead: Lead) =>
  getDb().transaction((tx) => readRecord(tx, lead), {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });

async function readRecord(db: Transaction, before: Lead) {
  const { id } = before;
  // One after the other: a transaction has one connection.
  const [lead = before] = await db.select().from(leads).where(eq(leads.id, id));
  const scores = await db
    .select()
    .from(leadScores)
    .where(eq(leadScores.lead_id, id))
    .orderBy(desc(leadScores.version))
    .limit(1);
  const drafts = await db
    .select()
    .from(replyDrafts)
    .where(eq(replyDrafts.lead_id, id))
    .orderBy(desc(replyDrafts.version));
  const steps = await db
    .select()
    .from(stepRuns)
    .where(eq(stepRuns.lead_id, id))
    .orderBy(asc(stepRuns.started_at), asc(stepRuns.attempt));
  const calls = await db
    .select()
    .from(externalCalls)
    .where(eq(externalCalls.lead_id, id))
    .orderBy(asc(externalCalls.created_at));
  const runs = await db.select().from(pipelineRuns).where(eq(pipelineRuns.lead_id, id));
  const stopped = await db
    .select()
    .from(stoppedSteps)
    .where(and(eq(stoppedSteps.lead_id, id), isNull(stoppedSteps.resolved_at)))
    .orderBy(asc(stoppedSteps.created_at));
  const links = await db.select().from(crmLinks).where(eq(crmLinks.lead_id, id));
  const mail = await db
    .select({ id: emails.id, kind: emails.kind })
    .from(emails)
    .where(eq(emails.lead_id, id));
  return {
    lead,
    score: scores[0] ?? null,
    drafts,
    steps,
    calls,
    stopped,
    link: links.find(({ deal_id }) => deal_id) ?? null,
    emails: mail,
    running: runs.some(({ status }) => status === "running"),
    activeRuns: runs.flatMap(({ id: run, status }) => (status === "running" ? [run] : [])),
    /** Single steps that somebody asked for and the queue hasn't begun. */
    starting: runs.flatMap(({ id: run, status, step }) =>
      status === "running" && step !== "all" && !steps.some(({ run_id }) => run_id === run)
        ? [step]
        : [],
    ),
  };
}
