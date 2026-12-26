import { createHash, randomUUID } from "node:crypto";
import { and, eq, isNull, lt, or } from "drizzle-orm";
import type { RedFlag } from "../ai/schemas.ts";
import {
  BUDGET_FROM,
  PROJECTS,
  type Budget,
  type Contact,
  type Project,
  type Timeline,
} from "../business.ts";
import { getDb } from "../db/index.ts";
import { crmLinks, type leads, type leadScores } from "../db/schema.ts";
import { callOutside, type StepContext } from "../pipeline/record.ts";
import { Trouble } from "../trouble.ts";
import { ACTION_WORDS, FLAG_WORDS } from "../words.ts";
import type { CrmAdapter, CrmLead } from "./adapter.ts";
import { markedAddress, ownerMark } from "./owner.ts";

type Lead = typeof leads.$inferSelect;
type Score = typeof leadScores.$inferSelect;

/** Longer than all requests of one save together. */
const LEASE_MS = 60_000;

export function crmLead(lead: Lead, score: Score | null): CrmLead {
  const [firstName = lead.name, ...rest] = lead.name.split(" ");
  const owner = ownerMark(lead.visit_id);
  return {
    leadId: lead.id,
    owner,
    reference: lead.reference,
    createdAt: lead.created_at,
    contact: {
      email: markedAddress(lead.email, owner),
      firstName,
      lastName: rest.join(" "),
      phone: lead.phone ?? "",
      zip: lead.zip,
    },
    preferredContact: lead.preferred_contact as Contact,
    title: `${lead.name}: ${score ? lead.job : PROJECTS[lead.project_type as Project]} (${lead.reference})`,
    project: lead.project_type as Project,
    budget: lead.budget as Budget,
    timeline: lead.timeline as Timeline,
    budgetFrom: BUDGET_FROM[lead.budget as Budget],
    message: lead.message,
    score: score && {
      score: score.score,
      band: score.band ?? "",
      summary: score.summary,
      redFlags: score.red_flags.map((flag) => FLAG_WORDS[flag as RedFlag] ?? flag),
      parts: score.parts,
      nextStep: ACTION_WORDS[score.action as keyof typeof ACTION_WORDS] ?? score.action,
    },
  };
}

/**
 * Saves a lead in the CRM. One contact and one deal, whatever happens:
 * the CRM itself keeps the address and our lead number unique, a lease lets one step write at a
 * time, and what was saved is remembered with a hash, so the same content isn't sent twice.
 */
export async function syncLead(
  crm: CrmAdapter,
  lead: Lead,
  score: Score | null,
  context: StepContext,
  { force = false } = {},
) {
  const db = getDb();
  const mine = randomUUID();
  const row = and(eq(crmLinks.lead_id, lead.id), eq(crmLinks.provider, crm.provider));
  await db
    .insert(crmLinks)
    .values({ lead_id: lead.id, provider: crm.provider })
    .onConflictDoNothing();
  const [link] = await db
    .update(crmLinks)
    .set({ lease_id: mine, lease_until: new Date(Date.now() + LEASE_MS) })
    .where(and(row, or(isNull(crmLinks.lease_until), lt(crmLinks.lease_until, new Date()))))
    .returning();
  if (!link)
    throw new Trouble("CRM_BUSY", "Another run is saving this lead right now.", {
      retryable: true,
      waitMs: 5000,
    });

  const payload = crmLead(lead, score);
  const hash = createHash("sha256").update(JSON.stringify(payload)).digest("hex");
  const known =
    link.contact_id && link.deal_id ? { contactId: link.contact_id, dealId: link.deal_id } : null;
  try {
    if (known && link.payload_hash === hash && !force) return { ...known, changed: false };
    const saved = await crm.save(payload, known, (operation, work) =>
      callOutside(context, crm.provider, operation, work),
    );
    await db
      .update(crmLinks)
      .set({
        contact_id: saved.contactId,
        deal_id: saved.dealId,
        payload_hash: hash,
        synced_at: new Date(),
      })
      .where(row);
    return { ...saved, changed: true };
  } finally {
    await db
      .update(crmLinks)
      .set({ lease_id: null, lease_until: null })
      .where(and(row, eq(crmLinks.lease_id, mine)));
  }
}
