import { randomUUID } from "node:crypto";

interface Item {
  id: string;
  properties: Record<string, string>;
}
type Kind = "contacts" | "deals";
/** What goes wrong with a call: before anything is saved, or after, with the answer lost. */
export type Fault = 429 | 500 | 503 | { status: number; message: string } | "lost_answer";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers });
const hubspotError = (status: number, message: string) =>
  json({ status: "error", message, correlationId: randomUUID(), category: "ERROR" }, status);

const PROJECT_OPTIONS = [
  "kitchen",
  "bathroom",
  "basement",
  "deck_porch",
  "windows_doors",
  "addition",
  "small_repair",
  "other",
];

/** Some of the fields every HubSpot account has from the start: name and label. */
const OWN_FIELDS: Record<string, [string, string][]> = {
  contacts: [],
  deals: [
    ["hs_next_step", "Next step"],
    ["dealname", "Deal Name"],
    ["description", "Deal Description"],
    ["amount", "Amount"],
    ["dealstage", "Deal Stage"],
    ["pipeline", "Pipeline"],
  ],
};
const TYPE_IDS: Record<string, string> = { contacts: "0-1", deals: "0-3" };

/**
 * A small pretend HubSpot, mail service and Slack, for tests and for work without accounts. The
 * parts that matter are kept: unique values, upserts, missing records, and calls that fail or
 * whose answer gets lost after the record was saved.
 */
export function fakeServices() {
  const store = { contacts: new Map<string, Item>(), deals: new Map<string, Item>() };
  const properties = new Map<string, unknown>();
  const links = new Set<string>();
  const mails = new Map<string, { to: string[]; subject: string; text: string }>();
  const posts: unknown[] = [];
  const calls: { method: string; path: string }[] = [];
  let faults: { match: RegExp; fault: Fault }[] = [];
  let next = 9000;
  // What a free HubSpot account allows, as people report it.
  let fieldLimit = 10;

  const upsert = (
    kind: Kind,
    inputs: { id: string; idProperty: string; properties: Item["properties"] }[],
  ) => {
    const results = inputs.map(({ id, idProperty, properties }) => {
      const found = [...store[kind].values()].find((item) => item.properties[idProperty] === id);
      const item = found ?? { id: String(next++), properties: {} };
      Object.assign(item.properties, properties);
      store[kind].set(item.id, item);
      return { ...item, new: !found };
    });
    return json({ status: "COMPLETE", results });
  };

  function hubspot(method: string, path: string, body: Record<string, unknown>): Response {
    const [, kind, rest = ""] =
      /^\/crm\/objects\/2026-09\/(contacts|deals)\/(.*)$/.exec(path) ?? [];
    if (path === "/crm/limits/2026-09/custom-properties") {
      const own = [...properties.keys()].filter((name) => !name.includes("/groups/")).length;
      return json({ overallLimit: fieldLimit, overallUsage: own, byObjectType: [] });
    }
    if (path.startsWith("/crm/properties/2026-09/")) {
      const type = path.split("/")[4]!;
      const fields = [
        ...OWN_FIELDS[type]!,
        ...[...properties]
          .filter(([name]) => name.startsWith(`${path}/`) && !name.includes("/groups/"))
          .map(([name, field]): [string, string] => [
            name.slice(path.length + 1),
            (field as { label: string }).label,
          ]),
      ];
      if (method === "GET")
        return json({ results: fields.map(([name, label]) => ({ name, label })) });
      const name = `${path}/${body.name as string}`;
      const same = (label: string) => label.toLowerCase() === String(body.label).toLowerCase();
      if (properties.has(name)) return hubspotError(409, "It exists already");
      const twin = path.endsWith("/groups") ? undefined : fields.find(([, label]) => same(label));
      if (twin)
        return hubspotError(
          400,
          `Property labels must be unique. Property ${body.name as string} of object type ${TYPE_IDS[type]} has the same label as property ${twin[0]}`,
        );
      properties.set(name, body);
      return json(body, 201);
    }
    if (kind !== "contacts" && kind !== "deals") return hubspotError(404, "No such address");
    const inputs = body.inputs as {
      id: string;
      idProperty: string;
      properties: Item["properties"];
    }[];
    if (rest === "batch/upsert") {
      const wrong = inputs.find(
        ({ properties }) =>
          properties.hr_project_type && !PROJECT_OPTIONS.includes(properties.hr_project_type),
      );
      return wrong
        ? hubspotError(400, "Property values were not valid: hr_project_type")
        : upsert(kind, inputs);
    }
    if (rest === "batch/archive") {
      for (const { id } of inputs) store[kind].delete(id);
      return new Response(null, { status: 204 });
    }
    if (rest === "search") {
      const from = Number(body.after ?? 0);
      const limit = body.limit as number;
      const all = [...store[kind].values()].filter((item) => item.properties.hr_demo_copy);
      const more = from + limit < all.length;
      return json({
        total: all.length,
        results: all.slice(from, from + limit),
        ...(more && { paging: { next: { after: String(from + limit) } } }),
      });
    }
    const [id = "", ...more] = rest.split("/");
    const item = store[kind].get(id);
    if (!item) return hubspotError(404, "Object not found");
    if (method === "PUT" && more[0] === "associations") {
      links.add(`${id}-${more.at(-1)}`);
      return json({ status: "COMPLETE" });
    }
    if (method === "PATCH") Object.assign(item.properties, body.properties);
    return json(item);
  }

  // HighLevel, kept apart: one contact per address, one opportunity per contact and pipeline.
  const level = {
    contacts: new Map<
      string,
      { id: string; email: string; tags: string[]; [key: string]: unknown }
    >(),
    opportunities: new Map<string, { id: string; contactId: string; [key: string]: unknown }>(),
    notes: new Map<string, { id: string; contactId: string; body: string }>(),
  };
  function highlevel(method: string, url: URL, path: string, body: Record<string, unknown>) {
    const missing = () => json({ statusCode: 404, message: "Not found" }, 404);
    if (path === "/opportunities/pipelines")
      return json({
        pipelines: [{ id: "p1", name: "Remodels", stages: [{ id: "s1", name: "New" }] }],
      });
    if (path === "/contacts/upsert") {
      const email = String(body.email);
      const found = [...level.contacts.values()].find((contact) => contact.email === email);
      const contact = found ?? { id: `c${next++}`, tags: [], email };
      Object.assign(contact, body);
      level.contacts.set(contact.id, contact);
      return json({ new: !found, contact }, 201);
    }
    if (path === "/contacts/search") {
      const from = ((body.page as number) - 1) * (body.pageLimit as number);
      const all = [...level.contacts.values()].filter(({ email }) =>
        email.includes(String(body.query)),
      );
      return json({ contacts: all.slice(from, from + (body.pageLimit as number)) });
    }
    if (path === "/opportunities/upsert") {
      const found = [...level.opportunities.values()].find(
        ({ contactId, pipelineId }) =>
          contactId === body.contactId && pipelineId === body.pipelineId,
      );
      const contactId = String(body.contactId);
      const opportunity = found ?? { id: `o${next++}`, contactId };
      Object.assign(opportunity, body);
      level.opportunities.set(opportunity.id, opportunity);
      return json({ new: !found, opportunity }, found ? 200 : 201);
    }
    if (path === "/opportunities/search") {
      const contactId = url.searchParams.get("contact_id");
      return json({
        opportunities: [...level.opportunities.values()].filter((o) => o.contactId === contactId),
      });
    }
    const [, kind, id = "", part, noteId] = path.split("/");
    if (kind === "opportunities") {
      const opportunity = level.opportunities.get(id);
      if (!opportunity) return missing();
      if (method === "DELETE") level.opportunities.delete(id);
      else Object.assign(opportunity, body);
      return json({ opportunity });
    }
    const contact = level.contacts.get(id);
    if (!contact) return missing();
    if (method === "DELETE") level.contacts.delete(id);
    if (part === "tags") contact.tags = [...new Set([...contact.tags, ...(body.tags as string[])])];
    if (part === "notes") {
      if (method === "GET")
        return json({ notes: [...level.notes.values()].filter((n) => n.contactId === id) });
      const note = { id: noteId ?? `n${next++}`, contactId: id, body: String(body.body) };
      level.notes.set(note.id, note);
    }
    return json({ contact });
  }

  /** Answers one request, or null when the address belongs to none of them. */
  async function handle(request: Request): Promise<Response | null> {
    const url = new URL(request.url);
    const local = /^\/(hubspot|gohighlevel|resend|slack)(\/.*)$/.exec(url.pathname);
    const service =
      local?.[1] ??
      {
        "api.hubapi.com": "hubspot",
        "services.leadconnectorhq.com": "gohighlevel",
        "api.resend.com": "resend",
        "hooks.slack.com": "slack",
      }[url.host];
    const path = local?.[2] ?? url.pathname;
    if (!service) return null;
    if (service !== "slack" && !/^Bearer .+/.test(request.headers.get("authorization") ?? ""))
      return json({ message: "Authentication credentials not found" }, 401);
    calls.push({ method: request.method, path });
    const body = JSON.parse((await request.text()) || "{}") as Record<string, unknown>;

    const i = faults.findIndex(({ match }) => match.test(`${request.method} ${path}`));
    const fault = i >= 0 ? faults.splice(i, 1)[0]!.fault : null;
    if (typeof fault === "object" && fault) return hubspotError(fault.status, fault.message);
    if (fault === 429) return json({ message: "Too many" }, 429, { "Retry-After": "1" });
    if (typeof fault === "number") return hubspotError(fault, "Try later");

    let answer: Response;
    if (service === "hubspot") answer = hubspot(request.method, path, body);
    else if (service === "gohighlevel") answer = highlevel(request.method, url, path, body);
    else if (service === "resend") {
      const key = request.headers.get("idempotency-key") ?? randomUUID();
      if (!mails.has(key)) mails.set(key, body as { to: string[]; subject: string; text: string });
      answer = json({ id: key });
    } else {
      posts.push(body);
      answer = new Response("ok");
    }
    // Everything above has happened. Only the answer doesn't arrive.
    if (fault === "lost_answer") throw new LostAnswer();
    return answer;
  }

  return {
    handle,
    store,
    level,
    links,
    properties,
    mails,
    posts,
    calls,
    /** The next calls that match go wrong like this, in this order. */
    fail(match: RegExp, ...list: Fault[]) {
      faults.push(...list.map((fault) => ({ match, fault })));
    },
    allowFields(limit: number) {
      fieldLimit = limit;
    },
    reset() {
      fieldLimit = 10;
      store.contacts.clear();
      store.deals.clear();
      for (const map of Object.values(level)) map.clear();
      links.clear();
      properties.clear();
      mails.clear();
      posts.length = 0;
      calls.length = 0;
      faults = [];
    },
  };
}
export class LostAnswer extends Error {}
export type FakeServices = ReturnType<typeof fakeServices>;
