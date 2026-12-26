import { getEnv } from "../env.ts";
import { allowStrictly } from "../limits/ratelimit.ts";
import type { AiAdapter } from "./adapter.ts";
import { fixtureAdapter } from "./fixture/adapter.ts";
import { createClient } from "./live/client.ts";
import { liveAdapter } from "./live/adapter.ts";
import { selectMode } from "./mode.ts";

/** Who answers now. In live mode a daily limit guards the bill; after it the samples answer. */
export async function getAi(): Promise<AiAdapter> {
  const env = getEnv();
  const samples = fixtureAdapter(env.FIXTURE_LATENCY_MS, env.APP_URL);
  if (selectMode(env) === "fixture" || !env.ANTHROPIC_API_KEY) return samples;
  // One request needs two answers.
  if (!(await allowStrictly("ai-live", env.DEMO_DAILY_AI_CAP * 2, "1 d"))) return samples;
  return liveAdapter(createClient(env.ANTHROPIC_API_KEY), env.ANTHROPIC_MODEL, env.APP_URL);
}
