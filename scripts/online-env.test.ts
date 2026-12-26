import { expect, test } from "vitest";
import { parseEnv } from "../src/lib/env.ts";
import { onlineEnv, problemWith, tidy, type Answers } from "./online-env.ts";

const long = "x".repeat(40);
const good: Answers = {
  appUrl: "https://leads.example.com",
  ownerEmail: "owner@example.com",
  databaseUrl: "postgresql://name:secret@db-pooler.example.com/leads",
  redisUrl: "https://redis.example.com",
  redisToken: long,
  hubspotToken: `pat-${long}`,
  hubspotPortal: "",
  resendKey: `re_${long}`,
  queueEventKey: long,
  queueSigningKey: `signkey-prod-${long}`,
};

test("good answers make settings the app starts with, and keep earlier secrets", () => {
  for (const [key, value] of Object.entries(good))
    expect(problemWith(key as keyof Answers, value), key).toBeNull();
  const settings = onlineEnv(good);
  expect(() => parseEnv({ ...settings, NODE_ENV: "production", VERCEL: "1" })).not.toThrow();
  expect(onlineEnv(good, settings)).toEqual(settings);
});

test("a wrong answer is explained and never repeated", () => {
  for (const key of Object.keys(good) as (keyof Answers)[]) {
    const problem = problemWith(key, "oops-oops");
    expect(problem, key).toBeTruthy();
    expect(problem, key).not.toContain("oops");
  }
});

test("what a copy button puts around a value is taken off", () => {
  expect(tidy('UPSTASH_REDIS_REST_URL="https://redis.example.com"')).toBe(
    "https://redis.example.com",
  );
  expect(tidy("psql 'postgresql://a:b@c.example.com/d?x=y'")).toBe(
    "postgresql://a:b@c.example.com/d?x=y",
  );
  expect(tidy("  re_abc=  ")).toBe("re_abc=");
});
