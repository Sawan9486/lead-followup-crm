/**
 * Something went wrong with a step, in words the owner can read, and whether trying again can help.
 * It never holds a key, a full message or a whole answer from another service.
 */
export class Trouble extends Error {
  override name = "Trouble";
  readonly code: string;
  readonly retryable: boolean;
  /** How long the other side asked us to wait. */
  readonly waitMs: number | undefined;
  readonly httpStatus: number | undefined;
  constructor(
    code: string,
    message: string,
    options: { retryable: boolean; waitMs?: number | undefined; httpStatus?: number | undefined },
  ) {
    super(message.slice(0, 400));
    this.code = code;
    this.retryable = options.retryable;
    this.waitMs = options.waitMs;
    this.httpStatus = options.httpStatus;
  }
}

export const asTrouble = (error: unknown): Trouble =>
  error instanceof Trouble
    ? error
    : new Trouble("UNEXPECTED", "Something went wrong on our side.", { retryable: true });
