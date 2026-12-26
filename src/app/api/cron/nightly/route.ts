import { forScheduler } from "@/lib/cron";
import { nightly } from "@/lib/demo/nightly";

export const maxDuration = 120;

/** The schedule comes with GET. */
export const GET = forScheduler(async () =>
  Response.json(await nightly(), { headers: { "Cache-Control": "no-store" } }),
);
