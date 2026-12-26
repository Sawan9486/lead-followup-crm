import { z } from "zod";
import { call, type HttpRequest } from "../http.ts";
import { Trouble } from "../trouble.ts";
import type { CrmAdapter, CrmLead, Logged } from "./adapter.ts";
import { describe } from "./describe.ts";
import { OWNER } from "./owner.ts";

/** The dated version of HighLevel's API this was written for. */
export const HIGHLEVEL_VERSION = "2021-07-28";
/** On every contact this app makes. Nothing without it is ever removed. */
const TAG = "lead-followup";

export interface HighLevelSettings {
  token: string;
  baseUrl: string;
  locationId: string;
  pipelineId: string;
  stageId: string;
}

const id = z.object({ id: z.string().min(1) });
const Contact = z.object({ contact: id });
const Opportunity = z.object({ opportunity: id });
const Opportunities = z.object({ opportunities: z.array(id).default([]) });
const Notes = z.object({
  notes: z.array(z.object({ id: z.string(), body: z.string().nullish() })).default([]),
});
const Contacts = z.object({
  contacts: z
    .array(
      z.object({
        id: z.string(),
        email: z.string().nullish(),
        tags: z.array(z.string()).nullish(),
      }),
    )
    .default([]),
});
const Pipelines = z.object({
  pipelines: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      stages: z.array(z.object({ id: z.string(), name: z.string() })).default([]),
    }),
  ),
});

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const path = (...parts: string[]) => parts.map(encodeURIComponent).join("/");

const requester =
  ({ token, baseUrl }: Pick<HighLevelSettings, "token" | "baseUrl">) =>
  (method: HttpRequest["method"], to: string, body?: unknown) =>
    call({
      who: "HighLevel",
      code: "HIGHLEVEL",
      method,
      url: `${baseUrl}${to}`,
      headers: { Authorization: `Bearer ${token}`, Version: HIGHLEVEL_VERSION },
      ...(body !== undefined && { body }),
    });

/** An answer without the one thing we need from it isn't worth another try. */
function read<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  throw new Trouble("HIGHLEVEL_REFUSED", "HighLevel gave an answer this app doesn’t know.", {
    retryable: false,
  });
}

/**
 * HighLevel, the second CRM. A deal is called an opportunity there. It keeps one opportunity per
 * contact and pipeline, so a second request from the same person updates the first one.
 */
export function goHighLevelAdapter(settings: HighLevelSettings): CrmAdapter {
  const request = requester(settings);
  const { locationId, pipelineId, stageId } = settings;
  const missing = (error: unknown) => error instanceof Trouble && error.httpStatus === 404;

  async function saveOpportunity(
    lead: CrmLead,
    contactId: string,
    known: string | null,
    log: Logged,
  ): Promise<string> {
    const fields = {
      name: lead.title,
      ...(lead.budgetFrom !== null && { monetaryValue: lead.budgetFrom }),
    };
    if (known)
      try {
        // Without stage and status: somebody may have moved it on.
        return await log("Update the opportunity", async () => {
          const { status } = await request("PUT", `/opportunities/${path(known)}`, fields);
          return { status, value: known };
        });
      } catch (error) {
        // Somebody deleted it over there: make it again.
        if (!missing(error)) throw error;
      }
    return log("Save the opportunity", async () => {
      const { status, body } = await request("POST", "/opportunities/upsert", {
        ...fields,
        locationId,
        contactId,
        pipelineId,
        pipelineStageId: stageId,
        status: "open",
      });
      return { status, value: read(Opportunity, body).opportunity.id };
    });
  }

  return {
    provider: "gohighlevel",

    async save(lead, known, log) {
      const contactId = await log("Save the contact", async () => {
        const { status, body } = await request("POST", "/contacts/upsert", {
          locationId,
          email: lead.contact.email,
          firstName: lead.contact.firstName,
          lastName: lead.contact.lastName,
          ...(lead.contact.phone && { phone: lead.contact.phone }),
          postalCode: lead.contact.zip,
          source: "Quote form",
        });
        return { status, value: read(Contact, body).contact.id };
      });
      // Its own call, because tags in the first one would replace what the contact has.
      await log("Tag the contact", async () => {
        const { status } = await request("POST", `/contacts/${path(contactId)}/tags`, {
          tags: [TAG, lead.owner, ...(lead.score ? [`lead-${lead.score.band}`] : [])],
        });
        return { status, value: null };
      });
      const dealId = await saveOpportunity(lead, contactId, known?.dealId ?? null, log);
      await log("Write the note", async () => {
        const notes = `/contacts/${path(contactId)}/notes`;
        const text = describe(lead);
        // Its first line is the request's number. That finds the note of an earlier try.
        const first = text.split("\n")[0]!;
        const { body } = await request("GET", notes);
        const before = read(Notes, body).notes.find((note) => note.body?.includes(first));
        const { status } = before
          ? await request("PUT", `${notes}/${path(before.id)}`, { body: text })
          : await request("POST", notes, { body: text });
        return { status, value: null };
      });
      return { contactId, dealId };
    },

    async removeOld(keep, deadline) {
      const seen = new Set<string>();
      for (let page = 1; Date.now() < deadline;) {
        const { body } = await request("POST", "/contacts/search", {
          locationId,
          query: "demo-",
          page,
          pageLimit: 100,
        });
        const { contacts } = read(Contacts, body);
        // The search is only a first sieve. What counts is our tag and our mark on the address.
        const old = contacts.filter(({ id, email, tags }) => {
          const mark = /\+(demo-[0-9a-z]+)@/.exec(email ?? "")?.[1];
          return !seen.has(id) && tags?.includes(TAG) && mark && OWNER.test(mark) && !keep(mark);
        });
        for (const contact of old) {
          if (Date.now() >= deadline) break;
          const query = new URLSearchParams({ location_id: locationId, contact_id: contact.id });
          const found = await request("GET", `/opportunities/search?${query}`);
          const parts = read(Opportunities, found.body).opportunities.map(
            (opportunity) => `/opportunities/${path(opportunity.id)}`,
          );
          for (const target of [...parts, `/contacts/${path(contact.id)}`]) {
            // At most 100 requests in 10 seconds are allowed.
            await pause(120);
            await request("DELETE", target).catch((error: unknown) => {
              if (!missing(error)) throw error;
            });
          }
          seen.add(contact.id);
        }
        if (contacts.length < 100) break;
        // What was removed makes room, so the same page brings others.
        if (old.length === 0) page++;
      }
      return seen.size;
    },

    // Its web addresses aren't documented, so there is no link that might lead nowhere.
    dealUrl: () => null,
  };
}

/** The pipelines and stages of the account, to pick the two numbers the settings need. */
export async function listPipelines(
  settings: Pick<HighLevelSettings, "token" | "baseUrl" | "locationId">,
) {
  const query = new URLSearchParams({ locationId: settings.locationId });
  const { body } = await requester(settings)("GET", `/opportunities/pipelines?${query}`);
  return read(Pipelines, body).pipelines;
}
