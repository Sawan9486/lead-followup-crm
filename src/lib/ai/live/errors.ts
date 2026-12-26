import {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  AuthenticationError,
  NotFoundError,
  PermissionDeniedError,
  RateLimitError,
} from "@anthropic-ai/sdk";
import { Trouble } from "../../trouble.ts";

/** The narrowest kind first: several of these are also APIError. The service's text is dropped. */
export function toTrouble(error: unknown): Trouble {
  if (error instanceof Trouble) return error;
  if (error instanceof APIConnectionTimeoutError)
    return new Trouble("AI_TIMEOUT", "Claude didn’t answer in time.", { retryable: true });
  if (error instanceof APIConnectionError)
    return new Trouble("AI_OFFLINE", "Claude couldn’t be reached.", { retryable: true });
  if (error instanceof APIError) {
    const httpStatus = error.status as number | undefined;
    if (error instanceof RateLimitError) {
      const seconds = Number((error.headers as Headers | undefined)?.get("retry-after") ?? NaN);
      return new Trouble("AI_429", "Claude asked us to slow down.", {
        retryable: true,
        waitMs: Number.isFinite(seconds) ? Math.min(seconds, 600) * 1000 : 10_000,
        httpStatus,
      });
    }
    if (error instanceof AuthenticationError || error instanceof PermissionDeniedError)
      return new Trouble("AI_KEY", "Claude didn’t accept our key.", {
        retryable: false,
        httpStatus,
      });
    if (error instanceof NotFoundError)
      return new Trouble("AI_MODEL", "The Claude model in the settings doesn’t exist.", {
        retryable: false,
        httpStatus,
      });
    if (httpStatus !== undefined && httpStatus < 500)
      return new Trouble("AI_REFUSED", `Claude refused the request (${httpStatus}).`, {
        retryable: false,
        httpStatus,
      });
    return new Trouble("AI_DOWN", "Claude had a problem.", { retryable: true, httpStatus });
  }
  return new Trouble("AI_DOWN", "Claude couldn’t be used.", { retryable: true });
}
