import { expect, test } from "vitest";
import type { StepName } from "../db/schema";
import { stoppedWords } from "./stopped-words";

const say = (step: StepName, error_code: string, error_message = "") =>
  stoppedWords({ step, error_code, error_message }, "HubSpot");

test.each<[StepName, string, string, string]>([
  [
    "crm_sync",
    "HUBSPOT_400",
    "HubSpot refused it (400): Property values were not valid: hr_project_type",
    "HubSpot didn’t accept the project type. Run it again, or save this lead by hand.",
  ],
  [
    "crm_sync",
    "HUBSPOT_NO_FIELD_400",
    'HubSpot refused it (400): Property "hr_next_step" does not exist',
    "A field is missing in HubSpot. Run the setup again, then run this step again.",
  ],
  [
    "crm_sync",
    "HUBSPOT_422",
    "HubSpot refused it (422): nope",
    "HubSpot didn’t accept this. Run it again, or save this lead by hand.",
  ],
  [
    "crm_sync",
    "HUBSPOT_503",
    "",
    "HubSpot didn’t answer. Run it again in a few minutes, or save this lead by hand.",
  ],
  [
    "ack_email",
    "RESEND_401",
    "",
    "The mail service doesn’t accept the app’s key any more. Put a new key in the settings, then run it again.",
  ],
  [
    "score",
    "AI_DECLINED",
    "",
    "The AI service didn’t want to answer this one. Please read the request yourself.",
  ],
  [
    "draft_reply",
    "UNEXPECTED",
    "",
    "Something went wrong here. Run it again, or write the reply yourself.",
  ],
])("%s with %s", (step, code, detail, words) => expect(say(step, code, detail)).toBe(words));

test("no sentence shows a code, whatever stopped", () => {
  for (const code of [
    "HUBSPOT_400",
    "HUBSPOT_REFUSED",
    "HUBSPOT_NO_FIELD_400",
    "AI_SHAPE",
    "GONE",
    "INTERRUPTED",
    "AI_429",
  ])
    for (const step of ["ack_email", "score", "crm_sync", "draft_reply", "send_reply"] as const)
      expect(say(step, code, "x_y (400)")).not.toMatch(/[_\d]/);
});
