import { expect, test } from "vitest";
import { SIGNATURE } from "../business";
import { guard, passes } from "./guard";

const SITE = "https://leads.example.com";
const failing = (body: string, subject = "Your kitchen") =>
  guard({ subject, body }, SITE).flatMap(({ check, passed }) => (passed ? [] : [check]));

test("a good reply passes every check", () => {
  const results = guard(
    {
      subject: "Your kitchen in Platt Park",
      body: "Hi Megan,\n\nMost land between $38,000 and $95,000 and take 8 to 14 weeks. We can measure this week or next. Our prices: https://leads.example.com/#prices.\n\nYou may want to keep the floors.",
    },
    SITE,
  );
  expect(results).toHaveLength(5);
  expect(passes(results)).toBe(true);
});

test.each([
  ["length", ""],
  ["length", `Hi Ashley,\n\n\n\n${SIGNATURE}`],
  ["length", "word ".repeat(161)],
  ["links", "You can see https://example.org/offer"],
  ["links", "You can see www.other-site.example"],
  ["links", "You can see other-site.com/x"],
  ["links", "You can see https://leads.example.com.evil.example/price-guide"],
  ["links", `You can see https://leads.example.com${"@"}evil.example/`],
  ["prices", "About $90,000 for both."],
  ["prices", "About $90k for both."],
  ["prices", "It is around $ 39,000."],
  ["dates", "We start on Monday."],
  ["dates", "We start on 3/14."],
  ["dates", "We start in March."],
  ["dates", "We start May 3."],
  ["dates", "I will be there tomorrow."],
  ["placeholders", "Thanks for writing to us, {{first_name}}."],
  ["placeholders", "We can do that for you, [name]."],
])("%s stops %j", (check, body) => expect(failing(body)).toEqual([check]));

test("listed prices pass however they are written, and the subject is checked too", () => {
  expect(failing("From $38k, $1,200 for glass, $250 for the visit, $120,000 for more.")).toEqual(
    [],
  );
  expect(failing("We have a special offer.", "50% off, only $99")).toEqual(["prices"]);
});

test("the reason names what was found", () => {
  const prices = guard({ subject: "x", body: "About $90,000." }, SITE).find(
    (r) => r.check === "prices",
  );
  expect(prices?.detail).toBe("$90,000 isn’t in our price list.");
});
