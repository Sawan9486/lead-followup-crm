import type { z } from "zod";
import { Trouble } from "../trouble.ts";

/** Every answer comes through here, prepared or live. What doesn't fit isn't used. */
export function check<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const fields = result.error.issues.map((issue) => issue.path.join(".") || "answer");
  throw new Trouble(
    "AI_SHAPE",
    `The answer didn’t have the right form (${[...new Set(fields)].slice(0, 5).join(", ")}).`,
    { retryable: true },
  );
}
