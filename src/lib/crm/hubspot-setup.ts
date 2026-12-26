import { z } from "zod";
import { PROJECTS, TIMELINES } from "../business.ts";
import { call } from "../http.ts";
import { Trouble } from "../trouble.ts";
import { HUBSPOT_VERSION, type HubSpotSettings } from "./hubspot.ts";

const GROUP = { name: "lead_followup", label: "Lead follow-up" };

type Property = {
  name: string;
  label: string;
  type: string;
  fieldType: string;
  options?: object[];
  hasUniqueValue?: boolean;
};
const text = (name: string, label: string, more = {}): Property => ({
  name,
  label,
  type: "string",
  fieldType: "text",
  ...more,
});
const choice = (name: string, label: string, options: Record<string, string>): Property => ({
  name,
  label,
  type: "enumeration",
  fieldType: "select",
  options: Object.entries(options).map(([value, name], i) => ({
    value,
    label: name,
    displayOrder: i,
    hidden: false,
  })),
});

/** The fields this app makes: eight, because a free account allows only a few. */
export const PROPERTIES: Record<"contacts" | "deals", Property[]> = {
  // Our own mark tells the records of this app from everything else.
  contacts: [text("hr_demo_copy", "Demo copy")],
  deals: [
    // HubSpot itself refuses a second deal with the same number.
    text("hr_lead_id", "Lead number (app)", { hasUniqueValue: true }),
    text("hr_demo_copy", "Demo copy"),
    { name: "hr_fit_score", label: "Score", type: "number", fieldType: "number" },
    choice("hr_lead_band", "Hot, warm or cold", { hot: "Hot", warm: "Warm", cold: "Cold" }),
    choice("hr_project_type", "Project", PROJECTS),
    choice("hr_timeline", "When", TIMELINES),
    // HubSpot has a "Next step" of its own, and two fields can't share a label.
    text("hr_next_step", "Next step (app)"),
  ],
};

const Limits = z.object({ overallLimit: z.number(), overallUsage: z.number() });
const Names = z.object({ results: z.array(z.object({ name: z.string() })) });

export interface SetUp {
  made: string[];
  there: number;
  /** Own fields the account had free before, or null when HubSpot didn't say. */
  free: number | null;
}

/**
 * Looks at how many fields the account still allows, then makes the missing ones. If they don't
 * all fit it makes none. What is there already stays, so it can run any time.
 */
export async function setUpHubSpot(
  settings: Pick<HubSpotSettings, "token" | "baseUrl">,
): Promise<SetUp> {
  const request = (method: "GET" | "POST", path: string, body?: object) =>
    call({
      who: "HubSpot",
      code: "HUBSPOT",
      method,
      url: `${settings.baseUrl}/crm/${path}`,
      headers: { Authorization: `Bearer ${settings.token}` },
      ...(body && { body }),
    });

  const missing: { type: "contacts" | "deals"; property: Property }[] = [];
  let there = 0;
  for (const type of ["contacts", "deals"] as const) {
    const { body } = await request("GET", `properties/${HUBSPOT_VERSION}/${type}`);
    const names = new Set(Names.parse(body).results.map(({ name }) => name));
    for (const property of PROPERTIES[type])
      if (names.has(property.name)) there++;
      else missing.push({ type, property });
  }

  let free: number | null = null;
  try {
    const { body } = await request("GET", `limits/${HUBSPOT_VERSION}/custom-properties`);
    const limits = Limits.parse(body);
    free = Math.max(limits.overallLimit - limits.overallUsage, 0);
  } catch {
    // Not every key may read this. HubSpot still says no when it is full.
  }
  if (free !== null && missing.length > free)
    throw new Trouble(
      "HUBSPOT_FULL",
      `HubSpot has room for ${free} more own ${free === 1 ? "field" : "fields"} and the app needs ${missing.length}. Nothing was made. Delete some you don’t use, under Settings, Properties, and run this again.`,
      { retryable: false },
    );

  for (const type of new Set(missing.map((entry) => entry.type)))
    try {
      await request("POST", `properties/${HUBSPOT_VERSION}/${type}/groups`, {
        ...GROUP,
        displayOrder: -1,
      });
    } catch (error) {
      if (!(error instanceof Trouble && error.httpStatus === 409)) throw error;
    }
  const made: string[] = [];
  for (const { type, property } of missing) {
    await request("POST", `properties/${HUBSPOT_VERSION}/${type}`, {
      ...property,
      groupName: GROUP.name,
    });
    made.push(`${type}: ${property.name}`);
  }
  return { made, there, free };
}
