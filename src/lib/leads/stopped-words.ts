import type { StepName } from "../db/schema.ts";

/** Our field names, at either CRM, as the owner knows them. */
const FIELDS: [RegExp, string][] = [
  [/hr_project_type/, "the project type"],
  [/hr_timeline/, "the time frame"],
  [/hr_lead_band|hr_fit_score/, "the score"],
  [/dealstage|pipeline/i, "the pipeline stage"],
  [/\bphone\b/i, "the phone number"],
  [/\bemail\b/i, "the email address"],
  [/\bzip\b|postal/i, "the ZIP code"],
  [/\bamount\b|monetaryValue/i, "the amount"],
];

const BY_HAND: Record<StepName, string> = {
  ack_email: "write to them yourself",
  score: "read the request yourself",
  crm_sync: "save this lead by hand",
  draft_reply: "write the reply yourself",
  notify_owner: "leave it, you’ve seen the lead now",
  send_reply: "write to them yourself",
};

/** What happened and what to do, for somebody who runs a business and not a server. */
export function stoppedWords(
  {
    step,
    error_code: code,
    error_message: detail,
  }: {
    step: StepName;
    error_code: string;
    error_message: string;
  },
  crm: string,
): string {
  const who =
    step === "crm_sync"
      ? crm
      : step === "score" || step === "draft_reply"
        ? "The AI service"
        : "The mail service";
  const or = `or ${BY_HAND[step]}`;
  if (code === "INTERRUPTED") return `This was interrupted halfway. Run it again, ${or}.`;
  if (code === "NO_SCORE") return "This lead has no score yet. Run the score first.";
  if (code === "AI_DECLINED")
    return `${who} didn’t want to answer this one. Please ${BY_HAND[step]}.`;
  if (code === "CRM_BUSY") return "Two tries came at the same time. Run it again.";
  if (/_(401|403)$/.test(code) || code === "AI_KEY")
    return `${who} doesn’t accept the app’s key any more. Put a new key in the settings, then run it again.`;
  if (code === "AI_MODEL")
    return "The AI model in the settings doesn’t exist. Change it there, then run it again.";
  if (/_429$/.test(code)) return `${who} was too busy. Run it again in a few minutes.`;
  if (/_(TIMEOUT|OFFLINE|5\d\d)$/.test(code) || code === "AI_DOWN")
    return `${who} didn’t answer. Run it again in a few minutes, ${or}.`;
  if (code.includes("_NO_FIELD_"))
    return `A field is missing in ${who}. Run the setup again, then run this step again.`;
  if (/_(4\d\d|REFUSED)$/.test(code)) {
    const field = FIELDS.find(([pattern]) => pattern.test(detail))?.[1];
    return field
      ? `${who} didn’t accept ${field}. Run it again, ${or}.`
      : `${who} didn’t accept this. Run it again, ${or}.`;
  }
  return `Something went wrong here. Run it again, ${or}.`;
}
