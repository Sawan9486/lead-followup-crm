import { HOT_FROM, WARM_FROM } from "../business.ts";
import { PART_NAMES, type Action, type RedFlag, type ScoreOutput } from "../ai/schemas.ts";

export type Band = "hot" | "warm" | "cold" | "spam";
export type Cap = "out_of_area" | "prompt_injection_attempt";

export interface FinalScore {
  /** The four parts added up. */
  sum: number;
  score: number;
  band: Band;
  cappedBy: Cap | null;
  flags: RedFlag[];
  action: Action;
}

export const OUT_OF_AREA_MOST = 30;
export const INJECTION_MOST = 60;

export const bandOf = (score: number): Exclude<Band, "spam"> =>
  score >= HOT_FROM ? "hot" : score >= WARM_FROM ? "warm" : "cold";

/**
 * Turns an assessment into the score that counts. The rules that matter most are decided here and
 * not by the model: where the firm works, what spam means, and how far a message that tries to
 * give orders can get.
 */
export function finalize(output: ScoreOutput, inArea: boolean, notSpam = false): FinalScore {
  const sum = PART_NAMES.reduce((total, name) => total + output.parts[name].points, 0);
  const flags = new Set(output.red_flags);
  // The firm's own list decides about the area, so the model's opinion is dropped.
  flags.delete("out_of_area");
  if (!inArea) flags.add("out_of_area");

  if (notSpam) for (const flag of ["spam", "vendor_solicitation"] as const) flags.delete(flag);
  const action =
    notSpam && output.recommended_action === "mark_spam"
      ? "ask_for_details"
      : output.recommended_action;
  const isSpam = flags.has("spam") || flags.has("vendor_solicitation") || action === "mark_spam";
  if (isSpam)
    return {
      sum,
      score: Math.min(sum, 5),
      band: "spam",
      cappedBy: null,
      flags: [...flags].filter((flag) => flag !== "out_of_area"),
      action: "mark_spam",
    };

  let score = sum;
  let cappedBy: Cap | null = null;
  const cap = (most: number, by: Cap) => {
    if (score <= most) return;
    score = most;
    cappedBy = by;
  };
  if (flags.has("prompt_injection_attempt")) cap(INJECTION_MOST, "prompt_injection_attempt");
  if (!inArea) cap(OUT_OF_AREA_MOST, "out_of_area");

  return {
    sum,
    score,
    band: bandOf(score),
    cappedBy,
    flags: [...flags],
    action: inArea ? action : "refer_out",
  };
}
