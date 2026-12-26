import type { Budget, Project, Timeline } from "../business.ts";
import type { FinalScore } from "../scoring/finalize.ts";
import type { DraftOutput, ScoreOutput } from "./schemas.ts";

/** What an answer is based on. The live one never gets the email address or the phone number. */
export interface AiLead {
  seedId: string | null;
  fingerprint: string;
  firstName: string;
  project: Project;
  budget: Budget;
  timeline: Timeline;
  zip: string;
  inArea: boolean;
  message: string;
}
export interface DraftRequest {
  lead: AiLead;
  score: Pick<FinalScore, "score" | "action"> & { summary: string };
  /** 1 for the first draft, 2 when another one is asked for. */
  version: number;
}

export interface Usage {
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
}
export interface Answer<T> {
  output: T;
  source: "fixture" | "fixture_default" | "live";
  fixtureKey: string | null;
  model: string;
  usage: Usage;
  costUsd: string;
}

/** The two things the app asks for. Everything after them is the same in every mode. */
export interface AiAdapter {
  service: "ai_fixture" | "anthropic";
  score(lead: AiLead, today: Date): Promise<Answer<ScoreOutput>>;
  draft(request: DraftRequest, today: Date): Promise<Answer<DraftOutput>>;
}
