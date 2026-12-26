import drafts from "../../../../fixtures/ai/drafts.json" with { type: "json" };
import scores from "../../../../fixtures/ai/scores.json" with { type: "json" };
import { PROJECTS, SIGNATURE } from "../../business.ts";
import { SAMPLES } from "../../demo/samples.ts";
import { priceList } from "../../site.ts";
import { fingerprint } from "../../leads/fingerprint.ts";
import type { AiAdapter, AiLead, Answer } from "../adapter.ts";
import { check } from "../check.ts";
import { DraftOutput, ScoreOutput } from "../schemas.ts";

const byText = new Map(
  SAMPLES.map(({ id, project, ...sample }) => [
    fingerprint({ ...sample, project_type: project }),
    id,
  ]),
);
/** The sample a request is, by its number or by its exact text. */
const sampleOf = (lead: AiLead) => lead.seedId ?? byText.get(lead.fingerprint) ?? null;

const FREE = { input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_write_tokens: 0 };
const answer = <T>(output: T, kind: "score" | "draft", id: string | null): Answer<T> => ({
  output,
  source: id ? "fixture" : "fixture_default",
  fixtureKey: `${kind}/${id ?? "default"}`,
  model: "fixture",
  usage: FREE,
  costUsd: "0",
});

/** Answers prepared for the demo. No request leaves the server and nothing is billed. */
export function fixtureAdapter(latencyMs: number, site: string): AiAdapter {
  const wait = () => new Promise((done) => setTimeout(done, latencyMs));
  return {
    service: "ai_fixture",
    async score(lead) {
      await wait();
      const id = sampleOf(lead);
      const found = id ? (scores as Record<string, unknown>)[id] : undefined;
      if (found) return answer(check(ScoreOutput, found), "score", id);
      const placeholder = {
        ...scores.default,
        project_type: lead.project,
        job: PROJECTS[lead.project],
      };
      return answer(check(ScoreOutput, placeholder), "score", null);
    },
    async draft({ lead, version }) {
      await wait();
      const id = sampleOf(lead);
      const variants = id ? (drafts as Record<string, DraftOutput[]>)[id] : undefined;
      const found = variants?.[Math.min(version, variants.length) - 1];
      const text = found ?? drafts.default[0]!;
      const fill = (part: string) =>
        part
          .replaceAll("{{first_name}}", lead.firstName)
          .replaceAll("{{price_list}}", priceList(site))
          .replaceAll("{{project}}", PROJECTS[lead.project].toLowerCase());
      const output = {
        subject: fill(text.subject),
        body: `${fill(text.body)}\n\n${SIGNATURE}`,
      };
      return answer(check(DraftOutput, output), "draft", found ? id : null);
    },
  };
}
