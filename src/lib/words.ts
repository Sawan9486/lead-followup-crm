import type { Action, PartName, RedFlag } from "./ai/schemas.ts";

/** What to do next, as the owner reads it. */
export const ACTION_WORDS: Record<Action, string> = {
  call_today: "Call today",
  reply_and_book_visit: "Approve the reply, book a visit",
  send_price_guide: "Send the price guide",
  ask_for_details: "Ask for details",
  refer_out: "Point them to somebody else",
  mark_spam: "Nothing to do",
};

export const PART_WORDS: Record<PartName, string> = {
  project: "Project",
  budget: "Budget",
  timing: "Timing",
  detail: "Detail",
};

export const FLAG_WORDS: Record<RedFlag, string> = {
  spam: "Junk",
  vendor_solicitation: "Somebody sells something",
  out_of_area: "Outside your area",
  budget_below_minimum: "Budget below the price of the work",
  unrealistic_timeline: "Not enough time for the work",
  vague_request: "Very little to go on",
  contact_mismatch: "Name and address don’t fit together",
  abusive: "Rude",
  prompt_injection_attempt: "The text tries to give orders to the software",
};
