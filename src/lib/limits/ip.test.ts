import { expect, test } from "vitest";
import { hashIp } from "./ip";

test("an address can't be followed from one day to the next", () => {
  const monday = new Date("2026-11-23T12:00:00Z");
  const tuesday = new Date("2026-11-24T12:00:00Z");
  expect(hashIp("203.0.113.7", "salt", monday)).toBe(hashIp("203.0.113.7", "salt", monday));
  expect(hashIp("203.0.113.7", "salt", monday)).not.toBe(hashIp("203.0.113.7", "salt", tuesday));
  expect(hashIp("203.0.113.7", "salt", monday)).not.toContain("203");
});
