import { expect, test } from "vitest";
import { selectMode } from "./mode";

test.each([
  [undefined, undefined, "fixture"],
  [undefined, "key", "live"],
  ["fixture", "key", "fixture"],
  ["fixture", undefined, "fixture"],
  ["live", "key", "live"],
] as const)("AI_MODE %s with key %s is %s", (AI_MODE, ANTHROPIC_API_KEY, mode) =>
  expect(selectMode({ AI_MODE, ANTHROPIC_API_KEY })).toBe(mode),
);
