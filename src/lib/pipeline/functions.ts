import { cron, NonRetriableError, RetryAfterError } from "inngest";
import { asTrouble } from "../trouble.ts";
import { inngest, leadWork } from "./client.ts";
import { followUp } from "./flow.ts";
import { sweep } from "./sweep.ts";

/** Four more tries after the first, with growing pauses. */
export const RETRIES = 4;

const followUpLead = inngest.createFunction(
  {
    id: "follow-up-lead",
    name: "Follow up a lead",
    triggers: [leadWork],
    retries: RETRIES,
    // One lead, one step at a time, whatever was clicked or delivered twice.
    concurrency: { key: "event.data.leadId", limit: 1 },
  },
  async ({ event, step }) => {
    await followUp(event.data, {
      run: async (id, work) => {
        const result = await step.run(id, async () => {
          try {
            return await work();
          } catch (error) {
            const trouble = asTrouble(error);
            if (!trouble.retryable) throw new NonRetriableError(trouble.message);
            if (trouble.waitMs) throw new RetryAfterError(trouble.message, trouble.waitMs);
            throw trouble;
          }
        });
        return result as Awaited<ReturnType<typeof work>>;
      },
    });
  },
);

const hourlySweep = inngest.createFunction(
  {
    id: "sweep",
    name: "Pick up what was left behind",
    // Once an hour is 720 executions a month. The free plan has 50,000.
    triggers: [cron("7 * * * *")],
    retries: 0,
  },
  // Without steps of its own a run counts once.
  () => sweep(),
);

export const functions = [followUpLead, hourlySweep];
