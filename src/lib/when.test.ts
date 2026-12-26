import { expect, test } from "vitest";
import { exactClock, when } from "./when";

const NOW = new Date("2026-12-26T18:00:00Z");
test.each([
  ["2026-12-26T15:12:00Z", "Today, 8:12 am"],
  // Already the 26th in London, still the 25th in Denver.
  ["2026-12-26T03:47:00Z", "Yesterday, 8:47 pm"],
  ["2026-12-23T04:03:00Z", "Dec 22, 9:03 pm"],
])("%s is shown as %s", (date, words) => expect(when(new Date(date), NOW)).toBe(words));
test("tries show their seconds", () =>
  expect(exactClock(new Date("2026-12-26T03:47:06Z"))).toBe("8:47:06 pm"));
