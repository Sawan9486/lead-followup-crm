import { timingSafeEqual } from "node:crypto";
import { apiError } from "./api.ts";
import { getEnv } from "./env.ts";

function isScheduler(request: Request): boolean {
  const sent = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${getEnv().CRON_SECRET}`);
  return sent.length === expected.length && timingSafeEqual(sent, expected);
}

/** A route that only a schedule may call: it has to know the secret. */
export const forScheduler =
  (work: () => Promise<Response>) =>
  async (request: Request): Promise<Response> => {
    if (!isScheduler(request))
      return apiError(401, "signed_out", "This address is for the schedule.");
    try {
      return await work();
    } catch (error) {
      console.error("scheduled work failed", error instanceof Error ? error.name : "unknown");
      return apiError(500, "failed", "The scheduled work didn't finish.");
    }
  };
