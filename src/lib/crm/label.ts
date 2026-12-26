import { getEnv } from "../env.ts";

export type Provider = "hubspot" | "gohighlevel";
export const CRM_NAMES: Record<Provider, string> = {
  hubspot: "HubSpot",
  gohighlevel: "HighLevel",
};
/** The real name, for the places where it helps the reader. */
export const crmLabel = (): string => CRM_NAMES[getEnv().CRM_PROVIDER];
