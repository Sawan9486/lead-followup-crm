import { z } from "zod";
import { BUDGETS, CONTACTS, PROJECTS, TIMELINES } from "../business.ts";

const options = <T extends Record<string, string>>(list: T, message: string) =>
  z.enum(Object.keys(list) as [keyof T & string, ...(keyof T & string)[]], { error: message });

const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();
/** Characters nobody sees but which can turn text around or break the database. */
const clean = (value: string) =>
  value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f​-‏‪-‮⁦-⁩﻿]/g, "");

/** What a person fills in. The page and the server check with the same rules. */
export const LeadForm = z.object({
  project: options(PROJECTS, "Pick the closest project"),
  zip: z
    .string({ error: "Enter a 5-digit ZIP code" })
    .trim()
    .regex(/^\d{5}$/, "Enter a 5-digit ZIP code"),
  budget: options(BUDGETS, "Pick a budget, or “Not sure yet”"),
  timeline: options(TIMELINES, "Pick a time, or “Just researching”"),
  message: z
    .string({ error: "Tell us a little about the project" })
    .transform((value) => clean(value).trim())
    .pipe(
      z
        .string()
        .min(20, "Tell us a little more, at least 20 characters")
        .max(2000, "Keep it under 2,000 characters"),
    ),
  name: z
    .string({ error: "Enter your name" })
    .transform((value) => oneLine(clean(value)))
    .pipe(z.string().min(2, "Enter your name").max(80, "Keep your name under 80 characters")),
  email: z
    .string({ error: "Enter your email address" })
    .trim()
    .toLowerCase()
    .max(54, "Enter a shorter email address")
    .pipe(z.email("Enter an email address like you@example.com"))
    // A demo has no use for real addresses, so it never collects them.
    .refine(
      (value) => /@([a-z0-9-]+\.)*example\.com$/.test(value),
      "This is a demo. Use an address that ends in example.com",
    ),
  phone: z
    .string()
    .trim()
    .max(30, "Enter a phone number like (303) 555-0100")
    .regex(/^[\d\s().+-]*$/, "Enter a phone number like (303) 555-0100")
    .refine((value) => value === "" || value.replace(/\D/g, "").length >= 10, {
      error: "Enter a phone number like (303) 555-0100",
    })
    .default(""),
  contact: options(CONTACTS, "Pick how we should reach you"),
  consent: z.literal("yes", { error: "Tick the box so we may contact you" }),
});

export type LeadInput = z.infer<typeof LeadForm>;
export type FieldErrors = Partial<Record<keyof LeadInput, string>>;

export function checkForm(
  values: unknown,
): { ok: true; input: LeadInput } | { ok: false; errors: FieldErrors } {
  const result = LeadForm.safeParse(values);
  const errors: FieldErrors = {};
  for (const issue of result.error?.issues ?? [])
    errors[issue.path[0] as keyof LeadInput] ??= issue.message;
  // Here and not in the rules above, so that it shows together with everything else.
  const { contact, phone } = Object(values) as { contact?: unknown; phone?: unknown };
  if (contact === "phone" && String(phone ?? "").trim() === "")
    errors.phone = "You’d like a phone call, so we need your number";
  if (result.success && !errors.phone) return { ok: true, input: result.data };
  return { ok: false, errors };
}
