import type Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import { Trouble } from "../../trouble.ts";
import type { AiAdapter, Answer, Usage } from "../adapter.ts";
import { check } from "../check.ts";
import { DraftOutput, ScoreOutput } from "../schemas.ts";
import type { MessagesClient } from "./client.ts";
import { toTrouble } from "./errors.ts";
import { billed } from "./pricing.ts";
import { draftMessage, draftSystem, SCORE_SYSTEM, scoreMessage } from "./prompts.ts";
import { wireSchema } from "./wire-schema.ts";

type Message = Anthropic.Beta.Messages.BetaMessage;

const usageOf = (usage: {
  input_tokens: number | null;
  output_tokens: number | null;
  cache_read_input_tokens: number | null;
  cache_creation_input_tokens: number | null;
}): Usage => ({
  input_tokens: usage.input_tokens ?? 0,
  output_tokens: usage.output_tokens ?? 0,
  cache_read_tokens: usage.cache_read_input_tokens ?? 0,
  cache_write_tokens: usage.cache_creation_input_tokens ?? 0,
});

function read<T>(schema: z.ZodType<T>, message: Message): T {
  // Why it stopped comes first: a refused or cut-off answer can still look like data.
  if (message.stop_reason === "refusal")
    throw new Trouble("AI_DECLINED", "Claude declined to answer. Please read this one yourself.", {
      retryable: false,
    });
  if (message.stop_reason !== "end_turn")
    throw new Trouble("AI_CUT_OFF", "The answer was cut off.", { retryable: true });
  const text = message.content.flatMap((block) => (block.type === "text" ? block.text : []));
  let value: unknown;
  try {
    value = JSON.parse(text.join(""));
  } catch {
    value = null;
  }
  return check(schema, value);
}

/** Claude reads the request. Complete and tested without a network, off in the public demo. */
export function liveAdapter(client: MessagesClient, model: string, site: string): AiAdapter {
  async function ask<T>(
    schema: z.ZodType<T>,
    system: string,
    content: string,
    effort: "low" | "medium",
  ): Promise<Answer<T>> {
    let message: Message;
    try {
      message = await client.create({
        model,
        max_tokens: 16_000,
        thinking: { type: "adaptive" },
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content }],
        output_config: { effort, format: { type: "json_schema", schema: wireSchema(schema) } },
      });
    } catch (error) {
      throw toTrouble(error);
    }
    // The main usage covers only the attempt that answered. The list has every attempt.
    const attempts = (message.usage.iterations ?? [])
      .filter((attempt) => attempt.type === "message" || attempt.type === "fallback_message")
      .map((attempt) => ({ model: attempt.model ?? message.model, usage: usageOf(attempt) }));
    const usage = usageOf(message.usage);
    return {
      output: read(schema, message),
      source: "live",
      fixtureKey: null,
      model: message.model,
      usage,
      costUsd: billed(attempts.length > 0 ? attempts : [{ model: message.model, usage }]),
    };
  }
  return {
    service: "anthropic",
    score: (lead, today) => ask(ScoreOutput, SCORE_SYSTEM, scoreMessage(lead, today), "medium"),
    draft: (request, today) =>
      ask(DraftOutput, draftSystem(site), draftMessage(request, today), "low"),
  };
}
