import { z } from "zod";
import { call, refusal } from "../http.ts";
import { Trouble } from "../trouble.ts";
import type { CrmAdapter, CrmLead, CrmRecord, Logged } from "./adapter.ts";
import { describe } from "./describe.ts";
import { OWNER } from "./owner.ts";

/** The dated version of HubSpot's API this was written for. */
export const HUBSPOT_VERSION = "2026-09";
const VERSION = HUBSPOT_VERSION;

export interface HubSpotSettings {
  token: string;
  baseUrl: string;
  portalId: string | undefined;
  pipeline: string;
  stage: string;
}

const Batch = z.object({
  results: z.array(z.object({ id: z.string() })).default([]),
  errors: z.array(z.object({ message: z.string().default("") })).default([]),
});
const Found = z.object({
  results: z.array(
    z.object({ id: z.string(), properties: z.record(z.string(), z.string().nullable()) }),
  ),
});

/**
 * A free account allows few fields of our own, so most of it goes into fields HubSpot has. Ours
 * are for what the app needs itself and what an owner sorts by.
 */
const contactProperties = (lead: CrmLead) => ({
  email: lead.contact.email,
  firstname: lead.contact.firstName,
  lastname: lead.contact.lastName,
  phone: lead.contact.phone,
  zip: lead.contact.zip,
  message: lead.message,
  hr_demo_copy: lead.owner,
});
const dealProperties = (lead: CrmLead) => ({
  dealname: lead.title,
  description: describe(lead),
  // The lower end of what they said they can spend.
  ...(lead.budgetFrom !== null && { amount: String(lead.budgetFrom) }),
  hr_lead_id: lead.leadId,
  hr_demo_copy: lead.owner,
  hr_project_type: lead.project,
  hr_timeline: lead.timeline,
  ...(lead.score && {
    hr_fit_score: String(lead.score.score),
    hr_lead_band: lead.score.band,
    hr_next_step: lead.score.nextStep,
  }),
});

export function hubspotAdapter(settings: HubSpotSettings): CrmAdapter {
  const request = (method: "GET" | "POST" | "PATCH" | "PUT", path: string, body?: unknown) =>
    call({
      who: "HubSpot",
      code: "HUBSPOT",
      method,
      url: `${settings.baseUrl}${path}`,
      headers: { Authorization: `Bearer ${settings.token}` },
      ...(body !== undefined && { body }),
    });

  /** Makes the record, or changes the one that already has this unique value. */
  async function upsert(type: "contacts" | "deals", idProperty: string, input: object) {
    const { status, body } = await request("POST", `/crm/objects/${VERSION}/${type}/batch/upsert`, {
      inputs: [{ idProperty, ...input }],
    });
    const { results, errors } = Batch.parse(body);
    // "207" means some of the batch failed. Ours has one record in it.
    const id = results[0]?.id;
    if (!id) {
      const { reason, noField } = refusal(errors[0]?.message);
      throw new Trouble(
        noField ? "HUBSPOT_NO_FIELD_REFUSED" : "HUBSPOT_REFUSED",
        `HubSpot refused it: ${reason || "no reason given"}`,
        { retryable: false, httpStatus: status },
      );
    }
    return { status, value: id };
  }

  async function saveDeal(lead: CrmLead, known: CrmRecord | null, log: Logged): Promise<string> {
    const properties = dealProperties(lead);
    if (known) {
      try {
        // The stage stays as it is: somebody may have moved the deal on.
        return await log("Update the deal", async () => {
          const path = `/crm/objects/${VERSION}/deals/${encodeURIComponent(known.dealId)}`;
          const { status } = await request("PATCH", path, { properties });
          return { status, value: known.dealId };
        });
      } catch (error) {
        // Somebody deleted it over there: make it again.
        if (!(error instanceof Trouble && error.httpStatus === 404)) throw error;
      }
    }
    return log("Save the deal", () =>
      upsert("deals", "hr_lead_id", {
        id: lead.leadId,
        properties: {
          ...properties,
          pipeline: settings.pipeline,
          dealstage: settings.stage,
        },
      }),
    );
  }

  return {
    provider: "hubspot",

    async save(lead, known, log) {
      const contactId = await log("Save the contact", () =>
        upsert("contacts", "email", {
          id: lead.contact.email,
          properties: contactProperties(lead),
        }),
      );
      const dealId = await saveDeal(lead, known, log);
      await log("Link the two", async () => {
        const path = `/crm/objects/${VERSION}/deals/${encodeURIComponent(dealId)}/associations/default/contacts/${encodeURIComponent(contactId)}`;
        const { status } = await request("PUT", path);
        return { status, value: null };
      });
      return { contactId, dealId };
    },

    async removeOld(keep, deadline) {
      let removed = 0;
      for (const type of ["deals", "contacts"] as const) {
        let after: string | undefined;
        do {
          // Search is limited to a few requests a second.
          await pause(300);
          const { body } = await request("POST", `/crm/objects/${VERSION}/${type}/search`, {
            // Only records with our own property. Nothing else in the account can match.
            filterGroups: [
              { filters: [{ propertyName: "hr_demo_copy", operator: "HAS_PROPERTY" }] },
            ],
            properties: ["hr_demo_copy"],
            sorts: [{ propertyName: "hs_object_id", direction: "ASCENDING" }],
            limit: 100,
            ...(after && { after }),
          });
          const { results } = Found.parse(body);
          const old = results.filter(({ properties }) => {
            const owner = properties.hr_demo_copy;
            return typeof owner === "string" && OWNER.test(owner) && !keep(owner);
          });
          if (old.length > 0) {
            await request("POST", `/crm/objects/${VERSION}/${type}/batch/archive`, {
              inputs: old.map(({ id }) => ({ id })),
            });
            removed += old.length;
          }
          after = z
            .object({ paging: z.object({ next: z.object({ after: z.string() }) }) })
            .safeParse(body).data?.paging.next.after;
        } while (after && Date.now() < deadline);
      }
      return removed;
    },

    dealUrl: (dealId) =>
      settings.portalId
        ? `https://app.hubspot.com/contacts/${settings.portalId}/record/0-3/${encodeURIComponent(dealId)}`
        : null,
  };
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
