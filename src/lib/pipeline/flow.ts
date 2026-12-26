import { settle } from "../leads/settle.ts";
import type { StepName } from "../db/schema.ts";
import type { LeadWork } from "./client.ts";
import { finishRun, noteStopped, type Output } from "./record.ts";
import { alertStep, crmStep, draftStep, scoreStep, SINGLE, thankYouStep } from "./steps.ts";

/**
 * Runs a named piece of work, tries it again when it fails, and throws when it gives up. Online
 * that is the queue; in tests a small loop does the same.
 */
export interface StepRunner {
  run<T extends Output | null>(id: string, work: () => Promise<T>): Promise<T>;
}

/**
 * Everything that happens after the form. The thank-you email doesn't wait for the score, and the
 * CRM, the draft and the alert don't wait for each other, so one service that is down holds up
 * nothing else. A step that gives up goes on the owner's list and can be run again on its own.
 */
export async function followUp(work: LeadWork, runner: StepRunner): Promise<void> {
  let ok = true;
  const guarded = async <T extends Output>(
    step: StepName,
    body: (work: LeadWork) => Promise<T>,
  ): Promise<T | null> => {
    try {
      return await runner.run(step, () => body(work));
    } catch {
      ok = false;
      await runner.run(`${step}-stopped`, () => noteStopped(work, step).then(() => null));
      return null;
    }
  };

  const scored = async () => {
    const result = await guarded("score", scoreStep);
    // Without a score the lead is still saved in the CRM. A draft and an alert need one.
    if (!result) return guarded("crm_sync", crmStep);
    if (result.band === "spam") return;
    await Promise.all([
      guarded("crm_sync", crmStep),
      result.inArea && guarded("draft_reply", draftStep),
      result.band === "hot" && guarded("notify_owner", alertStep),
    ]);
  };

  if (work.step === "all") await Promise.all([guarded("ack_email", thankYouStep), scored()]);
  else if (work.step === "score") await scored();
  else await guarded(work.step, SINGLE[work.step]);

  await runner.run("finish", async () => {
    await finishRun(work, ok ? "succeeded" : "failed");
    await settle(work.leadId);
    return null;
  });
}
