import { z } from "zod";
import { Trouble } from "./trouble.ts";

export interface HttpRequest {
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  url: string;
  /** Named in errors: "HubSpot". */
  who: string;
  code: string;
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
}

const Problems = z.array(z.object({ message: z.string(), error: z.string().optional() })).min(1);

/**
 * What the service says is wrong, in short. HubSpot puts a whole JSON list behind its sentence;
 * then only the messages in that list are for people. An unreadable list is left out.
 */
export function refusal(message: unknown): { reason: string; noField: boolean } {
  if (typeof message !== "string") return { reason: "", noField: false };
  const at = message.search(/\[\s*\{/);
  let problems: z.infer<typeof Problems> = [];
  if (at >= 0)
    try {
      problems = Problems.parse(JSON.parse(message.slice(at)));
    } catch {
      message = message.slice(0, at).replace(/[:\s]+$/, "");
    }
  const words =
    problems.length > 0
      ? [...new Set(problems.map((problem) => problem.message))].join(". ")
      : (message as string);
  return {
    reason: words.replace(/\s+/g, " ").slice(0, 240),
    noField: problems.some(({ error }) => error === "PROPERTY_DOESNT_EXIST"),
  };
}

const waitIn = (headers: Headers): number | undefined => {
  const seconds = Number(headers.get("retry-after") ?? NaN);
  return Number.isFinite(seconds) ? Math.min(Math.max(seconds, 1), 600) * 1000 : undefined;
};

/** One request. Anything but a good answer is a Trouble that says if trying again can help. */
export async function call(request: HttpRequest): Promise<{ status: number; body: unknown }> {
  const { who, code, body } = request;
  let response: Response;
  let answer: unknown;
  try {
    response = await fetch(request.url, {
      method: request.method,
      headers: {
        ...(body !== undefined && { "Content-Type": "application/json" }),
        ...request.headers,
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
      // A key must not travel to another address.
      redirect: "error",
      signal: AbortSignal.timeout(request.timeoutMs ?? 10_000),
    });
    const text = await response.text();
    try {
      answer = JSON.parse(text);
    } catch {
      answer = null;
    }
  } catch (error) {
    const late = error instanceof Error && error.name === "TimeoutError";
    throw new Trouble(
      `${code}_${late ? "TIMEOUT" : "OFFLINE"}`,
      late ? `${who} didn’t answer in time.` : `${who} couldn’t be reached.`,
      { retryable: true },
    );
  }
  const { status } = response;
  if (response.ok) return { status, body: answer };
  if (status === 429)
    throw new Trouble(`${code}_429`, `${who} asked us to slow down.`, {
      retryable: true,
      waitMs: waitIn(response.headers) ?? 10_000,
      httpStatus: status,
    });
  if (status === 408 || status === 423 || status >= 500)
    throw new Trouble(`${code}_${status}`, `${who} had a problem (${status}).`, {
      retryable: true,
      waitMs: waitIn(response.headers),
      httpStatus: status,
    });
  if (status === 401 || status === 403)
    throw new Trouble(`${code}_${status}`, `${who} didn’t accept our key.`, {
      retryable: false,
      httpStatus: status,
    });
  const { reason, noField } = refusal((answer as { message?: unknown } | null)?.message);
  throw new Trouble(
    `${code}_${noField ? "NO_FIELD_" : ""}${status}`,
    `${who} refused it (${status})${reason ? `: ${reason}` : "."}`,
    { retryable: false, httpStatus: status },
  );
}
