import { expect, test } from "vitest";
import { checkForm } from "./form";

const good = {
  project: "kitchen",
  zip: "80210",
  budget: "50k_100k",
  timeline: "1_3_months",
  message: "We would like a new kitchen in our 1926 bungalow.",
  name: "  Alex   Moreno ",
  email: " Alex@Example.com ",
  phone: "",
  contact: "email",
  consent: "yes",
};
const errorsOf = (change: object) => {
  const result = checkForm({ ...good, ...change });
  return result.ok ? {} : result.errors;
};

test("a complete form passes, tidied up", () => {
  const result = checkForm(good);
  expect(result).toMatchObject({
    ok: true,
    input: { name: "Alex Moreno", email: "alex@example.com" },
  });
});

test.each([
  ["project", "castle", "Pick the closest project"],
  ["zip", "8021", "Enter a 5-digit ZIP code"],
  ["zip", "8021O", "Enter a 5-digit ZIP code"],
  ["budget", "", "Pick a budget, or “Not sure yet”"],
  ["timeline", undefined, "Pick a time, or “Just researching”"],
  ["message", "New kitchen", "Tell us a little more, at least 20 characters"],
  ["message", "x".repeat(2001), "Keep it under 2,000 characters"],
  ["name", " ", "Enter your name"],
  ["email", "alex@", "Enter an email address like you@example.com"],
  [
    "email",
    ["alex", "mail.test"].join("@"),
    "This is a demo. Use an address that ends in example.com",
  ],
  [
    "email",
    ["alex", "notexample.com"].join("@"),
    "This is a demo. Use an address that ends in example.com",
  ],
  ["phone", "555", "Enter a phone number like (303) 555-0100"],
  ["phone", "<script>", "Enter a phone number like (303) 555-0100"],
  ["contact", "fax", "Pick how we should reach you"],
  ["consent", undefined, "Tick the box so we may contact you"],
])("%s %j is refused in plain words", (field, value, message) =>
  expect(errorsOf({ [field]: value })).toEqual({ [field]: message }),
);

test("invisible characters are dropped, and an empty form names every field", () => {
  const result = checkForm({ ...good, name: "Al‮ex\u0000 Moreno" });
  expect(result).toMatchObject({ input: { name: "Alex Moreno" } });
  const empty = checkForm({});
  expect(empty.ok ? [] : Object.keys(empty.errors)).toHaveLength(9);
});

test("a phone call needs a number, also when something else is missing", () => {
  const phone = "You’d like a phone call, so we need your number";
  expect(errorsOf({ contact: "phone" })).toEqual({ phone });
  expect(errorsOf({ contact: "phone", phone: "  ", name: "" })).toEqual({
    name: "Enter your name",
    phone,
  });
  expect(errorsOf({ contact: "phone", phone: "(303) 555-0100" })).toEqual({});
});
