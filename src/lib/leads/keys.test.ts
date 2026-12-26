import { expect, test } from "vitest";
import { dedupeKey, fingerprint } from "./fingerprint";
import { newReference } from "./reference";

const lead = {
  project_type: "kitchen",
  budget: "50k_100k",
  timeline: "1_3_months",
  zip: "80210",
  message: "We’d like  to open\nthe wall.",
};

test("a request keeps its fingerprint whoever sends it and however it is spaced", () => {
  const same = { ...lead, message: " we'd like to open the WALL. ", name: "x", email: "y" };
  expect(fingerprint(same)).toBe(fingerprint(lead));
  expect(fingerprint({ ...lead, zip: "80211" })).not.toBe(fingerprint(lead));
  expect(fingerprint({ ...lead, message: "Other" })).not.toBe(fingerprint(lead));
});

test("only the same person with the same text is a duplicate", () => {
  expect(dedupeKey("A@example.com", lead.message)).toBe(dedupeKey("a@example.com ", lead.message));
  expect(dedupeKey("b@example.com", lead.message)).not.toBe(
    dedupeKey("a@example.com", lead.message),
  );
});

test("a reference carries the month in Denver", () => {
  // Still November there.
  expect(newReference(new Date("2026-12-01T05:00:00Z"), 42)).toBe("HR-2611-0042");
  expect(newReference()).toMatch(/^HR-\d{4}-\d{4}$/);
});
