import { apiError, readJson } from "@/lib/api";
import { getEnv } from "@/lib/env";
import { submitLead } from "@/lib/leads/submit";

/** Takes the same answers as the form, as JSON, from this site only. */
export async function POST(request: Request): Promise<Response> {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(getEnv().APP_URL).origin)
    return apiError(403, "other_site", "Requests are taken from our own site only.");
  const values = await readJson(request, 16_384);
  if (!values) return apiError(400, "bad_request", "Send the answers as JSON.");
  const result = await submitLead(values, request.headers);
  if (!result.ok)
    return apiError(
      result.http,
      { 422: "check_answers", 429: "too_many", 503: "not_saved" }[result.http],
      result.message,
      result.errors,
    );
  return Response.json(
    { reference: result.reference, status: "received" },
    { status: 202, headers: { "Cache-Control": "no-store" } },
  );
}
