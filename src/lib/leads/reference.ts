import { randomInt } from "node:crypto";
import { TIME_ZONE } from "../business.ts";

/** The number a person can quote on the phone: HR-2611-0042. */
export function newReference(now = new Date(), number = randomInt(1000, 10_000)): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    year: "2-digit",
    month: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((entry) => entry.type === type)!.value;
  return `HR-${part("year")}${part("month")}-${String(number).padStart(4, "0")}`;
}
