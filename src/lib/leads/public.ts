import { and, eq } from "drizzle-orm";
import { getDb } from "../db/index.ts";
import { emails, leads } from "../db/schema.ts";

const DAY_MS = 24 * 3_600_000;

/** What the person who sent a request may see of it: the number and the thank-you email. */
export async function leadByToken(token: unknown) {
  if (typeof token !== "string" || !/^[\w-]{32}$/.test(token)) return null;
  const [lead] = await getDb().select().from(leads).where(eq(leads.public_token, token));
  return lead && Date.now() - lead.created_at.getTime() < DAY_MS ? lead : null;
}

export async function thankYouFor(leadId: string) {
  const [mail] = await getDb()
    .select({
      subject: emails.subject,
      html: emails.html,
      text: emails.text_body,
      to: emails.intended_to,
    })
    .from(emails)
    .where(and(eq(emails.lead_id, leadId), eq(emails.kind, "ack")));
  return mail ?? null;
}
