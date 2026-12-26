import { expect, test, vi } from "vitest";
import { readStamp, stampForm } from "./form-time";

vi.mock("../env.ts", () => ({ getEnv: () => ({ FORM_SIGNING_SECRET: "x".repeat(32) }) }));

test("knows how long the form was open, and can't be fooled", () => {
  const now = Date.now();
  expect(readStamp(stampForm(now - 60_000), now)).toBe("ok");
  expect(readStamp(stampForm(now - 800), now)).toBe("too_fast");
  expect(readStamp(stampForm(now - 25 * 3_600_000), now)).toBe("invalid");
  const signature = stampForm(now).split(".")[1];
  expect(readStamp(`${now - 60_000}.${signature}`, now)).toBe("invalid");
  expect(readStamp("", now)).toBe("invalid");
});
