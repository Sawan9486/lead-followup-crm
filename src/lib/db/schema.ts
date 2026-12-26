import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { ScoreParts } from "../ai/schemas.ts";
import type { GuardResult } from "../scoring/guard.ts";

const id = () => uuid().primaryKey().defaultRandom();
const time = () => timestamp({ withTimezone: true, mode: "date" });
const created = () => time().notNull().defaultNow();

export const leadStatus = pgEnum("lead_status", [
  "received",
  "processing",
  "awaiting_approval",
  "replied",
  "needs_attention",
  "spam",
  "closed",
]);
export const band = pgEnum("band", ["hot", "warm", "cold", "spam"]);
export const stepName = pgEnum("step_name", [
  "ack_email",
  "score",
  "crm_sync",
  "draft_reply",
  "notify_owner",
  "send_reply",
]);
export type StepName = (typeof stepName.enumValues)[number];
export type RunScope = StepName | "all";
export const stepStatus = pgEnum("step_status", ["started", "succeeded", "failed", "skipped"]);
export const runStatus = pgEnum("run_status", ["running", "succeeded", "failed"]);
export const runTrigger = pgEnum("run_trigger", ["submit", "rerun", "approve"]);
export const service = pgEnum("service", [
  "anthropic",
  "ai_fixture",
  "hubspot",
  "gohighlevel",
  "resend",
  "outbox",
  "slack",
]);
export const emailKind = pgEnum("email_kind", ["ack", "reply", "owner_alert"]);
export const emailStatus = pgEnum("email_status", ["outbox", "sending", "sent", "failed"]);
export const answerSource = pgEnum("answer_source", [
  "fixture",
  "fixture_default",
  "live",
  "person",
]);
export const draftStatus = pgEnum("draft_status", [
  "awaiting_approval",
  "blocked",
  "sending",
  "sent",
  "discarded",
]);
export const resolution = pgEnum("resolution", ["ran_again", "dismissed"]);

/** One visitor of the demo. Their copy of the sample leads and their own requests belong to it. */
export const visits = pgTable("visits", {
  id: uuid().primaryKey(),
  created_at: created(),
  last_seen_at: created(),
  /** When the sample leads were copied in. Null while the visitor has only used the form. */
  samples_at: time(),
});

export const leads = pgTable(
  "leads",
  {
    id: id(),
    /** Null: the owner's own list. */
    visit_id: uuid().references(() => visits.id, { onDelete: "cascade" }),
    /** One of the sample leads, never something a visitor typed. */
    is_sample: boolean().notNull().default(false),
    seed_id: text(),
    reference: text().notNull(),
    created_at: created(),
    name: text().notNull(),
    email: text().notNull(),
    phone: text(),
    zip: text().notNull(),
    project_type: text().notNull(),
    budget: text().notNull(),
    timeline: text().notNull(),
    message: text().notNull(),
    preferred_contact: text().notNull(),
    consent: boolean().notNull(),
    status: leadStatus().notNull().default("received"),
    score: smallint(),
    band: band(),
    /** From the latest score, for the lists: what the job is, where, and why it matters now. */
    job: text(),
    place: text(),
    key_reason: text(),
    next_step: text(),
    in_area: boolean().notNull(),
    spam_reason: text(),
    /** The owner says it isn't spam, and the owner is right. */
    not_spam: boolean().notNull().default(false),
    dedupe_key: text().notNull(),
    fingerprint: text().notNull(),
    /** Opens the thank-you email from the page after the form. */
    public_token: text().notNull().unique(),
  },
  (t) => [
    unique("leads_reference").on(t.visit_id, t.reference).nullsNotDistinct(),
    index("leads_visit").on(t.visit_id, t.created_at.desc()),
    index("leads_dedupe").on(t.dedupe_key, t.created_at),
    index("leads_status").on(t.status, t.created_at),
  ],
);

const lead = () =>
  uuid()
    .notNull()
    .references(() => leads.id, { onDelete: "cascade" });

const usage = () => ({
  model: text().notNull(),
  input_tokens: integer().notNull().default(0),
  output_tokens: integer().notNull().default(0),
  cache_read_tokens: integer().notNull().default(0),
  cache_write_tokens: integer().notNull().default(0),
  cost_usd: numeric({ precision: 10, scale: 6 }).notNull().default("0"),
});

export const leadScores = pgTable(
  "lead_scores",
  {
    id: id(),
    lead_id: lead(),
    version: smallint().notNull(),
    /** One run makes one score, also when its event comes twice. */
    run_id: uuid().unique(),
    source: answerSource().notNull(),
    fixture_key: text(),
    parts: jsonb().$type<ScoreParts>(),
    /** The four parts added up, before any cap. */
    sum: smallint().notNull(),
    score: smallint().notNull(),
    band: band(),
    capped_by: text(),
    intent: text().notNull(),
    summary: text().notNull(),
    red_flags: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    action: text().notNull(),
    ...usage(),
    created_at: created(),
  },
  (t) => [unique("lead_scores_version").on(t.lead_id, t.version)],
);

export const pipelineRuns = pgTable(
  "pipeline_runs",
  {
    id: id(),
    lead_id: lead(),
    trigger: runTrigger().notNull(),
    /** One step, or "all". */
    step: text().$type<RunScope>().notNull(),
    status: runStatus().notNull().default("running"),
    started_at: created(),
    finished_at: time(),
  },
  (t) => [
    index("pipeline_runs_lead").on(t.lead_id, t.started_at),
    // Two clicks at once start one run.
    uniqueIndex("pipeline_runs_one_at_a_time")
      .on(t.lead_id, t.step)
      .where(sql`${t.status} = 'running'`),
  ],
);

export const stepRuns = pgTable(
  "step_runs",
  {
    id: id(),
    run_id: uuid()
      .notNull()
      .references(() => pipelineRuns.id, { onDelete: "cascade" }),
    lead_id: lead(),
    step: stepName().notNull(),
    attempt: smallint().notNull(),
    status: stepStatus().notNull(),
    skip_reason: text(),
    started_at: created(),
    finished_at: time(),
    duration_ms: integer(),
    error_code: text(),
    error_message: text(),
    output: jsonb().$type<Record<string, string | number | boolean | null>>(),
  },
  (t) => [
    unique("step_runs_attempt").on(t.run_id, t.step, t.attempt),
    index("step_runs_lead").on(t.lead_id, t.started_at),
  ],
);

export const externalCalls = pgTable(
  "external_calls",
  {
    id: id(),
    step_run_id: uuid().references(() => stepRuns.id, { onDelete: "cascade" }),
    lead_id: lead(),
    service: service().notNull(),
    operation: text().notNull(),
    http_status: integer(),
    ok: boolean().notNull(),
    retryable: boolean().notNull().default(false),
    duration_ms: integer().notNull(),
    error_message: text(),
    created_at: created(),
  },
  (t) => [index("external_calls_lead").on(t.lead_id, t.created_at)],
);

/** Where a lead is in the CRM. */
export const crmLinks = pgTable(
  "crm_links",
  {
    lead_id: lead(),
    provider: text().notNull(),
    contact_id: text(),
    deal_id: text(),
    payload_hash: text(),
    synced_at: time(),
    /** Held while a step is writing, so two never write the same lead at once. */
    lease_until: time(),
    lease_id: uuid(),
  },
  (t) => [primaryKey({ columns: [t.lead_id, t.provider] })],
);

export const replyDrafts = pgTable(
  "reply_drafts",
  {
    id: id(),
    lead_id: lead(),
    version: smallint().notNull(),
    /** One run makes one draft. Null when a person wrote it. */
    run_id: uuid().unique(),
    subject: text().notNull(),
    body: text().notNull(),
    status: draftStatus().notNull(),
    checks: jsonb().$type<GuardResult[]>().notNull(),
    edited: boolean().notNull().default(false),
    source: answerSource().notNull(),
    fixture_key: text(),
    ...usage(),
    created_at: created(),
    updated_at: created(),
  },
  (t) => [
    unique("reply_drafts_version").on(t.lead_id, t.version),
    // A lead gets one first reply.
    uniqueIndex("reply_drafts_one_reply")
      .on(t.lead_id)
      .where(sql`${t.status} in ('sending', 'sent')`),
  ],
);

/** Every email the app made. Mail to leads stays here and is never sent. */
export const emails = pgTable(
  "emails",
  {
    id: id(),
    lead_id: lead(),
    kind: emailKind().notNull(),
    intended_to: text().notNull(),
    /** True once the owner's real inbox got it. */
    delivered: boolean().notNull().default(false),
    subject: text().notNull(),
    html: text().notNull(),
    text_body: text().notNull(),
    idempotency_key: text().notNull().unique(),
    status: emailStatus().notNull(),
    provider_id: text(),
    created_at: created(),
    sent_at: time(),
  },
  (t) => [index("emails_lead").on(t.lead_id, t.created_at)],
);

/** Steps that gave up. They wait here until somebody runs them again. */
export const stoppedSteps = pgTable(
  "stopped_steps",
  {
    id: id(),
    lead_id: lead(),
    run_id: uuid()
      .notNull()
      .references(() => pipelineRuns.id, { onDelete: "cascade" }),
    step: stepName().notNull(),
    attempts: smallint().notNull(),
    error_code: text().notNull(),
    error_message: text().notNull(),
    created_at: created(),
    resolved_at: time(),
    resolution: resolution(),
  },
  (t) => [
    uniqueIndex("stopped_steps_open")
      .on(t.lead_id, t.step)
      .where(sql`${t.resolved_at} is null`),
  ],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    lead_id: uuid().references(() => leads.id, { onDelete: "cascade" }),
    actor: text().$type<"owner" | "demo">().notNull(),
    action: text().notNull(),
    details: jsonb().$type<Record<string, string | number | boolean>>(),
    created_at: created(),
  },
  (t) => [index("audit_log_lead").on(t.lead_id, t.created_at)],
);

// The owner's sign-in.
export const users = pgTable("users", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  email: text().notNull().unique(),
  email_verified: boolean().notNull().default(false),
  image: text(),
  created_at: created(),
  updated_at: created(),
});
const user = () =>
  uuid()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" });
export const sessions = pgTable("sessions", {
  id: id(),
  user_id: user(),
  token: text().notNull().unique(),
  expires_at: time().notNull(),
  ip_address: text(),
  user_agent: text(),
  created_at: created(),
  updated_at: created(),
});
export const accounts = pgTable("accounts", {
  id: id(),
  user_id: user(),
  account_id: text().notNull(),
  provider_id: text().notNull(),
  access_token: text(),
  refresh_token: text(),
  id_token: text(),
  access_token_expires_at: time(),
  refresh_token_expires_at: time(),
  scope: text(),
  password: text(),
  created_at: created(),
  updated_at: created(),
});
export const verifications = pgTable("verifications", {
  id: id(),
  identifier: text().notNull(),
  value: text().notNull(),
  expires_at: time().notNull(),
  created_at: created(),
  updated_at: created(),
});
