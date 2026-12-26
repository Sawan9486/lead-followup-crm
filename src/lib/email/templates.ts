import { FIRM, TIME_ZONE } from "../business.ts";
import { priceList } from "../site.ts";
import { html, type Html } from "./html.ts";

export interface Mail {
  subject: string;
  html: string;
  text: string;
}

export const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? name;

/** "today" before 3 pm on a working day in Denver, otherwise the next working day. */
export function replyWindow(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    weekday: "short",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: string) => parts.find((entry) => entry.type === type)!.value;
  const working = !["Sat", "Sun"].includes(part("weekday"));
  return working && Number(part("hour")) < 15 ? "today" : "by the end of the next working day";
}

const page = (subject: string, body: Html): string =>
  html`<!doctype html>
    <html lang="en-US">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width" />
        <title>${subject}</title>
      </head>
      <body style="margin:0;padding:24px;background:#ffffff">
        <div
          style="max-width:680px;font:16px/1.55 Arial,Helvetica,sans-serif;color:#0b1f44;overflow-wrap:anywhere"
        >
          ${body}
        </div>
      </body>
    </html>`.text.replace(/\s*\n\s*/g, " ");

/** Plain text to HTML: paragraphs, line breaks and the link to our prices. Everything else is escaped. */
const paragraphs = (text: string, link: string): Html[] =>
  text.split(/\n{2,}/).map(
    (paragraph) =>
      html`<p style="margin:0 0 16px">
        ${paragraph.split("\n").flatMap((line, i) => {
          const words = line
            .split(link)
            .flatMap((bit, n) =>
              n > 0
                ? [html`<a href="${link}" style="color:#0b1f44">${link}</a>`, html`${bit}`]
                : [html`${bit}`],
            );
          return i > 0 ? [html`<br />`, ...words] : words;
        })}
      </p>`,
  );

const letter = (subject: string, text: string, link: string): Mail => ({
  subject,
  text,
  html: page(subject, html`${paragraphs(text, link)}`),
});

/** Sent to everybody who asks, in the same words every time. */
export const thankYou = (
  lead: { name: string; reference: string },
  now: Date,
  site: string,
): Mail =>
  letter(
    `We got your request (${lead.reference})`,
    `Hi ${firstName(lead.name)},

Thanks for asking about your project. Your request number is ${lead.reference}.

Kari reads every request herself and will reply ${replyWindow(now)}. If it's urgent, call ${FIRM.phone} between 7\u00a0am and 5\u00a0pm, Monday to Friday.

You can see our typical prices here: ${priceList(site)}

${FIRM.name}
${FIRM.base}`,
    priceList(site),
  );

export const reply = (draft: { subject: string; body: string }, site: string): Mail =>
  letter(draft.subject, draft.body, priceList(site));

export interface AlertFacts {
  name: string;
  phone: string | null;
  project: string;
  budget: string;
  timeline: string;
  zip: string;
  score: number;
  summary: string;
  next: string;
  url: string;
}

export function ownerAlert(lead: AlertFacts): Mail {
  const subject = `Hot lead: ${lead.project} in ${lead.zip}, score ${lead.score}`;
  const rows: [string, string][] = [
    ["Name", lead.name],
    ["Phone", lead.phone ?? "Not given"],
    ["Project", lead.project],
    ["Budget", lead.budget],
    ["When", lead.timeline],
    ["ZIP code", lead.zip],
    ["Score", `${lead.score} of 100`],
    ["Next", lead.next],
  ];
  return {
    subject,
    text: `${lead.summary}\n\n${rows.map(([name, value]) => `${name}: ${value}`).join("\n")}\n\nOpen the lead: ${lead.url}`,
    html: page(
      subject,
      html`<p style="margin:0 0 16px">${lead.summary}</p>
        <table style="border-collapse:collapse;margin:0 0 20px">
          ${rows.map(
            ([name, value]) =>
              html`<tr>
                <th
                  scope="row"
                  style="text-align:left;font-weight:normal;color:#455778;padding:4px 20px 4px 0;vertical-align:top"
                >
                  ${name}
                </th>
                <td style="padding:4px 0">${value}</td>
              </tr>`,
          )}
        </table>
        <p style="margin:0">
          <a href="${lead.url}" style="color:#0b1f44;font-weight:bold">Open the lead</a>
        </p>`,
    ),
  };
}

export const signInLink = (url: string): Mail => ({
  subject: "Your sign-in link",
  text: `Open this link to sign in to the ${FIRM.short} console. It works once, for 10 minutes.\n\n${url}\n\nIf you didn't ask for it, ignore this email.`,
  html: page(
    "Your sign-in link",
    html`<p style="margin:0 0 16px">
        Open this link to sign in to the ${FIRM.short} console. It works once, for 10 minutes.
      </p>
      <p style="margin:0 0 16px">
        <a href="${url}" style="color:#0b1f44;font-weight:bold">Sign in</a>
      </p>
      <p style="margin:0">If you didn't ask for it, ignore this email.</p>`,
  ),
});
