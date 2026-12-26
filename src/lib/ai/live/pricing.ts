import type { Usage } from "../adapter.ts";

/**
 * US cents per million tokens, from the pricing page, checked 26 December 2026. The others are
 * models that can answer when the first one declines.
 */
const PRICES: Record<string, { input: number; output: number; write: number; read: number }> = {
  "claude-opus-5-6": { input: 400, output: 2000, write: 500, read: 20 },
  "claude-opus-5-5": { input: 400, output: 2000, write: 500, read: 20 },
  "claude-opus-5": { input: 500, output: 2500, write: 625, read: 50 },
  "claude-opus-4-8": { input: 500, output: 2500, write: 625, read: 50 },
};
const DEAREST = PRICES["claude-opus-5"]!;

/** What the attempts were billed, in USD. An unknown model counts as the dearest one. */
export function billed(attempts: { model: string; usage: Usage }[]): string {
  // Whole numbers all the way: cents times tokens, divided once at the end.
  const total = attempts.reduce((sum, { model, usage }) => {
    const price = PRICES[model] ?? DEAREST;
    return (
      sum +
      usage.input_tokens * price.input +
      usage.output_tokens * price.output +
      usage.cache_write_tokens * price.write +
      usage.cache_read_tokens * price.read
    );
  }, 0);
  return (total / 100_000_000).toFixed(6);
}
