import { MOST, PART_NAMES } from "../ai/schemas.ts";
import { BUDGETS, CONTACTS, TIMELINES } from "../business.ts";
import { PART_WORDS } from "../words.ts";
import type { CrmLead } from "./adapter.ts";

/** Everything a person wants to know about a lead, as one plain text for the CRM. */
export function describe(lead: CrmLead): string {
  const { score } = lead;
  return [
    `Request ${lead.reference}`,
    ...(score
      ? [
          score.summary,
          "",
          `Score ${score.score} of 100`,
          ...(score.parts
            ? PART_NAMES.map(
                (name) =>
                  `${PART_WORDS[name]}, ${score.parts![name].points} of ${MOST[name]}: ${score.parts![name].why}`,
              )
            : []),
          ...(score.redFlags.length > 0 ? [`Watch out: ${score.redFlags.join(", ")}`] : []),
        ]
      : ["Not scored yet"]),
    "",
    `Budget: ${BUDGETS[lead.budget]}`,
    `When: ${TIMELINES[lead.timeline]}`,
    `Best way to reach them: ${CONTACTS[lead.preferredContact].toLowerCase()}`,
    "",
    "They wrote:",
    lead.message,
  ].join("\n");
}
