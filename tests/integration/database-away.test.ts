import { expect, test, vi } from "vitest";
import { stampForm } from "@/lib/leads/form-time";
import { submitLead } from "@/lib/leads/submit";

vi.mock("@/lib/demo/visit", () => ({
  ensureVisit: () => Promise.reject(new Error("connect ECONNREFUSED")),
}));

test("when the database is away the form says so, and gives nothing away", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const result = await submitLead(
    {
      project: "kitchen",
      zip: "80210",
      budget: "50k_100k",
      timeline: "1_3_months",
      message: "We would like a new kitchen in our 1926 bungalow.",
      name: "Alex Moreno",
      email: "alex@example.com",
      phone: "",
      contact: "email",
      consent: "yes",
      started: stampForm(),
    },
    new Headers(),
  );
  expect(result).toMatchObject({
    ok: false,
    http: 503,
    message: expect.stringContaining("Try again in a minute, or call"),
  });
  expect(JSON.stringify([result, log.mock.calls])).not.toContain("ECONNREFUSED");
});
