import { FIRM } from "../business.ts";
import { ensureVisit } from "../demo/visit.ts";
import { visitorKey } from "../limits/ip.ts";
import { allow } from "../limits/ratelimit.ts";
import { checkForm, type FieldErrors } from "./form.ts";
import { readStamp } from "./form-time.ts";
import { receiveLead, type Received } from "./intake.ts";

/**
 * All visitors together. Many addresses can't fill the database then, and the queue's free month
 * (50,000 executions, 7 for a hot lead) lasts even if every day is a full one.
 */
export const FORMS_PER_DAY = 200;

export type Submitted =
  | ({ ok: true } & Received)
  | { ok: false; http: 422 | 429 | 503; message: string; errors: FieldErrors };

/** The one way in, for the page and for the address that takes JSON. */
export async function submitLead(
  values: Record<string, unknown>,
  headers: Headers,
): Promise<Submitted> {
  const checked = checkForm(values);
  if (!checked.ok)
    return {
      ok: false,
      http: 422,
      message: "Some answers still need a look.",
      errors: checked.errors,
    };
  const stamp = readStamp(String(values.started ?? ""));
  if (stamp === "invalid")
    return {
      ok: false,
      http: 422,
      message: "This page was open for a long time. Please send it once more.",
      errors: {},
    };
  const visitor = visitorKey(headers);
  const within =
    (await allow(`form:${visitor}`, 5, "1 h")) &&
    (await allow(`form-day:${visitor}`, 20, "1 d")) &&
    (await allow("form-all", FORMS_PER_DAY, "1 d"));
  if (!within)
    return {
      ok: false,
      http: 429,
      message: `That’s a lot of requests in a short time. Please call us instead: ${FIRM.phone}.`,
      errors: {},
    };
  const trap = typeof values.company_website === "string" && values.company_website !== "";
  try {
    const visit = await ensureVisit();
    const received = await receiveLead(checked.input, {
      visitId: visit.id,
      robot: trap ? "honeypot" : stamp === "too_fast" ? "fill_time" : null,
    });
    return { ok: true, ...received };
  } catch (error) {
    // Said in the form, so that what was typed stays on the page.
    console.error("request not saved", error instanceof Error ? error.name : "unknown");
    return {
      ok: false,
      http: 503,
      message: `We couldn’t save your request just now. Try again in a minute, or call ${FIRM.phone}.`,
      errors: {},
    };
  }
}
