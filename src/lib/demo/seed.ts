import { randomBytes, randomUUID } from "node:crypto";
import drafts from "../../../fixtures/ai/drafts.json" with { type: "json" };
import scores from "../../../fixtures/ai/scores.json" with { type: "json" };
import type { Action, ScoreOutput } from "../ai/schemas.ts";
import { BUDGETS, inArea, PROJECTS, SIGNATURE, TIME_ZONE, TIMELINES } from "../business.ts";
import type { Database } from "../db/index.ts";
import {
  emails,
  externalCalls,
  leads,
  leadScores,
  pipelineRuns,
  replyDrafts,
  stepRuns,
  stoppedSteps,
  type StepName,
} from "../db/schema.ts";
import { firstName, ownerAlert, reply, thankYou, type Mail } from "../email/templates.ts";
import { getEnv } from "../env.ts";
import { dedupeKey, fingerprint } from "../leads/fingerprint.ts";
import { newReference } from "../leads/reference.ts";
import { finalize } from "../scoring/finalize.ts";
import { guard, passes } from "../scoring/guard.ts";
import { priceList } from "../site.ts";
import { ACTION_WORDS } from "../words.ts";
import { SAMPLES, sampleById, type Sample } from "./samples.ts";

/** Minutes ago, or days ago and a time in Denver. */
type When = number | [days: number, time: string];

/** When each sample came in. These wait for the owner; all others are answered or done. */
const WAITING = new Set(["L-02", "L-03", "L-04", "L-07", "L-16", "L-29"]);
const STOPPED = "L-06";
const WHEN: Record<string, When> = {
  "L-07": 48,
  "L-02": 131,
  "L-29": 176,
  "L-03": [1, "20:47"],
  "L-04": [1, "12:18"],
  "L-16": [1, "09:26"],
  "L-06": [2, "18:05"],
  "L-25": [2, "14:31"],
  "L-08": [2, "08:12"],
  "L-18": [3, "19:22"],
  "L-11": [3, "10:40"],
  "L-20": [4, "07:55"],
  "L-01": [4, "21:03"],
  "L-28": [5, "03:14"],
  "L-12": [5, "17:36"],
  "L-05": [6, "11:09"],
  "L-30": [7, "02:27"],
  "L-14": [7, "20:15"],
  "L-19": [8, "13:44"],
  "L-09": [9, "18:52"],
  "L-23": [10, "22:10"],
  "L-26": [11, "09:00"],
  "L-17": [12, "16:21"],
  "L-22": [13, "12:33"],
  "L-10": [14, "19:58"],
  "L-21": [15, "08:47"],
  "L-15": [16, "20:36"],
  "L-27": [17, "23:41"],
  "L-24": [18, "15:12"],
  "L-13": [20, "10:05"],
};

/** The moment it was this time in Denver, that many days ago. */
export function denver(now: Date, days: number, time: string): Date {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(
    now.getTime() - days * 86_400_000,
  );
  const asUtc = new Date(`${day}T${time}:06Z`);
  const shown = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(asUtc);
  const minutes = (text: string) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3, 5));
  const behind = (minutes(time) - minutes(shown) + 1440) % 1440;
  return new Date(asUtc.getTime() + behind * 60_000);
}

type Rows<T extends { $inferInsert: object }> = T["$inferInsert"][];

/**
 * Writes the sample leads as if they had come in over the last three weeks, for one visitor or for
 * the owner's own list (null). Their steps are a recorded example: nothing here was in a CRM or
 * was sent, and there is no link that says so.
 */
export async function copySamples(
  tx: Pick<Database, "insert">,
  visitId: string | null,
  now = new Date(),
): Promise<void> {
  const rows = {
    leads: [] as Rows<typeof leads>,
    scores: [] as Rows<typeof leadScores>,
    runs: [] as Rows<typeof pipelineRuns>,
    steps: [] as Rows<typeof stepRuns>,
    calls: [] as Rows<typeof externalCalls>,
    drafts: [] as Rows<typeof replyDrafts>,
    emails: [] as Rows<typeof emails>,
    stopped: [] as Rows<typeof stoppedSteps>,
  };

  for (const sample of [...SAMPLES, ROBOT]) {
    const id = randomUUID();
    const when = WHEN[sample.id] ?? [6, "04:19"];
    const at =
      typeof when === "number" ? new Date(now.getTime() - when * 60_000) : denver(now, ...when);
    const content = {
      project_type: sample.project,
      budget: sample.budget,
      timeline: sample.timeline,
      zip: sample.zip,
      message: sample.message,
    };
    const area = inArea(sample.zip);
    const base = {
      ...content,
      id,
      visit_id: visitId,
      is_sample: true,
      seed_id: sample.id,
      reference: newReference(at, 39 + Number(sample.id.slice(2))),
      created_at: at,
      name: sample.name,
      email: sample.email,
      phone: sample.phone,
      preferred_contact: sample.contact,
      consent: true,
      in_area: area,
      dedupe_key: dedupeKey(sample.email, sample.message),
      fingerprint: fingerprint(content),
      public_token: randomBytes(24).toString("base64url"),
    };
    if (sample === ROBOT) {
      rows.leads.push({ ...base, status: "spam", band: "spam", spam_reason: "honeypot" });
      continue;
    }
    addWorked(rows, sample, base, at);
  }

  await tx.insert(leads).values(rows.leads);
  await tx.insert(leadScores).values(rows.scores);
  await tx.insert(pipelineRuns).values(rows.runs);
  await tx.insert(stepRuns).values(rows.steps);
  await tx.insert(externalCalls).values(rows.calls);
  await tx.insert(replyDrafts).values(rows.drafts);
  await tx.insert(emails).values(rows.emails);
  await tx.insert(stoppedSteps).values(rows.stopped);
}

const ROBOT: Sample = {
  ...sampleById("L-01"),
  id: "L-31",
  name: "bot123",
  email: "bot123@example.com",
  phone: null,
  zip: "80202",
  message: "best cheap kitchen best price click now",
};

/** One sample that went through the steps, with every try. */
function addWorked(
  rows: {
    leads: Rows<typeof leads>;
    scores: Rows<typeof leadScores>;
    runs: Rows<typeof pipelineRuns>;
    steps: Rows<typeof stepRuns>;
    calls: Rows<typeof externalCalls>;
    drafts: Rows<typeof replyDrafts>;
    emails: Rows<typeof emails>;
    stopped: Rows<typeof stoppedSteps>;
  },
  sample: Sample,
  base: Omit<Rows<typeof leads>[number], "status"> & { id: string; reference: string },
  at: Date,
) {
  const output = (scores as unknown as Record<string, ScoreOutput>)[sample.id]!;
  const final = finalize(output, base.in_area);
  const site = getEnv().APP_URL;
  const run = randomUUID();
  const after = (seconds: number) => new Date(at.getTime() + seconds * 1000);
  const step = (
    name: StepName,
    seconds: number,
    took: number,
    calls: Omit<Rows<typeof externalCalls>[number], "lead_id" | "duration_ms" | "ok">[],
    more: Partial<Rows<typeof stepRuns>[number]> = {},
    runId = run,
  ) => {
    const stepId = randomUUID();
    const bad = more.status === "failed";
    rows.steps.push({
      id: stepId,
      run_id: runId,
      lead_id: base.id,
      step: name,
      attempt: 1,
      status: "succeeded",
      started_at: after(seconds),
      finished_at: after(seconds + took / 1000),
      duration_ms: took,
      ...more,
    });
    for (const [i, call] of calls.entries())
      rows.calls.push({
        ...call,
        step_run_id: stepId,
        lead_id: base.id,
        duration_ms: Math.round(took / calls.length) - 8,
        ok: !(bad && i === calls.length - 1),
        created_at: after(seconds + ((i + 1) * took) / 1000 / calls.length),
      });
  };
  const skip = (name: StepName, reason: string) =>
    step(name, 2, 0, [], { status: "skipped", skip_reason: reason, duration_ms: null });
  const mail = (kind: "ack" | "reply" | "owner_alert", to: string, content: Mail, when: Date) =>
    rows.emails.push({
      lead_id: base.id,
      kind,
      intended_to: to,
      subject: content.subject,
      html: content.html,
      text_body: content.text,
      idempotency_key: `${kind === "owner_alert" ? "alert" : kind}:${base.id}`,
      status: "outbox",
      created_at: when,
      sent_at: when,
    });

  const spam = final.band === "spam";
  const drafted = !spam && base.in_area;
  const waiting = WAITING.has(sample.id);
  const stopped = sample.id === STOPPED;
  const next =
    final.action === "call_today" && output.best_time
      ? `Call ${output.best_time}`
      : ACTION_WORDS[final.action];
  rows.leads.push({
    ...base,
    status: spam
      ? "spam"
      : stopped
        ? "needs_attention"
        : waiting
          ? "awaiting_approval"
          : drafted
            ? "replied"
            : "closed",
    score: final.score,
    band: final.band,
    job: output.job,
    place: output.place || null,
    key_reason: output.key_reason,
    next_step: next,
    spam_reason: spam ? "content" : null,
  });
  rows.scores.push({
    lead_id: base.id,
    run_id: run,
    version: 1,
    source: "fixture",
    fixture_key: `score/${sample.id}`,
    parts: output.parts,
    sum: final.sum,
    score: final.score,
    band: final.band,
    capped_by: final.cappedBy,
    intent: output.intent,
    summary: output.summary,
    red_flags: final.flags,
    action: final.action satisfies Action,
    model: "fixture",
    created_at: after(2),
  });
  rows.runs.push({
    id: run,
    lead_id: base.id,
    trigger: "submit",
    step: "all",
    status: stopped ? "failed" : "succeeded",
    started_at: at,
    finished_at: after(sample.id === "L-03" ? 54 : 9),
  });

  step("ack_email", 1, 60, [{ service: "outbox", operation: "Keep in the outbox" }]);
  mail(
    "ack",
    sample.email,
    thankYou({ name: sample.name, reference: base.reference }, at, site),
    after(1),
  );
  step("score", 1, 940, [{ service: "ai_fixture", operation: "Read and score" }], {
    output: { score: final.score, band: final.band, inArea: base.in_area },
  });

  if (spam) {
    for (const name of ["crm_sync", "draft_reply", "notify_owner"] as const) skip(name, "spam");
    return;
  }
  const saved = [
    { service: "hubspot", operation: "Save the contact", http_status: 200 },
    { service: "hubspot", operation: "Save the deal", http_status: 200 },
    { service: "hubspot", operation: "Link the two", http_status: 200 },
  ] as const;
  if (sample.id === "L-03") {
    const down = (attempt: number, seconds: number) =>
      step(
        "crm_sync",
        seconds,
        810,
        [
          saved[0],
          {
            service: "hubspot",
            operation: "Save the deal",
            http_status: 503,
            retryable: true,
            error_message: "HubSpot had a problem (503).",
          },
        ],
        {
          attempt,
          status: "failed",
          error_code: "HUBSPOT_503",
          error_message: "HubSpot had a problem (503).",
        },
      );
    down(1, 6);
    down(2, 19);
    step("crm_sync", 52, 1240, [...saved], { attempt: 3, output: { recorded: true } });
  } else if (stopped) {
    const message = "HubSpot refused it (400): Property values were not valid: hr_project_type";
    step(
      "crm_sync",
      3,
      690,
      [
        saved[0],
        {
          service: "hubspot",
          operation: "Save the deal",
          http_status: 400,
          error_message: message,
        },
      ],
      { status: "failed", error_code: "HUBSPOT_400", error_message: message },
    );
    rows.stopped.push({
      lead_id: base.id,
      run_id: run,
      step: "crm_sync",
      attempts: 1,
      error_code: "HUBSPOT_400",
      error_message: message,
      created_at: after(4),
    });
  } else step("crm_sync", 3, 1130, [...saved], { output: { recorded: true } });

  if (final.band === "hot") {
    step("notify_owner", 3, 45, [{ service: "outbox", operation: "Keep in the outbox" }]);
    mail(
      "owner_alert",
      "Kari",
      ownerAlert({
        name: sample.name,
        phone: sample.phone,
        project: PROJECTS[sample.project],
        budget: BUDGETS[sample.budget],
        timeline: TIMELINES[sample.timeline],
        zip: sample.zip,
        score: final.score,
        summary: output.summary,
        next,
        url: `${site}/dashboard/leads/${base.id}`,
      }),
      after(3),
    );
  } else skip("notify_owner", "not_hot");

  if (!drafted) return skip("draft_reply", "out_of_area");
  step("draft_reply", 3, 980, [{ service: "ai_fixture", operation: "Draft the reply" }], {
    output: { version: 1 },
  });
  const text = (drafts as Record<string, { subject: string; body: string }[]>)[sample.id]![0]!;
  const draft = {
    subject: text.subject,
    body: `${text.body.replaceAll("{{first_name}}", firstName(sample.name)).replaceAll("{{price_list}}", priceList(site))}\n\n${SIGNATURE}`,
  };
  const edited = sample.id === "L-01";
  if (edited)
    draft.body = draft.body.replace(
      "Which days suit you?",
      "I’ll bring the wood samples. Which days suit you?",
    );
  const checks = guard(draft, site);
  const sent = !waiting && !stopped;
  const sentAt = after(edited ? 41_400 : 5400);
  rows.drafts.push({
    lead_id: base.id,
    run_id: run,
    version: 1,
    ...draft,
    status: sent ? "sent" : passes(checks) ? "awaiting_approval" : "blocked",
    checks,
    edited,
    source: "fixture",
    fixture_key: `draft/${sample.id}`,
    model: "fixture",
    created_at: after(4),
    updated_at: sent ? sentAt : after(4),
  });
  if (!sent) return;
  const approval = randomUUID();
  const seconds = (sentAt.getTime() - at.getTime()) / 1000;
  rows.runs.push({
    id: approval,
    lead_id: base.id,
    trigger: "approve",
    step: "send_reply",
    status: "succeeded",
    started_at: sentAt,
    finished_at: after(seconds + 1),
  });
  step(
    "send_reply",
    seconds,
    52,
    [{ service: "outbox", operation: "Keep in the outbox" }],
    {},
    approval,
  );
  mail("reply", sample.email, reply(draft, site), sentAt);
}
