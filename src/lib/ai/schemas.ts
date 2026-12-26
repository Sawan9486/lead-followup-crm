import { z } from "zod";
import { PROJECTS } from "../business.ts";

export const RED_FLAGS = [
  "spam",
  "vendor_solicitation",
  "out_of_area",
  "budget_below_minimum",
  "unrealistic_timeline",
  "vague_request",
  "contact_mismatch",
  "abusive",
  "prompt_injection_attempt",
] as const;
export const ACTIONS = [
  "call_today",
  "reply_and_book_visit",
  "send_price_guide",
  "ask_for_details",
  "refer_out",
  "mark_spam",
] as const;
export const INTENTS = [
  "ready_to_hire",
  "comparing_quotes",
  "early_research",
  "not_a_customer",
] as const;

export type RedFlag = (typeof RED_FLAGS)[number];
export type Action = (typeof ACTIONS)[number];

/** The most points each part can give. Together 100. */
export const MOST = { project: 40, budget: 25, timing: 15, detail: 20 } as const;
export type PartName = keyof typeof MOST;
export const PART_NAMES = Object.keys(MOST) as PartName[];

const words = (most: number) => z.string().trim().min(1).max(most);
const part = (most: number) =>
  z.strictObject({ points: z.number().int().min(0).max(most), why: words(140) });

/** What a score has to look like, whoever wrote it. The total is added up in code. */
export const ScoreOutput = z.strictObject({
  project_type: z.enum(Object.keys(PROJECTS) as [keyof typeof PROJECTS]),
  /** A few words for the list: "Kitchen and 14 windows". */
  job: words(40),
  /** The neighbourhood or town, or empty when the request doesn't say. */
  place: z.string().trim().max(40),
  parts: z.strictObject({
    project: part(MOST.project),
    budget: part(MOST.budget),
    timing: part(MOST.timing),
    detail: part(MOST.detail),
  }),
  /** The one thing the owner should know before calling. */
  key_reason: words(90),
  /** "after 4 pm", or empty. */
  best_time: z.string().trim().max(30),
  intent: z.enum(INTENTS),
  summary: words(280),
  red_flags: z.array(z.enum(RED_FLAGS)).max(6),
  recommended_action: z.enum(ACTIONS),
});
export type ScoreOutput = z.infer<typeof ScoreOutput>;
export type ScoreParts = ScoreOutput["parts"];

export const DraftOutput = z.strictObject({ subject: words(80), body: words(1200) });
export type DraftOutput = z.infer<typeof DraftOutput>;
