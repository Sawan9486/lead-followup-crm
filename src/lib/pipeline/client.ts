import { eventType, Inngest } from "inngest";
import { z } from "zod";
import type { RunScope } from "../db/schema.ts";

/** The queue. Keys and the local switch come from the environment (see env.ts). */
export const inngest = new Inngest({ id: "lead-followup" });

export interface LeadWork {
  leadId: string;
  runId: string;
  /** "all" after the form, or one step that is run again. */
  step: RunScope;
}

export const leadWork = eventType("lead/work", {
  schema: z.object({
    leadId: z.uuid(),
    runId: z.uuid(),
    step: z.enum([
      "all",
      "ack_email",
      "score",
      "crm_sync",
      "draft_reply",
      "notify_owner",
      "send_reply",
    ]),
  }),
});
