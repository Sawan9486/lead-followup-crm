import Anthropic from "@anthropic-ai/sdk";

type Params = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;

/** The one call the app makes. */
export interface MessagesClient {
  create(params: Params): Promise<Anthropic.Beta.Messages.BetaMessage>;
}

export const FALLBACK_BETA = "server-side-fallback-2026-07-01";

/** Another model answers when the first one declines or is unavailable. */
export function createClient(apiKey: string): MessagesClient {
  const sdk = new Anthropic({
    apiKey,
    // Not left to the environment.
    baseURL: "https://api.anthropic.com",
    timeout: 60_000,
    // The step itself is tried again, and each try is on record.
    maxRetries: 0,
    // At "debug" the library would log whole requests, and an environment variable can set that.
    logLevel: "off",
  });
  return {
    create: (params) =>
      sdk.beta.messages.create({ ...params, betas: [FALLBACK_BETA], fallbacks: "default" }),
  };
}
