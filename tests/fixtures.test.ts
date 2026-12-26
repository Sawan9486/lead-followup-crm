import { describe, expect, test } from "vitest";
import drafts from "../fixtures/ai/drafts.json";
import scores from "../fixtures/ai/scores.json";
import type { AiLead } from "../src/lib/ai/adapter";
import { fixtureAdapter } from "../src/lib/ai/fixture/adapter";
import { DraftOutput, ScoreOutput } from "../src/lib/ai/schemas";
import { inArea } from "../src/lib/business";
import { PICKER, SAMPLES, type Sample } from "../src/lib/demo/samples";
import { LeadForm } from "../src/lib/leads/form";
import { fingerprint } from "../src/lib/leads/fingerprint";
import { finalize, type Band } from "../src/lib/scoring/finalize";
import { guard } from "../src/lib/scoring/guard";

const SITE = "https://leads.example.com";
const ai = fixtureAdapter(0, SITE);
const today = new Date();
const leadOf = (sample: Sample, more: Partial<AiLead> = {}): AiLead => ({
  ...sample,
  seedId: sample.id,
  fingerprint: "",
  firstName: "Alex",
  inArea: inArea(sample.zip),
  ...more,
});
const n = (id: string) => Number(id.slice(2));
const wanted = (id: string): Band => {
  if (n(id) <= 8) return "hot";
  if (n(id) <= 17 || id === "L-29") return "warm";
  return n(id) <= 24 ? "cold" : "spam";
};

describe.each(SAMPLES.map((sample) => [sample.id, sample] as const))("%s", (id, sample) => {
  const score = ScoreOutput.parse((scores as Record<string, unknown>)[id]);
  const final = finalize(score, inArea(sample.zip));

  test(`is ${wanted(id)}`, () => expect(final.band).toBe(wanted(id)));

  test("says why in a few words, without the person's name", () => {
    const text = JSON.stringify(score);
    for (const part of sample.name.split(" ").filter((word) => word.length > 3 && n(id) < 25))
      expect(text).not.toContain(part);
    expect(score.summary.match(/[.!?](\s|$)/g)?.length).toBeLessThanOrEqual(2);
  });

  test("has a reply exactly when one is wanted, and it passes the checks", async () => {
    const variants = (drafts as Record<string, unknown[]>)[id];
    if (final.band === "spam" || !inArea(sample.zip)) return expect(variants).toBeUndefined();
    for (const [i] of variants!.entries()) {
      const request = { lead: leadOf(sample), score: { ...final, summary: "" }, version: i + 1 };
      const { output } = await ai.draft(request, today);
      const failed = guard(output, SITE).filter(({ passed }) => !passed);
      // The first try for this one quotes a sum the person wrote. That is the point of the checks.
      expect(failed.map(({ check }) => check)).toEqual(id === "L-04" && i === 0 ? ["prices"] : []);
      expect(output.body).toMatch(/^Hi Alex,\n\n/);
      expect(output.body).not.toContain("!");
    }
  });
});

test("both messages that give orders are marked", () => {
  for (const id of ["L-29", "L-30"] as const)
    expect(scores[id].red_flags).toContain("prompt_injection_attempt");
});

test("a sample is known by its text, whoever sends it; anything else gets the placeholder", async () => {
  for (const { id } of PICKER) {
    const sample = SAMPLES.find((entry) => entry.id === id)!;
    const typed = LeadForm.shape.message.parse(sample.message);
    const key = fingerprint({ ...sample, project_type: sample.project, message: typed });
    const answer = await ai.score(leadOf(sample, { seedId: null, fingerprint: key }), today);
    expect(answer).toMatchObject({ source: "fixture", fixtureKey: `score/${id}`, costUsd: "0" });
  }
  const other = leadOf(SAMPLES[0]!, { seedId: null, fingerprint: "other" });
  const answer = await ai.score(other, today);
  expect(answer).toMatchObject({ source: "fixture_default", output: { job: "Kitchen" } });
  expect(finalize(answer.output, true)).toMatchObject({ score: 50, band: "warm" });
  const draft = await ai.draft(
    { lead: other, score: { ...finalize(answer.output, true), summary: "" }, version: 1 },
    today,
  );
  expect(DraftOutput.parse(draft.output).subject).toBe("Your kitchen request");
  expect(guard(draft.output, SITE).every(({ passed }) => passed)).toBe(true);
});
