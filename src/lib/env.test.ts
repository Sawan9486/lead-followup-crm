import { describe, expect, test } from "vitest";
import { parseEnv } from "./env";

const secret = "x".repeat(32);
const local = {
  DATABASE_URL: "postgres://a:b@localhost/c",
  APP_URL: "http://localhost:3300",
  BETTER_AUTH_SECRET: secret,
  IP_HASH_SALT: secret,
  FORM_SIGNING_SECRET: secret,
  CRON_SECRET: secret,
  OWNER_EMAIL: "owner@example.com",
  NODE_ENV: "development",
};
const online = {
  ...local,
  NODE_ENV: "production",
  APP_URL: "https://leads.example.com",
  UPSTASH_REDIS_REST_URL: "https://redis.example.com",
  UPSTASH_REDIS_REST_TOKEN: "t",
  INNGEST_EVENT_KEY: "e",
  INNGEST_SIGNING_KEY: "s",
  RESEND_API_KEY: "r",
  HUBSPOT_ACCESS_TOKEN: "h",
};

test("a developer's machine needs no key of any service", () => {
  const env = parseEnv(local);
  expect(env.AI_MODE).toBeUndefined();
  expect(env.ANTHROPIC_MODEL).toBe("claude-opus-5-6");
});

test("one error names everything that is wrong, and never a value", () => {
  const attempt = () =>
    parseEnv({ ...local, DATABASE_URL: undefined, CRON_SECRET: "short-secret", AI_MODE: "live" });
  expect(attempt).toThrow(/DATABASE_URL is missing[\s\S]*CRON_SECRET must be at least 32/);
  expect(attempt).not.toThrow(/short-secret/);
  expect(() => parseEnv({ ...local, AI_MODE: "live" })).toThrow(/ANTHROPIC_API_KEY is needed/);
});

describe("online", () => {
  test("a complete set starts", () => expect(parseEnv(online).CRM_PROVIDER).toBe("hubspot"));

  test.each([
    "UPSTASH_REDIS_REST_URL",
    "UPSTASH_REDIS_REST_TOKEN",
    "INNGEST_EVENT_KEY",
    "INNGEST_SIGNING_KEY",
    "RESEND_API_KEY",
    "HUBSPOT_ACCESS_TOKEN",
  ])("it refuses to start without %s", (name) =>
    expect(() => parseEnv({ ...online, [name]: "" })).toThrow(`${name} is needed online`),
  );

  test("with the other CRM it asks for that one's settings", () => {
    const other = { ...online, CRM_PROVIDER: "gohighlevel", HUBSPOT_ACCESS_TOKEN: "" };
    const attempt = () => parseEnv(other);
    expect(attempt).toThrow("GOHIGHLEVEL_TOKEN is needed online");
    expect(attempt).toThrow("GOHIGHLEVEL_PIPELINE_ID is needed online");
    expect(attempt).not.toThrow("HUBSPOT");
  });

  test.each([
    ["INNGEST_DEV", "1"],
    ["HUBSPOT_BASE_URL", "http://127.0.0.1:3302/hubspot"],
    ["RESEND_BASE_URL", "https://api.resend.com.example.com"],
    ["SLACK_WEBHOOK_URL", "https://example.com/hook"],
    ["APP_URL", "http://leads.example.com"],
  ])("it refuses %s=%s", (name, value) =>
    expect(() => parseEnv({ ...online, [name]: value })).toThrow(name),
  );

  test("the switch for local work can't open the host", () => {
    expect(() => parseEnv({ ...online, VERCEL: "1", LOCAL_STACK: "true" })).toThrow("LOCAL_STACK");
    expect(() => parseEnv({ ...local, NODE_ENV: "development", VERCEL: "1" })).toThrow(
      "UPSTASH_REDIS_REST_URL is needed online",
    );
  });
});
