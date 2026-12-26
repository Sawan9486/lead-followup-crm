import { listPipelines } from "../src/lib/crm/gohighlevel.ts";
import { setUpHubSpot } from "../src/lib/crm/hubspot-setup.ts";
import { Trouble } from "../src/lib/trouble.ts";
import { getEnv } from "../src/lib/env.ts";

const env = getEnv();
try {
  if (env.CRM_PROVIDER === "gohighlevel") await showPipelines();
  else await makeFields();
} catch (error) {
  console.error(
    error instanceof Trouble
      ? error.message
      : "The CRM gave an answer this app doesn’t know. Nothing more was made.",
  );
  process.exitCode = 1;
}

async function makeFields() {
  const { made, there, free } = await setUpHubSpot({
    token: env.HUBSPOT_ACCESS_TOKEN ?? "",
    baseUrl: env.HUBSPOT_BASE_URL,
  });
  console.log(
    free === null
      ? "HubSpot didn’t say how many own fields are still free."
      : `Your HubSpot account had room for ${free} more own fields.`,
  );
  console.log(`Made ${made.length}, ${there} were there already.`);
  for (const name of made) console.log(`  ${name}`);
}

/** HighLevel needs nothing made. It needs to know where new opportunities go. */
async function showPipelines() {
  const pipelines = await listPipelines({
    token: env.GOHIGHLEVEL_TOKEN ?? "",
    baseUrl: env.GOHIGHLEVEL_BASE_URL,
    locationId: env.GOHIGHLEVEL_LOCATION_ID ?? "",
  });
  if (pipelines.length === 0)
    console.log("This account has no pipeline yet. Make one under Opportunities.");
  for (const pipeline of pipelines) {
    console.log(`${pipeline.name}: GOHIGHLEVEL_PIPELINE_ID=${pipeline.id}`);
    for (const stage of pipeline.stages)
      console.log(`  ${stage.name}: GOHIGHLEVEL_STAGE_ID=${stage.id}`);
  }
}
