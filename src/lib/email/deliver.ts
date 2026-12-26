import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db/index.ts";
import { emails } from "../db/schema.ts";
import { getEnv } from "../env.ts";
import { call } from "../http.ts";
import { allowStrictly } from "../limits/ratelimit.ts";
import { callOutside, type StepContext } from "../pipeline/record.ts";
import type { Mail } from "./templates.ts";

type Kind = "ack" | "reply" | "owner_alert";

/** Sends to the owner's own inbox, the only real one. The address comes from the settings. */
export async function sendToOwner(
  mail: Mail,
  idempotencyKey: string,
): Promise<{ status: number; id: string | null }> {
  const env = getEnv();
  const { status, body } = await call({
    who: "The mail service",
    code: "MAIL",
    method: "POST",
    url: `${env.RESEND_BASE_URL}/emails`,
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Idempotency-Key": idempotencyKey,
    },
    body: {
      from: env.EMAIL_FROM,
      to: [env.OWNER_EMAIL],
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
    },
  });
  return { status, id: z.object({ id: z.string() }).safeParse(body).data?.id ?? null };
}

/**
 * The one way out for every email. The row with its unique key is written first, so a step that
 * runs again finds it and doesn't write a second one. Mail to a person who asked stays in the
 * outbox: it is shown in the demo and never sent.
 */
export async function deliver(
  context: StepContext,
  email: { kind: Kind; to: string; mail: Mail; key: string; real: boolean },
): Promise<{ delivered: boolean; first: boolean }> {
  const db = getDb();
  const env = getEnv();
  const real =
    email.kind === "owner_alert" &&
    email.real &&
    Boolean(env.RESEND_API_KEY) &&
    (await allowStrictly("owner-mail", env.OWNER_ALERT_DAILY_CAP, "1 d"));
  const [made] = await db
    .insert(emails)
    .values({
      lead_id: context.leadId,
      kind: email.kind,
      intended_to: email.to,
      subject: email.mail.subject,
      html: email.mail.html,
      text_body: email.mail.text,
      idempotency_key: email.key,
      status: real ? "sending" : "outbox",
      created_at: new Date(),
      ...(!real && { sent_at: new Date() }),
    })
    .onConflictDoNothing()
    .returning();
  const row =
    made ?? (await db.select().from(emails).where(eq(emails.idempotency_key, email.key)))[0]!;
  // Still "sending": a try before this one got no answer. The same key makes asking again safe.
  if (row.status === "sending") {
    const id = await callOutside(context, "resend", "Send to the owner", async () => {
      const sent = await sendToOwner(email.mail, email.key);
      return { status: sent.status, value: sent.id };
    });
    await db
      .update(emails)
      .set({ status: "sent", delivered: true, provider_id: id, sent_at: new Date() })
      .where(eq(emails.id, row.id));
    return { delivered: true, first: true };
  }
  if (made)
    await callOutside(context, "outbox", "Keep in the outbox", () =>
      Promise.resolve({ value: null }),
    );
  return { delivered: row.delivered, first: Boolean(made) };
}
