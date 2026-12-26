import { describe, expect, test } from "vitest";
import type { ScoreOutput } from "../ai/schemas";
import { bandOf, finalize } from "./finalize";

const output = (points: number[], more: Partial<ScoreOutput> = {}): ScoreOutput => {
  const [project, budget, timing, detail] = points.map((value) => ({ points: value, why: "x" }));
  return {
    project_type: "kitchen",
    job: "Kitchen",
    place: "",
    parts: { project: project!, budget: budget!, timing: timing!, detail: detail! },
    key_reason: "x",
    best_time: "",
    intent: "ready_to_hire",
    summary: "x",
    red_flags: [],
    recommended_action: "call_today",
    ...more,
  };
};

test("the total is the sum of the parts, and the bands start at 75 and 45", () => {
  expect(finalize(output([35, 22, 12, 16]), true)).toMatchObject({
    sum: 85,
    score: 85,
    band: "hot",
    cappedBy: null,
    action: "call_today",
  });
  expect([100, 75, 74, 45, 44, 0].map(bandOf)).toEqual([
    "hot",
    "hot",
    "warm",
    "warm",
    "cold",
    "cold",
  ]);
});

describe("outside the area", () => {
  test("a good project is held at 30 and nobody is told to call", () =>
    expect(finalize(output([38, 22, 14, 16]), false)).toEqual({
      sum: 90,
      score: 30,
      band: "cold",
      cappedBy: "out_of_area",
      flags: ["out_of_area"],
      action: "refer_out",
    }));

  test("a low score stays as it is", () =>
    expect(finalize(output([5, 5, 5, 5]), false)).toMatchObject({ score: 20, cappedBy: null }));

  test("the firm's list wins over the model's opinion", () =>
    expect(finalize(output([38, 22, 14, 16], { red_flags: ["out_of_area"] }), true)).toMatchObject({
      score: 90,
      flags: [],
    }));
});

describe("messages that give orders", () => {
  test("can't get past 60, so they are never hot", () =>
    expect(
      finalize(output([40, 25, 15, 20], { red_flags: ["prompt_injection_attempt"] }), true),
    ).toMatchObject({ score: 60, band: "warm", cappedBy: "prompt_injection_attempt" }));

  test("from outside the area they are held at 30", () =>
    expect(
      finalize(output([40, 25, 15, 20], { red_flags: ["prompt_injection_attempt"] }), false),
    ).toMatchObject({ score: 30, cappedBy: "out_of_area" }));
});

test.each([
  [{ red_flags: ["spam" as const] }],
  [{ red_flags: ["vendor_solicitation" as const] }],
  [{ recommended_action: "mark_spam" as const }],
])("spam is spam whatever the points say: %j", (more) =>
  expect(finalize(output([40, 25, 15, 20], more), false)).toMatchObject({
    score: 5,
    band: "spam",
    action: "mark_spam",
  }),
);

test("when the owner says it isn't spam, it is scored like any other", () =>
  expect(
    finalize(
      output([10, 5, 5, 5], { red_flags: ["spam"], recommended_action: "mark_spam" }),
      true,
      true,
    ),
  ).toMatchObject({ score: 25, band: "cold", flags: [], action: "ask_for_details" }));
