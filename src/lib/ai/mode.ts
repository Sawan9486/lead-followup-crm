import { getEnv, type Env } from "../env.ts";

export type AiMode = "fixture" | "live";

/** Sample answers unless the server says live, or has a key and says nothing. */
export const selectMode = (env: Pick<Env, "AI_MODE" | "ANTHROPIC_API_KEY">): AiMode =>
  env.AI_MODE ?? (env.ANTHROPIC_API_KEY ? "live" : "fixture");

export const isLive = (): boolean => selectMode(getEnv()) === "live";
