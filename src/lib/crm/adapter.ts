import type { ScoreParts } from "../ai/schemas.ts";
import type { Budget, Contact, Project, Timeline } from "../business.ts";
import type { Provider } from "./label.ts";

/** A lead as every CRM gets it. */
export interface CrmLead {
  leadId: string;
  /** Marks every record this app makes, and whose copy of the demo it belongs to. */
  owner: string;
  reference: string;
  createdAt: Date;
  contact: { email: string; firstName: string; lastName: string; phone: string; zip: string };
  preferredContact: Contact;
  title: string;
  project: Project;
  budget: Budget;
  timeline: Timeline;
  /** In dollars, or null when they didn't say. */
  budgetFrom: number | null;
  message: string;
  /** Null when scoring stopped: the lead is saved anyway. */
  score: {
    score: number;
    band: string;
    summary: string;
    redFlags: string[];
    parts: ScoreParts | null;
    nextStep: string;
  } | null;
}
export interface CrmRecord {
  contactId: string;
  dealId: string;
}

/** Runs a request and writes it down. The name is what the timeline shows. */
export type Logged = <T>(
  operation: string,
  work: () => Promise<{ status?: number; value: T }>,
) => Promise<T>;

/**
 * What the app needs from a CRM. `save` may be called any number of times, also after a call whose
 * answer got lost, and there is still one contact and one deal.
 */
export interface CrmAdapter {
  provider: Provider;
  save(lead: CrmLead, known: CrmRecord | null, log: Logged): Promise<CrmRecord>;
  /** Removes records this app made for these owners' copies. Returns how many. */
  removeOld(keep: (owner: string) => boolean, deadline: number): Promise<number>;
  /** Where a person can open the deal, if that is known. */
  dealUrl(dealId: string): string | null;
}
