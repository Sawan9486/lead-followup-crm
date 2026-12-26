import { SERVICES, SIGNATURE } from "../business.ts";

export type GuardCheck = "length" | "links" | "prices" | "dates" | "placeholders";
export interface GuardResult {
  check: GuardCheck;
  passed: boolean;
  /** What is wrong, in words for the owner. Empty when it passed. */
  detail: string;
}

export const MOST_WORDS = 160;
const DATE =
  /\b(?:mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sundays?|january|february|march|april|june|july|august|september|october|november|december|(?:jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\.? \d{1,2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|may \d{1,2}|tomorrow)\b/i;
const LINK =
  /(?:https?:\/\/|www\.)[^\s<>"')\]]+|\b[\w-]+(?:\.[\w-]+)*\.(?:com|net|org|io|co|info|biz)\b[^\s<>"')\]]*/gi;
const PRICE = /\$\s?\d[\d,]*(?:\.\d+)?\s?(?:k\b|m\b|thousand|million)?/gi;

const amount = (text: string): number => {
  const number = Number(text.replace(/[^\d.]/g, ""));
  if (/k\b|thousand/i.test(text)) return number * 1000;
  return /m\b|million/i.test(text) ? number * 1_000_000 : number;
};
const pricesIn = (text: string) => (text.match(PRICE) ?? []).map((found) => found.trim());

/** Every figure on the firm's own price list. */
const LISTED = new Set(
  ["$250", "$8,000", ...SERVICES.flatMap(({ price, extra }) => pricesIn(`${price} ${extra}`))].map(
    amount,
  ),
);

const ownLink = (link: string, site: string): boolean => {
  const url = URL.parse(link.replace(/[.,;:!?]+$/, ""));
  return url?.origin === new URL(site).origin && url.username === "";
};

/**
 * Checks a reply before it can go out, whoever wrote it. There is nothing here about who gets it:
 * a reply has no address of its own and always goes to the person who asked.
 */
export function guard(
  { subject, body }: { subject: string; body: string },
  site: string,
): GuardResult[] {
  const text = `${subject}\n${body}`;
  const count = (part: string) => part.trim().split(/\s+/).filter(Boolean).length;
  const words = count(body);
  // Without the greeting and the signature there has to be something left.
  const own = count(body.replace(SIGNATURE, "").replace(/^\s*(hi|hello|dear)\b[^\n]*/i, ""));
  const links = (text.match(LINK) ?? []).filter((link) => !ownLink(link, site));
  const prices = pricesIn(text).filter((price) => !LISTED.has(amount(price)));
  const date = DATE.exec(text)?.[0];
  const gap = /\{\{.*?\}?\}|\[(?:name|date|project|amount|your [^\]]*)\]/i.exec(text)?.[0];
  const result = (check: GuardCheck, problem: string | false | undefined): GuardResult => ({
    check,
    passed: !problem,
    detail: problem || "",
  });
  return [
    result(
      "length",
      own < 4 || subject.trim() === ""
        ? "There is no reply in it yet."
        : words > MOST_WORDS && `It has ${words} words. ${MOST_WORDS} is the most.`,
    ),
    result("links", links[0] && `${links[0]} isn’t one of our own pages.`),
    result("prices", prices[0] && `${prices[0]} isn’t in our price list.`),
    result("dates", date && `“${date}” reads like a promised date.`),
    result("placeholders", gap && `“${gap}” still has to be filled in.`),
  ];
}

export const passes = (results: GuardResult[]) => results.every(({ passed }) => passed);
