import { createHash } from "node:crypto";

/** The same words, however they were typed: case, spaces and curly quotes don't count. */
export const normalise = (text: string): string =>
  text
    .normalize("NFKC")
    .replace(/[‘’‛]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/** Finds the prepared answer for a request. Who sent it is never part of it. */
export const fingerprint = (lead: {
  project_type: string;
  budget: string;
  timeline: string;
  zip: string;
  message: string;
}): string =>
  sha256(
    [lead.project_type, lead.budget, lead.timeline, lead.zip, normalise(lead.message)].join("|"),
  );

/** The same person sending the same text again. */
export const dedupeKey = (email: string, message: string): string =>
  sha256(`${email.trim().toLowerCase()}|${normalise(message)}`);
