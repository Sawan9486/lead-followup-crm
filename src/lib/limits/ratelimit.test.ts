import type { Redis } from "@upstash/redis";
import { expect, test, vi } from "vitest";
import { allow, allowStrictly, memoryCounters, upstashCounters, type Counters } from "./ratelimit";

test("a use is refused at the limit and allowed again when an old one leaves the window", async () => {
  let now = 1_000_000;
  const counters = memoryCounters(() => now);
  const take = (key: string) => counters.take(key, 3, "1 h");
  expect([await take("a"), await take("a"), await take("a"), await take("a")]).toEqual([
    true,
    true,
    true,
    false,
  ]);
  expect(await take("b")).toBe(true);
  now += 61 * 60_000;
  expect(await take("a")).toBe(true);
});

test("without an answer from the shared counter, only the form goes on", async () => {
  const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
  const down: Counters = {
    take: () => Promise.reject(new Error("down")),
  };
  expect(await allow("down", 1, "1 d", down)).toBe(true);
  // This server keeps counting by itself.
  expect(await allow("down", 1, "1 d", down)).toBe(false);
  expect(await allowStrictly("down-too", 1, "1 d", down)).toBe(false);
  quiet.mockRestore();
});

test("a shared counter that is slow counts as no answer, not as a yes", async () => {
  const never = new Promise<never>(() => {});
  const redis = { evalsha: () => never, eval: () => never } as unknown as Redis;
  vi.useFakeTimers();
  const answer = expect(upstashCounters(redis).take("a", 1, "1 d")).rejects.toThrow("answer");
  await vi.advanceTimersByTimeAsync(5000);
  await answer;
  vi.useRealTimers();
});
