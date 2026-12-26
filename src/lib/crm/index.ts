import { getEnv } from "../env.ts";
import type { CrmAdapter } from "./adapter.ts";
import { goHighLevelAdapter } from "./gohighlevel.ts";
import { hubspotAdapter } from "./hubspot.ts";

/** The CRM in the settings. */
export function getCrm(): CrmAdapter {
  const env = getEnv();
  if (env.CRM_PROVIDER === "gohighlevel")
    return goHighLevelAdapter({
      token: env.GOHIGHLEVEL_TOKEN ?? "",
      baseUrl: env.GOHIGHLEVEL_BASE_URL,
      locationId: env.GOHIGHLEVEL_LOCATION_ID ?? "",
      pipelineId: env.GOHIGHLEVEL_PIPELINE_ID ?? "",
      stageId: env.GOHIGHLEVEL_STAGE_ID ?? "",
    });
  return hubspotAdapter({
    token: env.HUBSPOT_ACCESS_TOKEN ?? "",
    baseUrl: env.HUBSPOT_BASE_URL,
    portalId: env.HUBSPOT_PORTAL_ID,
    pipeline: env.HUBSPOT_DEAL_PIPELINE,
    stage: env.HUBSPOT_DEAL_STAGE_NEW,
  });
}
