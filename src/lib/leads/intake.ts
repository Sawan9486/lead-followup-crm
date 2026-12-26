import { randomBytes } from "node:crypto";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { inArea } from "../business.ts";
import { getDb } from "../db/index.ts";
import { leads } from "../db/schema.ts";
import { startRun } from "../pipeline/start.ts";
import { dedupeKey, fingerprint } from "./fingerprint.ts";
import type { LeadInput } from "./form.ts";
import { newReference } from "./reference.ts";

const DAY_MS = 24 * 3_600_000;

export interface Received {
  reference: string;
  /** Opens the page after the form and the thank-you email. */
  token: string;
  duplicate: boolean;
}

/**
 * Stores a request before anything else happens to it, then hands it to the queue. If the queue
 * is down the request is safe and is picked up later. A robot gets the same friendly answer as
 * everybody else, and its request goes no further.
 */
export async function receiveLead(
  input: LeadInput,
  { visitId, robot }: { visitId: string | null; robot: "honeypot" | "fill_time" | null },
  now = new Date(),
): Promise<Received> {
  const key = dedupeKey(input.email, input.message);
  const content = {
    project_type: input.project,
    budget: input.budget,
    timeline: input.timeline,
    zip: input.zip,
    message: input.message,
  };
  const stored = await getDb().transaction(async (tx) => {
    // Two clicks at the same moment take turns here.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
    const [before] = await tx
      .select({ id: leads.id, reference: leads.reference, token: leads.public_token })
      .from(leads)
      .where(
        and(
          eq(leads.dedupe_key, key),
          visitId ? eq(leads.visit_id, visitId) : isNull(leads.visit_id),
          gt(leads.created_at, new Date(now.getTime() - DAY_MS)),
        ),
      )
      .limit(1);
    if (before) return { ...before, duplicate: true };

    for (let attempt = 0; attempt < 5; attempt++) {
      const [lead] = await tx
        .insert(leads)
        .values({
          ...content,
          visit_id: visitId,
          reference: newReference(now),
          created_at: now,
          name: input.name,
          email: input.email,
          phone: input.phone || null,
          preferred_contact: input.contact,
          consent: true,
          status: robot ? "spam" : "received",
          band: robot ? "spam" : null,
          spam_reason: robot,
          in_area: inArea(input.zip),
          dedupe_key: key,
          fingerprint: fingerprint(content),
          public_token: randomBytes(24).toString("base64url"),
        })
        // Somebody else has this reference already: take another one.
        .onConflictDoNothing()
        .returning({ id: leads.id, reference: leads.reference, token: leads.public_token });
      if (lead) return { ...lead, duplicate: false };
    }
    throw new Error("No free reference number");
  });

  if (!stored.duplicate && !robot) await startRun(stored.id, "submit");
  return { reference: stored.reference, token: stored.token, duplicate: stored.duplicate };
}
