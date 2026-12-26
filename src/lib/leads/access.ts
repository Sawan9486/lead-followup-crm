import { and, eq, isNull, not, or, type SQL } from "drizzle-orm";
import { leads } from "../db/schema.ts";
import type { Person } from "../people.ts";

/**
 * Which leads a person may see and work on. Every query of the console goes through here.
 * A visitor: their own copy and what they sent. The owner: the own list, and every request that
 * came in through the form, but not the visitors' copies of the samples.
 */
export const visibleTo = (person: Person): SQL =>
  person.role === "demo"
    ? eq(leads.visit_id, person.visitId)
    : or(isNull(leads.visit_id), not(leads.is_sample))!;

export const leadOf = (person: Person, leadId: string): SQL =>
  and(eq(leads.id, leadId), visibleTo(person))!;
